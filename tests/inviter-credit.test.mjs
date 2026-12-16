import test from 'node:test';
import assert from 'node:assert/strict';
import { inviterFromSubmission, creditKey, validCredit, saveInviterCredit } from '../netlify/functions/_shared/inviter-credit.mjs';
import { boardModel, readBoardGuests } from '../netlify/functions/_shared/bom-board.mjs';
import { renderBoard } from '../netlify/functions/_shared/bom-board-page.mjs';
import { createIntakeHandler, FORM_ID, LOCATION_ID, guestKey } from '../netlify/functions/_shared/captains-count.mjs';
const secret='fixture-inviter-secret', day='2026-12-19', now=Date.parse('2026-12-16T17:00:00Z');
const fields=(first='Aster',last='Sample',number='2025550101',code='1234567')=>({amg_captains_agent_first:first,amg_captains_agent_last:last,amg_captains_agent_phone:number,amg_captains_agent_code:code});
const person=(...args)=>inviterFromSubmission(fields(...args),secret);
const visit=(id,inviter,extra={})=>({identity:id,name:'Guest',team:'AMG',day,attendance:'pending',responseAt:'',attendanceAt:'',inviter,...extra});
function memory(){const data=new Map();let revision=0;return {data,async list({prefix}){return{blobs:[...data.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}},async get(k){return data.get(k)?.value||null},async getWithMetadata(k){const s=data.get(k);return s?{data:s.value,etag:s.etag}:null},async setJSON(k,value,opts={}){if(opts.onlyIfNew&&data.has(k)||opts.onlyIfMatch&&data.get(k)?.etag!==opts.onlyIfMatch)return{modified:false};data.set(k,{value,etag:String(++revision)});return{modified:true}}};}

test('inviter identity uses full recorded name and code; phone and code never appear in board HTML',async()=>{
 const a=person(),formatted=inviterFromSubmission({customData:fields('Aster','Sample','+1 (202) 555-0101')},secret);
 assert.deepEqual(a,formatted);assert.equal(a.id.length,64);assert.equal(a.phoneId.length,64);
 assert.equal(inviterFromSubmission({...fields(),amg_captains_agent_last:''},secret),null);
 assert.equal(inviterFromSubmission({...fields(),amg_captains_agent_first:'{{contact.missing}}'},secret),null);
 const html=await renderBoard([visit('one',a)],new URLSearchParams('month=2026-12'),now).text();
 for(const hidden of ['2025550101','1234567',a.id,a.phoneId])assert.ok(!html.includes(hidden));
 assert.match(html,/captain-hat/);assert.match(html,/Captain/);assert.match(html,/Aster Sample/);
});

test('monthly Top 5 uses individuals, attendance stays separate, pinned BOM does not change month leaders',()=>{
 const rows=[];for(let n=0;n<7;n++)for(let g=0;g<8-n;g++)rows.push(visit(`${n}-${g}`,person(`Agent${n}`,'Sample',`202555010${n}`,`123456${n}`),{attendance:g===0?'attended':'pending'}));
 rows.push({...rows[0],response:'1'});rows.push(visit('last-month',person(),{day:'2026-11-19'}));
 const m=boardModel(rows,new URLSearchParams('month=2026-12&bom=2026-12-19&rank=attended'),now);
 assert.equal(m.individualInviters.rows.length,5);assert.deepEqual(m.individualInviters.rows.map(r=>r.invited),[8,7,6,5,4]);
 assert.equal(m.individualInviters.rows[0].captain,true);assert.equal(m.individualInviters.rows[1].captain,false);assert.equal(m.individualInviters.rows[0].attended,1);
 assert.deepEqual(m.individualInviters,boardModel(rows,new URLSearchParams('month=2026-12'),now).individualInviters);
});

test('exact name/code or phone/code bridges variants, shared code alone cannot combine different people',()=>{
 const a=person('Aster','Sample','2025550101','1234567');
 const spelling=person('Asterlong','Sample','2025550101','1234567');
 const phoneChange=person('Asterlong','Sample','2025550102','1234567');
 const different=person('Bianca','Sample','2025550103','1234567');
 const m=boardModel([visit('1',a),visit('2',spelling),visit('3',phoneChange),visit('4',different)],new URLSearchParams(),now);
 assert.deepEqual(m.individualInviters.rows.map(r=>[r.name,r.invited]),[['Asterlong Sample',3],['Bianca Sample',1]]);
});

test('ties share Captain; uncertain or conflicting credit cannot select a winner by baseshop or guest name',()=>{
 const a=person(),b=person('Bianca','Sample','2025550102','7654321');
 const m=boardModel([visit('1',a),visit('2',b),visit('unknown',null),visit('conflict',a),visit('conflict',b),visit('conflict',a)],new URLSearchParams(),now);
 assert.equal(m.individualInviters.credited,2);assert.equal(m.individualInviters.total,4);assert.ok(m.individualInviters.rows.every(r=>r.captain));
});

test('sidecars require exact event and complete provenance; concurrent disagreement withholds credit',async()=>{
 const store=memory(), key=guestKey('fixture-contact');const a=person(),b=person('Bianca','Sample','2025550102','7654321');
 await Promise.all([saveInviterCredit(store,key,day,a),saveInviterCredit(store,key,day,b)]);
 assert.equal(validCredit(await store.get(creditKey(key,day)),day),null);
 assert.equal(validCredit({eventDate:day,candidates:[a]},'2026-12-22'),null);
 assert.equal(validCredit({eventDate:day,candidates:[{...a,source:'untrusted'}]},day),null);
 assert.equal(creditKey('guests/../../escape',day),null);
 assert.equal(store.data.size,1);
});

test('signed intake saves explicit agent mapping on repeats without changing booking/reply history',async()=>{
 const store=memory();const handler=createIntakeHandler({webhookSecret:'fixture-webhook',sessionSecret:secret,getStore:()=>store,now:()=>now});
 const body={id:'FixtureContact123',form_id:FORM_ID,location_id:LOCATION_ID,event_date:day,first_name:'Fixture',last_name:'Guest',...fields()};
 const req=()=>new Request('https://anointedmoneygroup.com/api/captains-intake',{method:'POST',headers:{'x-amg-captains-secret':'fixture-webhook'},body:JSON.stringify(body)});
 assert.equal((await handler(req())).status,200);const key=guestKey(body.id);await store.setJSON(key,{...await store.get(key),booking:{date:day,quoMessageId:'KEEP'},response:{choice:'1'}});
 assert.equal((await handler(req())).status,200);assert.equal((await store.get(key)).booking.quoMessageId,'KEEP');assert.equal((await store.get(key)).response.choice,'1');
 const rows=await readBoardGuests(store,now);assert.equal(rows[0].inviter.name,'Aster Sample');
});

test('known legacy December 15 test never contributes to guests or individual leaders',async()=>{
 const store=memory(),key=guestKey('legacy-fixture');await store.setJSON(key,{name:'Fictional Captains QA Date15B',team:'AMG',eventDate:'2026-12-15'});await saveInviterCredit(store,key,'2026-12-15',person());
 assert.equal((await readBoardGuests(store,now)).length,0);
});
