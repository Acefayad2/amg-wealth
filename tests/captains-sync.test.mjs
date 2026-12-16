import test from 'node:test';
import assert from 'node:assert/strict';
import { createCaptainsSync, createIncomingReplySync, invitationDetails, readAMGHistory, verifiedGuestUpdate, AMG_NUMBER } from '../netlify/functions/_shared/captains-sync.mjs';
import { createAdminCaptainsHandler } from '../netlify/functions/_shared/captains-admin.mjs';
import { phoneHash, guestKey } from '../netlify/functions/_shared/captains-count.mjs';
import { captainsRow } from '../admin/captains-view.mjs';

const now = Date.parse('2026-12-16T04:00:00Z');
const guestPhone = '+12025550101', senderId = 'PNfictional', secret = 'test-session-key';
const body = (date = 'December 19, 2026', venue = 'Baltimore Marriott Waterfront, 700 Aliceanna Street, Baltimore, MD 21202') => `Hello! You’ve been invited to the Integrity Office for an In-Person meeting and Financial Workshop. Saturday, ${date} at 10:00 AM EST. The event is at ${venue}.\n\nIf you are able to join us, please respond “1” to reserve your spot. If you no longer can attend, please respond “2”. Thank you!!\n\n—————\nAdmin. Team`;
const outbound = (id = 'ACoutbound1', text = body(), createdAt = '2026-12-15T20:00:00Z', overrides = {}) => ({ id, text, createdAt, status: 'delivered', direction: 'outgoing', from: AMG_NUMBER, to: [guestPhone], phoneNumberId: senderId, ...overrides });
const inbound = (text, createdAt = '2026-12-15T21:00:00Z', id = 'ACincoming1', overrides = {}) => ({ id, text, createdAt, status: 'received', direction: 'incoming', from: guestPhone, to: [AMG_NUMBER], phoneNumberId: senderId, ...overrides });
const timeline = messages => messages.map(m => ({ ...m, participant: m.direction === 'incoming' ? m.from : m.to[0], instant: Date.parse(m.createdAt) })).sort((a,b) => a.instant-b.instant);
function setup(messages, extra = {}) {
  const records = new Map([[guestKey('guest19'), { name: 'Fictional Guest', team: 'AMG', eventDate: '2026-12-19', addedAt: '2026-12-01T00:00:00Z', phoneHash: phoneHash(secret, guestPhone), arbitraryExistingField: true }], [guestKey('guest17'), { name: 'Other date', team: 'AMG', eventDate: '2026-12-17', phoneHash: phoneHash(secret, guestPhone) }], [guestKey('manual'), { name: 'Manual', source: 'manual_form', eventDate: '2026-12-19' }], ['attendance/'+guestKey('guest19').slice(7), { status: 'attended' }]]);
  let writes = 0, requests = 0;
  const versions = new Map([...records.keys()].map(k=>[k,1]));
  const store = {
    list: async()=>({ blobs: [...records.keys()].filter(k=>k.startsWith('guests/')).map(key=>({key})) }),
    get: async k=>structuredClone(records.get(k)),
    getWithMetadata: async k=>({ data:structuredClone(records.get(k)), etag:String(versions.get(k)) }),
    setJSON: async(k,v,o)=>{assert(o.onlyIfMatch); if(extra.conflict || o.onlyIfMatch!==String(versions.get(k)))return{modified:false}; writes++;records.set(k,structuredClone(v));versions.set(k,versions.get(k)+1);return{modified:true};},
  };
  const request = async(url,init)=>{requests++;assert.equal(init.method,'GET');assert.equal(url.origin,'https://api.quo.com');assert(['/messages','/conversations'].includes(url.pathname));assert.equal(url.searchParams.get('phoneNumberId'),senderId);assert.equal(init.headers['Quo-Api-Version'],'2026-03-30');assert.equal(url.searchParams.get('limit'),'50');if(url.pathname==='/conversations')return Response.json({data:[{id:'CNfictional',phoneNumberId:senderId,participants:[guestPhone]}],nextCursor:null});assert([AMG_NUMBER,guestPhone].includes(url.searchParams.get('from')));assert([AMG_NUMBER,guestPhone].includes(url.searchParams.get('to')));return Response.json({data:messages,nextCursor:null});};
  const sync = createCaptainsSync({apiKey:'test-key',phoneNumberId:senderId,fromNumber:AMG_NUMBER,sessionSecret:secret,request,now:()=>now,...extra});
  return{records,store,sync,get writes(){return writes},get requests(){return requests}};
}

test('reads only real dated invitations, preserving the unchanged message and full hotel address',()=>{
  assert.deepEqual(invitationDetails(body()),{date:'2026-12-19',time:'10:00 AM EST',venue:'Baltimore Marriott Waterfront, 700 Aliceanna Street, Baltimore, MD 21202',body:body()});
  assert.equal(invitationDetails('Reminder on December 19, 2026'),null);
  assert.equal(invitationDetails(body('February 30, 2026')),null);
  assert.equal(invitationDetails(body().replace('December 19, 2026','December 19th')),null);
});

test('sync reconciles the already-sent invitation and actual reply only for the exact event, without sending or importing contacts',async()=>{
  const s=setup([outbound(),inbound('1')]);
  const beforeOther=structuredClone(s.records.get(guestKey('guest17')));
  const result=await s.sync({store:s.store,eventDate:'2026-12-19'});
  assert.equal(result.matched,1);assert.equal(result.updated,1);assert.equal(s.records.size,4);
  const record=s.records.get(guestKey('guest19'));
  assert.equal(record.response.choice,'1');assert.equal(record.booking.status,'delivered');assert.match(record.booking.venue,/700 Aliceanna/);assert.equal(record.arbitraryExistingField,true);
  assert.deepEqual(s.records.get(guestKey('guest17')),beforeOther);assert.equal(s.records.get('attendance/'+guestKey('guest19').slice(7)).status,'attended');
  assert.equal(JSON.stringify(record).includes(guestPhone),false);
  assert.equal((await s.sync({store:s.store,eventDate:'2026-12-19'})).updated,0);assert.equal(s.writes,1);
});

test('a resend never clears an existing confirmation and replies before it are reconciled',()=>{
  const original=outbound('ACoriginal',body(),'2026-12-15T18:00:00Z');
  const reply=inbound('1','2026-12-15T19:00:00Z');
  const resend=outbound('ACresend',body(),'2026-12-15T22:00:00Z');
  const result=verifiedGuestUpdate({},timeline([original,reply,resend]),'2026-12-19');
  assert.equal(result.response.choice,'1');assert.equal(result.booking.quoMessageId,'ACresend');
  const prior={choice:'3',receivedAt:'2026-12-15T23:00:00Z',eventId:'newer'};
  assert.deepEqual(verifiedGuestUpdate({response:prior},timeline([original,reply,resend]),'2026-12-19').response,prior);
});

test('another event, group thread, foreign inbox and wrong sender cannot supply a confirmation',async()=>{
  const later=outbound('AClater',body('December 22, 2026'),'2026-12-15T22:00:00Z');
  const afterOther=inbound('1','2026-12-15T23:00:00Z');
  const s=setup([outbound(),later,afterOther,inbound('3',undefined,'ACgroup',{to:[AMG_NUMBER,'+12025550102']}),inbound('3',undefined,'ACforeign',{phoneNumberId:'PNother'}),inbound('3',undefined,'ACwrong',{to:['+13017612910']}),outbound('ACagent',body(),undefined,{from:'+13017612910'}),inbound('1 thanks',undefined,'ACfreeform')]);
  await s.sync({store:s.store,eventDate:'2026-12-19'});assert.equal(s.records.get(guestKey('guest19')).response,null);
});

test('the latest valid received reply wins; opt-out is separate from attendance and reply',async()=>{
  const s=setup([outbound(),inbound('1','2026-12-15T20:10:00Z','ACone123'),inbound('2','2026-12-15T20:20:00Z','ACtwo123'),inbound('3','2026-12-15T20:30:00Z','ACthree'),inbound('STOP','2026-12-15T20:40:00Z','ACstop123')]);
  await s.sync({store:s.store,eventDate:'2026-12-19'});
  const r=s.records.get(guestKey('guest19'));assert.equal(r.response.choice,'3');assert.equal(r.smsOptedOut,true);
});

test('failed provider reads and incomplete or repeated cursors cannot erase saved replies',async()=>{
  for(const reply of [new Response('',{status:401}),Response.json({data:[]}),Response.json({data:[],nextCursor:'same'})]){
    const s=setup([],{request:async()=>reply.clone()});
    await assert.rejects(s.sync({store:s.store,eventDate:'2026-12-19'}));assert.equal(s.writes,0);
  }
});

test('conditional writes preserve a concurrently edited guest and report the conflict',async()=>{
  const s=setup([outbound(),inbound('1')],{conflict:true});
  const result=await s.sync({store:s.store,eventDate:'2026-12-19'});assert.equal(result.conflicts,1);assert.equal(result.updated,0);assert.equal(s.writes,0);
});

test('missing or invalid dates and wrong sender configuration fail closed before changes',async()=>{
  const s=setup([outbound()]);
  for(const date of [undefined,'2026-02-30','December 19','2026-12-19<script>'])await assert.rejects(s.sync({store:s.store,eventDate:date}));
  assert.equal(s.requests,0);
  const wrong=setup([outbound()],{fromNumber:'+12025550102'});await assert.rejects(wrong.sync({store:wrong.store,eventDate:'2026-12-19'}));assert.equal(wrong.writes,0);
});

test('pagination stays within discovered registered guest conversations, with exact sender and recipient filters',async()=>{
  const urls=[];
  const messages=await readAMGHistory({apiKey:'test',phoneNumberId:senderId,fromNumber:AMG_NUMBER,eventDate:'2026-12-19',eligibleHashes:new Set([phoneHash(secret,guestPhone)]),sessionSecret:secret,now:()=>now,request:async(url)=>{
    urls.push(String(url));
    if(url.pathname==='/conversations')return Response.json({data:[{phoneNumberId:senderId,participants:[guestPhone]},{phoneNumberId:senderId,participants:['+12025550102']},{phoneNumberId:'PNother',participants:[guestPhone]},{phoneNumberId:senderId,participants:[guestPhone,'+12025550103']}],nextCursor:null});
    assert([AMG_NUMBER,guestPhone].includes(url.searchParams.get('from')));assert([AMG_NUMBER,guestPhone].includes(url.searchParams.get('to')));
    return Response.json(url.searchParams.get('direction')==='incoming'?{data:[inbound('1')],nextCursor:null}:url.searchParams.get('after')?{data:[outbound()],nextCursor:null}:{data:[outbound()],nextCursor:'next'});
  }});
  assert.equal(messages.length,2);assert.equal(urls.length,4);assert(urls.some(u=>new URL(u).searchParams.get('after')==='next'));
  assert(urls.every(u=>new URL(u).searchParams.get('phoneNumberId')===senderId));
});

test('admin API checks authentication before reply sync and exposes no matching phone hashes',async()=>{
  const s=setup([outbound(),inbound('1')]);
  const handler=createAdminCaptainsHandler({authenticate:async r=>{if(r.headers.get('authorization')!=='Bearer admin')throw Object.assign(Error('Sign in required.'),{status:401});return{id:'admin'};},getStore:()=>s.store,syncReplies:s.sync,now:()=>now});
  const req=token=>new Request('https://example.test/api/admin/captains',{method:'POST',headers:{authorization:'Bearer '+token},body:JSON.stringify({action:'sync_replies',eventDate:'2026-12-19'})});
  assert.equal((await handler(req('wrong'))).status,401);assert.equal(s.requests,0);
  const res=await handler(req('admin'));assert.equal(res.status,200);const text=await res.text();assert(!text.includes(guestPhone));assert(!text.includes('phoneHash'));assert(text.includes('700 Aliceanna'));
});

test('guest cards distinguish provider delivery, actual replies, opt-out and attendance, and escape content',()=>{
  const guest={id:'key',eventDate:'2026-12-19',name:'<img src=x>',team:'AMG',attendance:'attended',response:'1',invitation:{body:body(),venue:'<script>bad</script>',status:'sent'}};
  const html=captainsRow(guest);assert.match(html,/Sent · delivery not confirmed/);assert.match(html,/Confirmed by text/);assert.match(html,/value="attended" selected/);assert.match(html,/&lt;script&gt;/);assert.doesNotMatch(html,/<img|<script>/);
  assert.match(captainsRow({...guest,invitation:{...guest.invitation,status:'delivered'}}),/Invitation · Delivered/);
  assert.match(captainsRow({...guest,smsOptedOut:true}),/Texting opted out/);
});

test('the private report reflects the same verified hotel and opt-out without changing attendance',async()=>{
  const {createReportHandler,sessionCookie}=await import('../netlify/functions/_shared/captains-count.mjs');
  const s=setup([outbound(),inbound('STOP',undefined,'ACstop123')]);
  await s.sync({store:s.store,eventDate:'2026-12-19'});
  const report=createReportHandler({passcode:'test',sessionSecret:secret,getStore:()=>s.store,now:()=>now});
  const html=await(await report(new Request('https://example.test/captains?date=2026-12-19&baseshop=AMG',{headers:{cookie:sessionCookie(secret,now)}}))).text();
  assert.match(html,/700 Aliceanna Street/);assert.match(html,/Texting opted out/);assert.match(html,/Attended/);assert.doesNotMatch(html,/2025550101|phoneHash/);
});


test('undated existing registrations acquire the latest verified invitation date while explicit other event dates remain unchanged',async()=>{
 const s=setup([outbound(),inbound('1')]);const key=guestKey('undated');s.records.set(key,{name:'Older undated guest',addedAt:'2026-12-07T00:00:00Z',phoneHash:phoneHash(secret,guestPhone)});
 // Include the added existing row in the fixture's conditional version model.
 const get=s.store.getWithMetadata;s.store.getWithMetadata=async k=>k===key?{data:structuredClone(s.records.get(k)),etag:'existing-undated'}:get(k);
 const set=s.store.setJSON;s.store.setJSON=async(k,v,o)=>{if(k===key){assert.equal(o.onlyIfMatch,'existing-undated');s.records.set(k,v);return{modified:true}}return set(k,v,o)};
 await s.sync({store:s.store,eventDate:'2026-12-19'});assert.equal(s.records.get(key).booking.date,'2026-12-19');assert.equal(s.records.get(guestKey('guest17')).booking,undefined);
 const other=outbound('AClater22',body('December 22, 2026'),'2026-12-15T23:00:00Z');
 assert.equal(verifiedGuestUpdate({addedAt:'2026-12-07T00:00:00Z'},timeline([outbound(),other]),'2026-12-19'),null);
});


test('manual entries reconcile only verified existing invitations using their private phone digest, without sending',async()=>{
 const s=setup([outbound(),inbound('1')]);
 const key=guestKey('guest19');s.records.set(key,{...s.records.get(key),source:'manual_form'});
 const result=await s.sync({store:s.store,eventDate:'2026-12-19'});
 assert.equal(result.matched,1);assert.equal(s.records.get(key).response.choice,'1');
 assert.equal(s.records.get(guestKey('manual')).booking,undefined);
 assert.match(captainsRow({id:key,name:'Guest',team:'AMG',source:'manual_form',eventDate:'2026-12-19',response:'1',invitation:{status:'delivered',body:body()}}),/Added here · Text reply: Confirmed by text/);
 assert.match(captainsRow({id:key,name:'Guest',team:'AMG',source:'manual_form',eventDate:'2026-12-19'}),/No text sent by this form/);
 const without=setup([inbound('1')]);without.records.set(key,{...without.records.get(key),source:'manual_form'});
 assert.equal((await without.sync({store:without.store,eventDate:'2026-12-19'})).matched,0);
 assert.equal(without.writes,0);
});


test('reply 2 means not attending when that is the instruction in the actual invitation',async()=>{
 const s=setup([outbound(),inbound('2')]);await s.sync({store:s.store,eventDate:'2026-12-19'});
 const response=s.records.get(guestKey('guest19')).response;assert.equal(response.choice,'2');assert.equal(response.meaning,'declined');
 assert.match(captainsRow({eventDate:'2026-12-19',response:'2',responseMeaning:response.meaning}),/data-reply="declined"/);
 const legacy=verifiedGuestUpdate({},timeline([outbound('ACold',body().replace('If you no longer can attend, please respond “2”','To reschedule, please respond “2”')),inbound('2')]),'2026-12-19');assert.equal(legacy.response.meaning,undefined);
});


test('exact confirm replies turn green without changing the original invitation or accepting unrelated phrases',async()=>{
 for(const text of ['confirm','CONFIRM','  Confirm  ']){const s=setup([outbound(),inbound(text)]);await s.sync({store:s.store,eventDate:'2026-12-19'});const record=s.records.get(guestKey('guest19'));assert.equal(record.response.choice,'1');assert.equal(record.booking.body,body());assert.match(captainsRow({eventDate:'2026-12-19',response:record.response.choice}),/data-reply="confirmed"/);}
 for(const text of ['unconfirmed','not confirm','confirm later']){const s=setup([outbound(),inbound(text)]);await s.sync({store:s.store,eventDate:'2026-12-19'});assert.equal(s.records.get(guestKey('guest19')).response,null);}
 const s=setup([outbound(),inbound('confirm','2026-12-15T20:10:00Z','ACconfirm'),inbound('2','2026-12-15T20:20:00Z','ACdecline')]);await s.sync({store:s.store,eventDate:'2026-12-19'});assert.equal(s.records.get(guestKey('guest19')).response.meaning,'declined');
});


test('automatic first reply hydrates only its registered guest from a verified dated invitation with no prior browser sync',async()=>{
 const s=setup([]);let requests=0;
 const automatic=createIncomingReplySync({apiKey:'test',phoneNumberId:senderId,fromNumber:AMG_NUMBER,sessionSecret:secret,now:()=>now,request:async(url,init)=>{
  requests++;assert.equal(init.method,'GET');assert.equal(url.pathname,'/messages');
  assert.equal(url.searchParams.get('phoneNumberId'),senderId);
  assert.equal(url.searchParams.get('to'),url.searchParams.get('direction')==='outgoing'?guestPhone:AMG_NUMBER);
  return Response.json({data:url.searchParams.get('direction')==='outgoing'?[outbound()]:[],nextCursor:null});
 }});
 assert.equal(s.records.get(guestKey('guest19')).booking,undefined);
 const first=await automatic({store:s.store,sender:guestPhone,resource:inbound('1'),eventId:'EVfirst'});
 assert.equal(first.status,'recorded');let record=s.records.get(guestKey('guest19'));assert.equal(record.response.choice,'1');assert.equal(record.booking.date,'2026-12-19');assert.match(record.booking.venue,/700 Aliceanna/);assert.equal(s.records.get(guestKey('guest17')).booking,undefined);
 assert.equal((await automatic({store:s.store,sender:guestPhone,resource:inbound('2','2026-12-15T22:00:00Z','ACred123'),eventId:'EVred'})).status,'recorded');
 record=s.records.get(guestKey('guest19'));assert.equal(record.response.meaning,'declined');assert.equal(requests,4);
 const writes=s.writes;await automatic({store:s.store,sender:guestPhone,resource:inbound('2','2026-12-15T22:00:00Z','ACred123'),eventId:'EVred'});assert.equal(s.writes,writes);
 assert.equal(JSON.stringify(record).includes(guestPhone),false);
});

test('automatic reply cannot infer an event from submission date and conflicts require a provider retry',async()=>{
 for(const conflict of [false,true]){
  const s=setup([],{conflict});const automatic=createIncomingReplySync({apiKey:'test',phoneNumberId:senderId,fromNumber:AMG_NUMBER,sessionSecret:secret,now:()=>now,request:async url=>Response.json({data:conflict && url.searchParams.get('direction')==='outgoing'?[outbound()]:[],nextCursor:null})});
  const run=()=>automatic({store:s.store,sender:guestPhone,resource:inbound('1'),eventId:'EVfirst'});
  if(conflict)await assert.rejects(run(),/retry delivery/);else assert.equal((await run()).status,'no_booking_match');assert.equal(s.writes,0);
 }
});
