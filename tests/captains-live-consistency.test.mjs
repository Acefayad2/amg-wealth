import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { createAdminCaptainsHandler } from '../netlify/functions/_shared/captains-admin.mjs';
import { readBoardGuests, boardModel } from '../netlify/functions/_shared/bom-board.mjs';
import { canonicalCaptainsRedirect } from '../netlify/functions/_shared/captains-route.mjs';

test('Communications and the board share real guest counts, latest replies and attendance, keeping QA records separately',async()=>{
 const records=new Map([
 ['guests/a',{name:'Real guest',team:'AMG',phoneHash:'private-digest',eventDate:'2026-12-19',response:{choice:'1',receivedAt:'2026-12-16T12:00:00Z'}}],
 ['guests/b',{name:'Repeat submission',team:'AMG',phoneHash:'private-digest',eventDate:'2026-12-19',response:{choice:'2',meaning:'declined',receivedAt:'2026-12-16T13:00:00Z'}}],
 ['attendance/b',{status:'attended',updatedAt:'2026-12-16T14:00:00Z'}],
 ['guests/c',{name:'Another event',team:'AMG',phoneHash:'private-digest',eventDate:'2026-12-17'}],
 ['guests/d',{name:'Explicit QA',isTest:true,team:'ACE',eventDate:'2026-12-19'}],
 ['guests/e',{name:'Fictional Captains QA Date19B',team:'CFC',eventDate:'2026-12-19'}],
 ['guests/f',{name:'Jacob Fayad',source:'manual_form',team:'ACE',eventDate:'2026-12-19'}],
 ]);
 const store={list:async({prefix})=>({blobs:[...records.keys()].filter(k=>k.startsWith(prefix)).map(key=>({key}))}),get:async key=>records.get(key)};
 const now=Date.parse('2026-12-16T16:00:00Z');
 const handler=createAdminCaptainsHandler({authenticate:async()=>({id:'test-admin'}),getStore:()=>store,now:()=>now});
 const payload=await (await handler(new Request('https://example.test/api/admin/captains'))).json();
 const model=boardModel(await readBoardGuests(store,now),new URLSearchParams('month=2026-12&bom=2026-12-19'),now);
 assert.equal(payload.guests.length,6);assert.equal(payload.canonicalGuests.length,2);
 const selected=payload.canonicalGuests.filter(g=>g.eventDate==='2026-12-19');
 assert.equal(selected.length,model.eventTotals.invited);assert.equal(selected[0].response,'2');assert.equal(selected[0].responseMeaning,'declined');assert.equal(selected[0].attendance,'attended');
 assert.equal(model.guests[0].reply.label,'Not attending');assert.equal(model.guests[0].attendance,'attended');
 assert.equal(payload.guests.filter(g=>g.isTest).length,3);assert.equal(JSON.stringify(payload).includes('private-digest'),false);assert.equal(payload.checkedAt,new Date(now).toISOString());
});

test('legacy Captains links resolve to one board with exact event and team scope',()=>{
 const redirect=canonicalCaptainsRedirect(new Request('https://anointedmoneygroup.com/captains?date=2026-12-19&baseshop=AMG&rank=attended'));
 assert.equal(redirect.status,302);assert.equal(redirect.headers.get('location'),'/bom-guests?month=2026-12&bom=2026-12-19&team=AMG&rank=attended#event-guests');
 assert.equal(canonicalCaptainsRedirect(new Request('https://example.test/captains?date=https://other.example&baseshop=%3Cscript%3E')).headers.get('location'),'/bom-guests');
});

test('the private board refreshes on foreground and history restore, without interrupting filter editing or looping on normal load',()=>{
 const documentEvents={},windowEvents={};let tick,reloads=0,authenticated=true,editing=false;
 const document={visibilityState:'visible',querySelector:()=>authenticated?{}:null,activeElement:{matches:()=>editing},addEventListener:(type,fn)=>documentEvents[type]=fn};
 vm.runInNewContext(fs.readFileSync(new URL('../assets/bom-board.mjs',import.meta.url),'utf8'),{document,window:{location:{reload:()=>reloads++},addEventListener:(type,fn)=>windowEvents[type]=fn},setInterval:fn=>tick=fn});
 tick();assert.equal(reloads,1);document.visibilityState='hidden';tick();documentEvents.visibilitychange();assert.equal(reloads,1);
 document.visibilityState='visible';documentEvents.visibilitychange();assert.equal(reloads,2);windowEvents.pageshow({persisted:false});assert.equal(reloads,2);windowEvents.pageshow({persisted:true});assert.equal(reloads,3);
 editing=true;tick();assert.equal(reloads,3);editing=false;authenticated=false;tick();assert.equal(reloads,3);
});
