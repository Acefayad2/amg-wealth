import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
const source=fs.readFileSync(new URL('../src/admin.mjs',import.meta.url),'utf8');
const renderer=source.slice(source.indexOf('const captainsMonth ='),source.indexOf('\nasync function loadCaptains('));

test('background tracker reads preserve existing picker/row nodes; changed records still render',()=>{
 const fields=new Map();
 const lookup=id=>{if(!fields.has(id)){let html='';fields.set(id,{value:'',childNodes:[],writes:0,disabled:false,setAttribute(){},get innerHTML(){return html},set innerHTML(value){html=value;this.writes++;this.childNodes=[{}]}})}return fields.get(id)};
 const state={guests:[{id:'guest',name:'Fictional guest',eventDate:'2026-12-19',attendance:'pending'}],rawGuests:[],month:'',date:'',loading:false,syncing:false,busyId:null};state.rawGuests=state.guests;
 const scope={state,lookup,Intl,Date};
 vm.runInNewContext(`const $=this.lookup;const captainsState=this.state;const escapeHtml=String;const captainsDate=String;const captainsRow=g=>g.id+g.attendance;${renderer};this.render=renderCaptains;`,scope);
 scope.render();const original=[...['#captains-month','#captains-date','#captains-list'].map(id=>lookup(id).childNodes[0])];
 state.loading=true;scope.render();state.loading=false;state.checkedAt='2026-12-17T22:00:00Z';scope.render();
 for(const [index,id]of ['#captains-month','#captains-date','#captains-list'].entries()){assert.equal(lookup(id).childNodes[0],original[index]);assert.equal(lookup(id).writes,1)}
 assert.equal(lookup('#captains-month').disabled,false);assert.equal(lookup('#captains-date').disabled,false);
 state.guests[0].attendance='attended';scope.render();assert.equal(lookup('#captains-list').writes,2);assert.match(lookup('#captains-list').innerHTML,/attended/);
 lookup('#captains-list').childNodes=[];scope.render();assert.equal(lookup('#captains-list').writes,3,'cleared private rows render again after a new verified session');
 state.guests.push({id:'same-event',name:'Another person',team:'ACE',eventDate:'2026-12-19',attendance:'pending'},{id:'other-event',name:'Fictional guest',team:'AMG',eventDate:'2026-12-22',attendance:'pending'});
 state.query='fictional guest';scope.render();assert.equal(lookup('#captains-list').innerHTML,'guestattended');assert.match(lookup('#captains-summary').textContent,/2 guests for this event.*1 matching search/);
 state.query='ACE';scope.render();assert.equal(lookup('#captains-list').innerHTML,'same-eventpending');
});
