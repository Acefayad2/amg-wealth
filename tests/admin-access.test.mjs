import test from 'node:test';import assert from 'node:assert/strict';import fs from 'node:fs';import vm from 'node:vm';import {transformSync} from 'esbuild';
const code=transformSync(fs.readFileSync('netlify/functions/admin-access.mts','utf8'),{loader:'ts',format:'cjs',target:'es2022'}).code;
function fixture({user={id:'fixture-user'},rows=[{}],status=null}={}){const module={exports:{}};let queries=0;vm.runInNewContext(code,{module,Response,require:name=>name.includes('supabase')?{getAuthenticatedUser:async()=>{if(status)throw Object.assign(Error('private'),{status});return{user}}}:{getInquiryPool:()=>({query:async(sql,args)=>{queries++;assert.deepEqual([...args],['fixture-user']);return{rows}}})}});return{run:module.exports.default,get queries(){return queries}}}
test('Communications access requires a verified identity and exact existing admin membership',async()=>{
 const req=new Request('https://anointedmoneygroup.com/api/admin/access');
 const allowed=fixture();const a=await allowed.run(req);assert.equal(a.status,200);assert.deepEqual(await a.json(),{communications:true,userId:'fixture-user'});assert.match(a.headers.get('cache-control'),/private, no-store/);
 assert.equal((await fixture({rows:[]}).run(req)).status,403);
 const missing=fixture({status:401});assert.equal((await missing.run(req)).status,401);assert.equal(missing.queries,0);
 assert.equal((await fixture().run(new Request(req.url,{method:'POST'}))).status,405);
});
