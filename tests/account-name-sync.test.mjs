import test from 'node:test';
import assert from 'node:assert/strict';
import {accountSyncKey,resolveAccountNames,accountSidebarNames,canFillName,createQuoContactClient,runAccountNameSync,signNameSync,verifyNameSync} from '../integrations/account-name-sync.mjs';
const account={id:'account-1',phone:'+12025550101',name:'Real Member'};
test('only unique exact valid US account phones resolve; duplicate identities and generic names stay unlinked',()=>{
 assert.deepEqual(resolveAccountNames([{id:'a',phone:'2025550101',full_name:'Real Member'}]),[{id:'a',phone:account.phone,name:account.name}]);
 assert.equal(resolveAccountNames([{id:'a',phone:'2025550101',full_name:'A Member'},{id:'b',phone:'+1 (202) 555-0101',full_name:'B Member'}]).length,0);
 for(const row of [{id:'a',phone:'123',full_name:'Real Member'},{id:'a',phone:account.phone,full_name:'Agent'},{id:'a',phone:account.phone,full_name:''}])assert.equal(resolveAccountNames([row]).length,0);
 assert(canFillName('',account.phone));assert(canFillName('(202) 555-0101',account.phone));assert(canFillName('Old Name',account.phone,'Old Name'));assert(!canFillName('My custom label',account.phone,'Old Name'));assert(!canFillName('2025550102',account.phone));
});
test('sidebar names come only from unique active AMG accounts, never saved CRM contact labels',()=>{
 const contacts=[
  {id:'member',phone:'2025550101',full_name:'Old CRM label'},
  {id:'guest',phone:'2025550102',full_name:'Guest entered by admin'},
  {id:'shared',phone:'2025550103',full_name:'Another CRM label'},
 ];
 const accounts=[
  {id:'a',phone:'2025550101',full_name:'Real Member'},
  {id:'b',phone:'2025550103',full_name:'First Member'},
  {id:'c',phone:'2025550103',full_name:'Second Member'},
 ];
 assert.deepEqual(accountSidebarNames(contacts,accounts),{member:'Real Member'});
});
test('internal worker requests need the correct purpose, body and fresh timestamp',()=>{
 const secret='long-enough-existing-secret',body='{}',now=Date.parse('2026-12-16T04:00:00Z');const headers=new Headers(signNameSync(secret,body,String(now/1000)));
 assert(verifyNameSync(secret,body,headers,now));assert(!verifyNameSync(secret,'different',headers,now));assert(!verifyNameSync(secret,body,headers,now+301000));assert(!verifyNameSync('wrong-secret-value',body,headers,now));
});
test('Quo names use non-destructive PATCH and phone attachment is a separate property; incomplete list fails before writes',async()=>{
 const calls=[];const client=createQuoContactClient({apiKey:'test-key',request:async(url,init)=>{calls.push({url:String(url),...init});if(init.method==='GET')return Response.json({data:[],nextCursor:null});return Response.json({data:{id:'contact-1',firstName:'Real',lastName:'Member'}})}});
 await client.patch('contact-1',account.name);assert.equal(calls[0].method,'PATCH');assert.equal(new URL(calls[0].url).pathname,'/contacts/contact-1');assert.deepEqual(JSON.parse(calls[0].body),{firstName:'Real',lastName:'Member'});
 await client.addPhone('contact-1',account.phone);assert.deepEqual(JSON.parse(calls[1].body),{type:'phone-number',name:'Mobile',value:account.phone});assert(!calls.some(c=>new URL(c.url).pathname.includes('messages')));
 const broken=createQuoContactClient({apiKey:'test',request:async()=>Response.json({data:[]})});await assert.rejects(broken.all(),/Incomplete/);
});
function setup({custom=false,duplicate=false,partial=false,lock=true,conflict=false}={}){
 const cache=new Map(),contacts=new Map();let create=0,patch=0,phoneAdds=0,crmWrites=0;const queryLog=[];
 if(!partial)contacts.set('existing',{id:'existing',firstName:custom?'Custom':null,lastName:custom?'Label':null,phones:[account.phone],email:'preserve@example.test'});
 if(duplicate)contacts.set('duplicate',{id:'duplicate',firstName:null,phones:[account.phone]});
 if(partial)contacts.set('partial',{id:'partial',source:'amg-accounts',externalId:accountSyncKey(account),firstName:'Real',lastName:'Member',phones:[]});
 const crm={id:'crm-1',full_name:custom?'CRM custom':null,phone:account.phone,updated_at:'2026-12-15T00:00:00Z'};
 const db={query:async(sql,args)=>{queryLog.push(sql);if(sql.includes('pg_try_advisory'))return{rows:[{acquired:lock}]};if(sql.includes('FROM public.amg_app_profiles'))return{rows:[{id:account.id,full_name:account.name,phone:account.phone}]};if(sql.startsWith('SELECT id,full_name'))return{rows:[{...crm}]};if(sql.startsWith('UPDATE')){if(conflict)return{rowCount:0,rows:[]};crmWrites++;crm.full_name=args[0];return{rowCount:1,rows:[{id:crm.id}]}}return{rows:[]}},release(){}};
 const store={get:async k=>structuredClone(cache.get(k)),setJSON:async(k,v)=>cache.set(k,structuredClone(v)),list:async({prefix})=>({blobs:[...cache.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))})};
 const quo={all:async()=>[...contacts.values()].map(v=>structuredClone(v)),get:async id=>structuredClone(contacts.get(id)),patch:async(id,name)=>{patch++;const parts=name.split(' ');Object.assign(contacts.get(id),{firstName:parts.shift()||null,lastName:parts.join(' ')||null});return structuredClone(contacts.get(id))},create:async a=>{create++;const c={id:'new',source:'amg-accounts',externalId:accountSyncKey(a),firstName:'Real',lastName:'Member',phones:[]};contacts.set(c.id,c);return c},addPhone:async(id,phone)=>{phoneAdds++;contacts.get(id).phones.push(phone)}};
 return{pool:{connect:async()=>db},store,quo,cache,contacts,crm,queryLog,get creates(){return create},get patches(){return patch},get phoneAdds(){return phoneAdds},get crmWrites(){return crmWrites}};
}
test('existing phone-only names update in both systems and repeats create no duplicates or extra updates',async()=>{
 const s=setup();let result=await runAccountNameSync(s);assert.equal(result.crmUpdated,1);assert.equal(result.quoUpdated,1);assert.equal(s.crm.full_name,account.name);assert.equal(s.contacts.get('existing').email,'preserve@example.test');
 result=await runAccountNameSync(s);assert.equal(result.crmUpdated,0);assert.equal(result.quoUpdated,0);assert.equal(s.creates,0);assert.equal(s.patches,1);assert.equal(s.crmWrites,1);assert(s.queryLog.some(q=>q.includes('updated_at::text AS updated_at')));
});
test('custom labels and ambiguous multi-contact phones stay unchanged',async()=>{
 const custom=setup({custom:true});await runAccountNameSync(custom);assert.equal(custom.patches,0);assert.equal(custom.crmWrites,0);assert.equal(custom.creates,0);
 const duplicate=setup({duplicate:true});const r=await runAccountNameSync(duplicate);assert.equal(r.ambiguous,1);assert.equal(duplicate.patches,0);assert.equal(duplicate.creates,0);
});
test('partial provider creation recovers by the stable account reference without making another contact',async()=>{
 const s=setup({partial:true});await runAccountNameSync(s);assert.equal(s.creates,0);assert.equal(s.phoneAdds,1);assert.equal(s.contacts.get('partial').phones[0],account.phone);
});
test('edited provider phone is preserved; concurrent CRM edit is not overwritten or remembered as completed',async()=>{
 const s=setup();await runAccountNameSync(s);s.contacts.get('existing').phones=['+12025550102'];await runAccountNameSync(s);assert.equal(s.creates,0);assert.equal(s.contacts.get('existing').phones[0],'+12025550102');
 const c=setup({conflict:true});const r=await runAccountNameSync(c);assert.equal(r.crmUpdated,0);assert.equal(c.crm.full_name,null);assert(!c.cache.get(accountSyncKey(account)).crm['crm-1']);
});
test('another running job exits before reading accounts or making provider changes',async()=>{
 const s=setup({lock:false});assert.deepEqual(await runAccountNameSync(s),{status:'already_running'});assert.equal(s.creates,0);assert(!s.queryLog.some(q=>q.includes('FROM public.amg_app_profiles')));
});
