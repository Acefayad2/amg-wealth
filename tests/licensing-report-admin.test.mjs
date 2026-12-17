import test from 'node:test';
import assert from 'node:assert/strict';
import { createLicensingReportHandler } from '../netlify/functions/_shared/licensing-report-admin.mjs';
const origin='https://anointedmoneygroup.com';
const req=(body={action:'send'},headers={})=>new Request(`${origin}/api/admin/licensing-report`,{method:'POST',headers:{origin,'content-type':'application/json',...headers},body:JSON.stringify(body)});
function fixture(authenticate=async()=>({id:'admin'})) {let sends=0;return{get sends(){return sends},handler:createLicensingReportHandler({authenticate,sendReport:async verify=>{await verify();sends++;return{status:'sent',day:'2026-12-17',count:2,emailId:'fixture-receipt'}}})};}
test('report sends require verified administrator access, same-origin JSON and a fixed action',async()=>{
  const f=fixture();
  for(const r of [req({action:'send',to:'foreign@example.invalid'}),req({action:'send',month:'2026-11'}),req(null),req({action:'other'}),req({}, {origin:'https://foreign.example'}),req({}, {'content-type':'text/plain'})])assert((await f.handler(r)).status>=400);
  assert.equal((await f.handler(new Request(`${origin}/api/admin/licensing-report`))).status,405);
  assert.equal(f.sends,0);
});
test('unauthenticated and unauthorized requests cannot invoke delivery',async()=>{
  for(const status of [401,403]){const f=fixture(async()=>{throw Object.assign(Error('Private detail'),{status})});const r=await f.handler(req());assert.equal(r.status,status);assert.equal(f.sends,0);assert(!JSON.stringify(await r.json()).includes('Private detail'));}
});
test('changed or revoked administrator is rechecked immediately before provider delivery',async()=>{
  let checks=0;
  const f=fixture(async()=>({id:++checks===1?'admin':'different-user'}));
  assert.equal((await f.handler(req())).status,403);assert.equal(f.sends,0);
});
test('authorized send rechecks access, returns private receipt and accepts no caller destination',async()=>{
  let checks=0;const f=fixture(async()=>{checks++;return{id:'admin'}});
  const r=await f.handler(req());assert.equal(r.status,200);assert.equal(f.sends,1);assert.equal(checks,3);
  assert.match(r.headers.get('cache-control'),/private, no-store/);assert.equal((await r.json()).emailId,'fixture-receipt');
});
test('missing credential and failed record read remain explicit failures without empty-report success',async()=>{
  for(const status of ['not_configured','read_failed','preview_disabled']){const h=createLicensingReportHandler({authenticate:async()=>({id:'admin'}),sendReport:async()=>({status})});const r=await h(req());assert.equal(r.status,503);assert((await r.json()).error);}
});
