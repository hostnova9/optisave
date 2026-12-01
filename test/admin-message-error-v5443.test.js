'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const server=fs.readFileSync(path.join(__dirname,'..','server.js'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'..','public/app.js'),'utf8');
test('Message Centre POST success cannot be downgraded to a sending failure by history refresh',()=>{
  assert.match(app,/const out=await api\('\/admin\/messages',[^\n]+/);
  assert.match(app,/try\{await loadAdminMessages\(\);\}catch\(e\)\{refreshFailed=true/);
  assert.match(app,/Message is saved, but the history list did not refresh/);
});
test('Production Message Centre errors are reported using safe trace references, never raw SQL',()=>{
  assert.match(server,/const ref='HN-'\+crypto\.randomBytes\(4\)/);
  assert.match(server,/console\.error\('HostNova request failure'/);
  assert.match(server,/error_ref:ref/);
  assert.match(server,/Message Centre storage needs attention/);
  assert.doesNotMatch(server,/if\(process\.env\.NODE_ENV!==\x27production\x27\) console\.error\(err\)/);
});
test('Do not promise email delivery just because its queue insert succeeded',()=>{
  assert.match(server,/Email queued for/);
  assert.match(server,/provider delivery is tracked separately/);
});
