'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const path = require('node:path');
const raw = fs.readFileSync(path.join(__dirname,'../public/app.js'), 'utf8');
const source = raw.split('\ninit();')[0];
function browserScript() {
  const ctx = vm.createContext({
    location: {protocol:'http:', pathname:'/', hash:'#/verify-email'},
    window: {location:{pathname:'/'}, __HOSTNOVA_PREVIEW__:false},
    document: {querySelector:()=>null},
    console,
    setTimeout
  });
  vm.runInContext(source,ctx,{filename:'public/app.js'});
  return ctx;
}
test('unverified customer must verify email before entering their dashboard',()=>{
  const ctx=browserScript();
  vm.runInContext('state.cfg={setup:{email_verification:true}}',ctx);
  assert.equal(vm.runInContext("postSignInDestination({role:'customer',email_verified_at:null},null)",ctx),'verify-email');
  assert.match(source,/if\(verificationRequired\(\) && VERIFY_FIRST_PAGES\.has\(current\)\)/);
  assert.match(source,/const VERIFY_FIRST_PAGES/);
});
test('verification page includes correction with password and sign-out/create-account action',()=>{
  const ctx=browserScript();
  vm.runInContext("state.user={role:'customer',name:'Test',email:'wrong@example.com',auth_source:'database',email_verified_at:null};state.cfg={setup:{email_verification:true}}",ctx);
  const html=vm.runInContext('verifyEmailPage()',ctx);
  assert.match(html,/wrong@example.com/);
  assert.match(html,/data-form="change-email"/);
  assert.match(html,/name="current_password"/);
  assert.match(html,/data-action="logout-and-register"/);
  assert.doesNotMatch(html,/Go to my dashboard/);
  assert.match(html,/Send \/ resend a six-digit code/);
  assert.doesNotMatch(html,/placeholder="123456"/);
});
test('verification page escapes untrusted email HTML',()=>{
  const ctx=browserScript();
  vm.runInContext("state.user={role:'customer',email:'bad\\\"\\u003e\\u003cscript\\u003e',auth_source:'database',email_verified_at:null};state.cfg={setup:{email_verification:true}}",ctx);
  const html=vm.runInContext('verifyEmailPage()',ctx);
  assert.doesNotMatch(html,/<script>/);
});
test('customer registration sends real OTP only after account was created, with retryable errors',()=>{
  assert.match(source,/newAccount:f\.dataset\.form==='register'/);
  assert.match(source,/if\(newAccount\)/);
  assert.match(source,/await api\('\/auth\/email\/send'/);
  assert.match(source,/We sent your email confirmation code/);
});
test('server keeps domain purchases blocked until email verification',()=>{
  const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
  assert.match(server,/Verify your email address before purchasing a domain/);
  assert.match(server,/app\.post\('\/api\/auth\/change-email',auth,passwordChangeLimiter/);
  assert.match(server,/password_hash FROM users WHERE id=\$1/);
});
test('signed-in visitor sees account switch on public register page instead of silent redirect',()=>{
  const ctx=browserScript();
  vm.runInContext("state.user={role:'customer',email:'first@example.com',email_verified_at:null};state.cfg={setup:{email_verification:true}}",ctx);
  const html=vm.runInContext("signedInAccessPage('register')",ctx);
  assert.match(html,/already signed in/);
  assert.match(html,/first@example.com/);
  assert.match(html,/data-action="logout-and-register"/);
  assert.match(source,/state\.user\?signedInAccessPage\(r\):authPage\(r\)/);
});
