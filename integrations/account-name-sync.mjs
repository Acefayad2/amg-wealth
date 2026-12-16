import { createHash, createHmac, timingSafeEqual } from 'node:crypto';
import { normalizeUsPhone } from '../netlify/functions/_shared/us-phone.mjs';
export const NAME_SYNC_STORE='amg-account-name-sync-v1';
const SOURCE='amg-accounts';
const fullName=c=>[c?.firstName,c?.lastName].filter(Boolean).join(' ').trim();
export const accountSyncKey=a=>'account/'+a.id+'/'+createHash('sha256').update(a.phone).digest('hex');
export function resolveAccountNames(rows){
 const byPhone=new Map();
 for(const row of rows){const phone=normalizeUsPhone(row.phone),name=String(row.full_name||'').trim().replace(/\s+/g,' ');
  if(!phone||!name||name.length>160||!/[a-z]/i.test(name)||/^(agent|user|test user|amg user)$/i.test(name))continue;
  if(!byPhone.has(phone))byPhone.set(phone,new Map());byPhone.get(phone).set(row.id,{id:row.id,phone,name});
 }
 return [...byPhone.values()].filter(users=>users.size===1).map(users=>[...users.values()][0]);
}
export function accountSidebarNames(contacts, accountRows){
 const names=new Map(resolveAccountNames(accountRows).map(account=>[account.phone,account.name]));
 return Object.fromEntries(contacts.flatMap(contact=>{
  const name=names.get(normalizeUsPhone(contact.phone));
  return name&&contact.id?[[contact.id,name]]:[];
 }));
}
export function canFillName(current,phone,previous=''){
 const name=String(current||'').trim();
 return !name || normalizeUsPhone(name)===phone || Boolean(previous&&name===previous);
}
export function signNameSync(secret,body,stamp=String(Math.floor(Date.now()/1000))){
 if(!secret||secret.length<16)throw Error('Contact-name sync is not configured');
 return {'x-amg-name-sync-time':stamp,'x-amg-name-sync-signature':createHmac('sha256',secret).update(`amg-account-name-sync:v1:${stamp}:${body}`).digest('hex')};
}
export function verifyNameSync(secret,body,headers,now=Date.now()){
 const stamp=headers.get('x-amg-name-sync-time');if(!secret||secret.length<16||!stamp||!Number.isFinite(Number(stamp))||Math.abs(now/1000-Number(stamp))>300)return false;
 const expected=signNameSync(secret,body,stamp)['x-amg-name-sync-signature'],actual=headers.get('x-amg-name-sync-signature')||'';
 return actual.length===expected.length&&timingSafeEqual(Buffer.from(actual),Buffer.from(expected));
}
export function createQuoContactClient({apiKey,request=fetch,now=Date.now}){
 const deadline=now()+180000;
 const call=async(path,method='GET',body)=>{
  if(!apiKey||now()>deadline)throw Error('Quo contact sync unavailable');
  const response=await request(new URL(path,'https://api.quo.com'),{method,headers:{authorization:apiKey,'Quo-Api-Version':'2026-03-30',accept:'application/json',...(body?{'content-type':'application/json'}:{})},...(body?{body:JSON.stringify(body)}:{}),signal:AbortSignal.timeout(Math.min(8000,Math.max(1,deadline-now())))});
  if(!response.ok)throw Error(`Quo contact sync failed (${response.status})`);
  return response.json();
 };
 const list=async(path)=>{const rows=[],cursors=new Set();let cursor='';for(let i=0;i<100;i++){
  const payload=await call(path+(path.includes('?')?'&':'?')+'limit=50'+(cursor?'&after='+encodeURIComponent(cursor):''));
  if(!Array.isArray(payload.data)||!Object.hasOwn(payload,'nextCursor'))throw Error('Incomplete Quo contact list');rows.push(...payload.data);
  if(payload.nextCursor===null)return rows;if(typeof payload.nextCursor!=='string'||!payload.nextCursor||cursors.has(payload.nextCursor))throw Error('Incomplete Quo contact pagination');cursor=payload.nextCursor;cursors.add(cursor);
 }throw Error('Quo contact list limit exceeded');};
 const phones=async id=>(await list('/contacts/'+encodeURIComponent(id)+'/properties?type=phone-number')).map(p=>normalizeUsPhone(p.value));
 const get=async id=>{const payload=await call('/contacts/'+encodeURIComponent(id));if(!payload.data?.id)throw Error('Missing Quo contact');return {...payload.data,phones:[...new Set(await phones(id))]};};
 return {
  async all(){const contacts=await list('/contacts');const result=[];for(const contact of contacts)result.push({...contact,phones:[...new Set(await phones(contact.id))]});return result;},
  get,
  async patch(id,name){const parts=name?name.split(' '):[];const payload=await call('/contacts/'+encodeURIComponent(id),'PATCH',{firstName:parts.shift()||null,lastName:parts.join(' ')||null});if(!payload.data?.id)throw Error('Missing updated Quo contact');return payload.data;},
  async create(account){const parts=account.name.split(' ');const payload=await call('/contacts','POST',{firstName:parts.shift(),lastName:parts.join(' ')||null,externalId:accountSyncKey(account),source:SOURCE});if(!payload.data?.id)throw Error('Uncertain Quo contact creation');return payload.data;},
  async addPhone(id,phone){return call('/contacts/'+encodeURIComponent(id)+'/properties','POST',{type:'phone-number',name:'Mobile',value:phone});},
 };
}
export async function runAccountNameSync({pool,store,quo,now=Date.now}){
 const client=await pool.connect();let inTransaction=false;
 const counts={accounts:0,crmUpdated:0,quoUpdated:0,quoCreated:0,preserved:0,ambiguous:0,retired:0};
 try{
  await client.query('BEGIN');inTransaction=true;
  const lock=await client.query('SELECT pg_try_advisory_xact_lock(18274012, 48117) AS acquired');if(!lock.rows[0]?.acquired){await client.query('ROLLBACK');inTransaction=false;return{status:'already_running'};}
  const source=await client.query(`SELECT a.id,a.full_name,a.phone FROM public.amg_app_profiles a JOIN auth.users u ON u.id=a.id WHERE COALESCE(a.is_test_account,false)=false AND u.deleted_at IS NULL AND (u.banned_until IS NULL OR u.banned_until<now())`);
  const accounts=resolveAccountNames(source.rows);counts.accounts=accounts.length;
  const crm=(await client.query('SELECT id,full_name,phone,updated_at::text AS updated_at FROM amg_private.crm_contacts')).rows;
  const active=new Set(accounts.map(accountSyncKey)),{blobs}=await store.list({prefix:'account/'});
  // Clear a retired automatic label only if it still equals our last value.
  // Numbers, consent, account roles, custom names and contact records stay intact.
  for(const blob of blobs){if(active.has(blob.key))continue;const old=await store.get(blob.key,{type:'json'});if(!old||old.retired)continue;
   if(old.quoManaged&&old.quoId){const contact=await quo.get(old.quoId);if(contact.phones.length===1&&contact.phones[0]===old.phone&&fullName(contact)===old.name){await quo.patch(old.quoId,'');counts.retired++;}}
   await store.setJSON(blob.key,{...old,retired:true});
  }
  // Finish a complete provider read before deciding whether a contact is absent.
  const all=accounts.length?await quo.all():[];
  const crmUpdates=[], finalStates=new Map();
  for(const account of accounts){
   const key=accountSyncKey(account),previous=await store.get(key,{type:'json'})||{},next={phone:account.phone,userId:account.id,name:account.name,checkedAt:new Date(now()).toISOString(),crm:previous.crm||{}};
   for(const c of crm.filter(c=>normalizeUsPhone(c.phone)===account.phone)){
    const managed=previous.crm?.[c.id]||'';
    if(canFillName(c.full_name,account.phone,managed)){
     if(c.full_name!==account.name)crmUpdates.push({contact:c,name:account.name,key,next});else next.crm[c.id]=account.name;
    }else{delete next.crm[c.id];counts.preserved++;}
   }
   if(previous.quoId){const saved=await quo.get(previous.quoId);if(saved.phones.length!==1||saved.phones[0]!==account.phone){counts.preserved++;await store.setJSON(key,{...previous,...next,quoManaged:false});finalStates.set(key,next);continue;}}
   const matches=all.filter(c=>c.phones.includes(account.phone));
   const partial=all.filter(c=>c.source===SOURCE&&c.externalId===key&&c.phones.length===0);
   if(matches.length>1||partial.length>1||matches.some(c=>c.phones.length!==1)){counts.ambiguous++;await store.setJSON(key,{...previous,...next,ambiguous:true});continue;}
   let contact=matches[0]||partial[0];
   if(!contact){contact=await quo.create(account);counts.quoCreated++;all.push({...contact,phones:[]});}
   contact=await quo.get(contact.id);
   if(contact.phones.length===0&&contact.source===SOURCE&&contact.externalId===key){await quo.addPhone(contact.id,account.phone);contact=await quo.get(contact.id);}
   if(contact.phones.length!==1||contact.phones[0]!==account.phone){counts.ambiguous++;await store.setJSON(key,{...previous,...next,ambiguous:true});continue;}
   const own=contact.source===SOURCE&&contact.externalId===key;
   const managed=previous.quoId===contact.id&&previous.quoManaged?previous.name:'';
   if(canFillName(fullName(contact),account.phone,managed)||(own&&fullName(contact)===account.name)){
    if(fullName(contact)!==account.name){const updated=await quo.patch(contact.id,account.name);if(fullName(updated)!==account.name)throw Error('Quo did not confirm contact name');counts.quoUpdated++;}
    next.quoId=contact.id;next.quoManaged=true;
   }else{next.quoId=contact.id;next.quoManaged=false;counts.preserved++;}
   await store.setJSON(key,next);finalStates.set(key,next);
  }
  // Conditional, name-only writes preserve concurrent CRM edits and consent.
  for(const update of crmUpdates){const result=await client.query('UPDATE amg_private.crm_contacts SET full_name=$1,updated_at=now() WHERE id=$2 AND phone=$3 AND full_name IS NOT DISTINCT FROM $4 AND updated_at=$5 RETURNING id',[update.name,update.contact.id,update.contact.phone,update.contact.full_name,update.contact.updated_at]);counts.crmUpdated+=result.rowCount;if(result.rowCount){update.next.crm[update.contact.id]=update.name;finalStates.set(update.key,update.next);}}
  for(const blob of blobs){if(active.has(blob.key))continue;const old=await store.get(blob.key,{type:'json'});for(const [id,name]of Object.entries(old?.crm||{})){const c=crm.find(c=>c.id===id);if(c&&c.full_name===name&&normalizeUsPhone(c.phone)===old.phone)await client.query('UPDATE amg_private.crm_contacts SET full_name=NULL,updated_at=now() WHERE id=$1 AND full_name=$2 AND phone=$3 AND updated_at=$4',[id,name,c.phone,c.updated_at]);}}
  await client.query('COMMIT');inTransaction=false;
  for(const [key,state]of finalStates)await store.setJSON(key,state);
  const result={status:'completed',...counts,checkedAt:new Date(now()).toISOString()};await store.setJSON('status/latest',result);return result;
 }catch(error){if(inTransaction)await client.query('ROLLBACK');throw error;}finally{client.release();}
}
