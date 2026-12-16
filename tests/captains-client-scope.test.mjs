import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/admin.mjs',import.meta.url),'utf8');
const functions=source.slice(source.indexOf('async function loadCaptains('),source.indexOf('\nfunction showStartup('));
function fixture(api){
 const fields=new Map();const state={guests:[],date:'2026-12-19',loading:false,syncing:false,requestId:0};let calls=0;
 const scope={AbortController,Date,Intl,state,lookup:id=>{if(!fields.has(id))fields.set(id,{textContent:'',hidden:true,setAttribute(){}});return fields.get(id)},api:async(...args)=>{calls++;return api(...args)},render:()=>{},toast:()=>{}};
 vm.runInNewContext(`let accountUserId='owner';const captainsState=this.state;const $=this.lookup;const captainsApi=this.api;const renderCaptains=this.render;const captainsDate=d=>d;const toast=this.toast;${functions};this.load=loadCaptains;this.sync=syncCaptains;this.retire=()=>{accountUserId='another';captainsState.requestId++;captainsState.controller?.abort();captainsState.guests=[];captainsState.loading=false;captainsState.syncing=false};`,scope);
 return{...scope,fields,get calls(){return calls}};
}

test('a late private tracker list cannot render after the account scope retires',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);const s=fixture(()=>pending);const load=s.load();s.retire();resolve({guests:[{name:'Private old account guest'}]});await load;assert.equal(s.state.guests.length,0);
});

test('concurrent sync clicks make one read-sync request and a retired result is withheld',async()=>{
 let resolve;const pending=new Promise(r=>resolve=r);let selected;
 const s=fixture(body=>{selected=body;return pending});const first=s.sync();await s.sync();assert.equal(s.calls,1);assert.equal(selected.eventDate,'2026-12-19');assert.equal(selected.action,'sync_replies');s.retire();resolve({guests:[{name:'Private guest'}],sync:{checkedAt:new Date().toISOString(),matched:1,conflicts:0}});await first;assert.equal(s.state.guests.length,0);
});

test('background reply-check failure leaves saved guest cards and the page free of a persistent notice',async()=>{
 const s=fixture(()=>{throw new Error('Quo temporarily unavailable')});
 s.state.guests=[{name:'Saved guest'}];
 await s.sync(true);
 assert.equal(s.state.guests[0].name,'Saved guest');
 assert.equal(s.fields.has('#captains-error'),false);
 await s.sync();
 assert.equal(s.fields.get('#captains-error').hidden,false);
 assert.match(s.fields.get('#captains-error').textContent,/Quo temporarily unavailable/);
});

test('the real CRM startup request does not depend on a tracker-only cancellation signal',async()=>{
 const apiSource=source.slice(source.indexOf('async function api('),source.indexOf('\nfunction toast('));
 let request;
 const scope={authClient:{auth:{getSession:async()=>({data:{session:{access_token:'fixture-admin-token'}}})}},fetch:async(url,options)=>{request={url,options};return{ok:true,json:async()=>({contacts:[],groups:[]})}}};
 vm.runInNewContext(`const authClient=this.authClient;${apiSource};this.call=api`,scope);
 await scope.call();assert.equal(request.url,'/api/admin/crm');assert.equal(request.options.method,'GET');assert.equal(request.options.signal,undefined);
});
