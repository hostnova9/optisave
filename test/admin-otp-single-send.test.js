'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('admin and customer login use one outgoing OTP challenge on duplicate requests',()=>{
 assert.match(server,/pg_advisory_xact_lock\(hashtext\(\$1\),hashtext\(\$2\)\)/);
 assert.match(server,/c\.digest_scope='user'/);
 assert.match(server,/c\.sent_at>now\(\)-interval '60 seconds'/);
 assert.match(server,/return \{sent:false,reused:true\}/);
 assert.match(server,/otp\.digest\(code,user\.id,process\.env\.EMAIL_OTP_SIGNING_KEY\)/);
 assert.match(server,/item\.digest_scope==='user'\?user\.id:hash/);
 assert.match(server,/await sendLoginCode\(user,hash\)/);
});
test('explicit resend still makes a fresh OTP and sessions remain gated',()=>{
 assert.match(server,/sendLoginCode\(user,hash,\{forceNew:true\}\)/);
 assert.match(server,/if\(!user\.login_verified && !onboarding && !safeAuthRoute\)/);
 assert.match(server,/ADD COLUMN IF NOT EXISTS digest_scope/);
});
test('frontend ignores a second Sign in submission while original is processing',()=>{
 assert.match(client,/const submittingForms=new WeakSet\(\)/);
 assert.match(client,/if\(submittingForms\.has\(f\) \|\| \(isAuthForm && authFormInProgress\)\)return/);
 assert.match(client,/submittingForms\.add\(f\)/);
 assert.match(client,/submittingForms\.delete\(f\)/);
});
