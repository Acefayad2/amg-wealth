import test from 'node:test';
import assert from 'node:assert/strict';
import { isAmgAppHost, embeddedInAmg } from '../lib/app-embed.ts';

test('cookie sessions are limited to the exact AMG app and its deploy previews',()=>{
 for(const host of ['amg-app.netlify.app','deploy-preview-66--amg-app.netlify.app','6b206b9bf0a4dce277e58fd4--amg-app.netlify.app']) assert.equal(isAmgAppHost(host),true);
 for(const host of ['anointedmoneygroup.com','evil-amg-app.netlify.app','amg-app.netlify.app.evil.invalid','deploy-preview-66--other.netlify.app']) assert.equal(isAmgAppHost(host),false);
 assert.equal(embeddedInAmg(),false);
});
