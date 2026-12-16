import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { createQuoReplyHandler, guestKey, phoneHash } from '../netlify/functions/_shared/captains-count.mjs';
import { captainsRow } from '../admin/captains-view.mjs';
const now=Date.parse('2026-12-16T04:30:00Z'), phone='+12025550101', inbox='PNfictional', secret='test-session';
const signing=Buffer.from('test-signing-material').toString('base64');
function setup(legacy=false,conflict=false){
 const key=guestKey('automatic'), other=guestKey('other-date');
 const records=new Map([[key,{name:'Test',team:'AMG',eventDate:'2026-12-19',phoneHash:phoneHash(secret,phone),booking:{date:'2026-12-19',sentAt:'2026-12-15T23:00:00Z',body:'If you no longer can attend, please respond “2”.'},untouched:'keep'}],[other,{eventDate:'2026-12-17',phoneHash:phoneHash(secret,phone),booking:{date:'2026-12-17',sentAt:'2026-12-15T20:00:00Z'}}]]);
 let version=1,writes=0;
 const store={list:async()=>({blobs:[...records.keys()].map(key=>({key}))}),get:async k=>structuredClone(records.get(k)),getWithMetadata:async k=>({data:structuredClone(records.get(k)),etag:String(version)}),setJSON:async(k,v,o)=>{assert.equal(o.onlyIfMatch,String(version));if(conflict)return{modified:false};records.set(k,v);version++;writes++;return{modified:true}}};
 const handler=createQuoReplyHandler({webhookKey:legacy?signing:'whsec_'+signing,sessionSecret:secret,phoneNumberId:inbox,getStore:()=>store,now:()=>now});
 const request=(text,id='EVone',at=now-1000,options={})=>{
  const resource={direction:'incoming',text,createdAt:new Date(at).toISOString(),status:'received',from:phone,to:['+13017602910'],phoneNumberId:inbox,...options};
  const event={id,type:'message.received',data:legacy?{object:resource}:{resource,context:{senderIdentifier:resource.from,recipientIdentifiers:resource.to,phoneNumberId:resource.phoneNumberId}}};
  const body=JSON.stringify(event),stamp=legacy?String(now):String(Math.floor(now/1000));
  const digest=createHmac('sha256',Buffer.from(signing,'base64')).update(`${legacy?'':id+'.'}${stamp}.${body}`).digest('base64');
  const headers=legacy?{'openphone-signature':`hmac;1;${stamp};${digest}`}:{'webhook-id':id,'webhook-timestamp':stamp,'webhook-signature':'v1,'+digest};
  return new Request('https://example.test/api/captains-quo-reply',{method:'POST',headers,body});
 };
 return{handler,request,records,key,other,get writes(){return writes}};
}
for(const legacy of [false,true])test(`${legacy?'legacy UI':'versioned'} webhook updates closed-portal replies without any browser sync`,async()=>{
 const s=setup(legacy);const before=structuredClone(s.records.get(s.other));
 const send=async(...args)=>(await s.handler(s.request(...args))).json();
 assert.deepEqual(await send('1','EVgreen',now-4000),{status:'recorded'});
 let r=s.records.get(s.key);assert.equal(r.response.choice,'1');assert.match(captainsRow({eventDate:'2026-12-19',response:r.response.choice}),/data-reply="confirmed"/);
 assert.deepEqual(await send('2','EVred',now-3000),{status:'recorded'});r=s.records.get(s.key);assert.equal(r.response.meaning,'declined');assert.match(captainsRow({eventDate:'2026-12-19',response:r.response.choice,responseMeaning:r.response.meaning}),/data-reply="declined"/);
 assert.deepEqual(await send('2','EVred',now-3000),{status:'already_recorded'});assert.equal(s.writes,2);
 assert.deepEqual(await send('1','EVolder',now-5000),{status:'older_reply'});assert.equal(s.writes,2);
 assert.deepEqual(await send(' Confirm ','EVconfirm',now-2000),{status:'recorded'});assert.equal(s.records.get(s.key).response.choice,'1');
 assert.deepEqual(await send('STOP','EVstop',now-1000),{status:'recorded'});assert.equal(s.records.get(s.key).smsOptedOut,true);assert.equal(s.records.get(s.key).response.choice,'1');
 assert.deepEqual(await send('START','EVstart',now),{status:'recorded'});assert.equal(s.records.get(s.key).smsOptedOut,false);
 assert.equal(s.records.get(s.key).untouched,'keep');assert.deepEqual(s.records.get(s.other),before);assert(!JSON.stringify(s.records.get(s.key)).includes(phone));
});
test('signed foreign inbox/group/agent/pre-invitation messages never mutate the tracker',async()=>{
 const s=setup();
 for(const options of [{phoneNumberId:'PNother'},{to:['+13017602910','+12025550102']},{from:'+12025550102'},{direction:'outgoing'}]) {
  const response=await s.handler(s.request('1','EVwrong',now-1000,options));
  assert.equal((await response.json()).status,options.from?'no_booking_match':'ignored');
 }
 const early=await s.handler(s.request('1','EVearly',Date.parse('2026-12-14T12:00:00Z')));
 assert.equal((await early.json()).status,'no_booking_match');assert.equal(s.writes,0);
});
test('concurrent changes request provider retry; invalid signatures never write',async()=>{
 const s=setup(false,true);assert.equal((await s.handler(s.request('1'))).status,503);assert.equal(s.writes,0);
 for(const legacy of [false,true]){const s=setup(legacy);const req=s.request('1');req.headers.set(legacy?'openphone-signature':'webhook-signature','bad');assert.equal((await s.handler(req)).status,401);assert.equal(s.writes,0);}
});
