
'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');const path=require('node:path');const vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8').split('\ninit();')[0];
function context(){const ctx=vm.createContext({location:{protocol:'http:',pathname:'/',hash:'#/login'},window:{location:{pathname:'/'}},document:{querySelector:()=>null},console,setTimeout});vm.runInContext(source,ctx);return ctx;}
test('unverified new or existing customer always goes to verification',()=>{
 const c=context();vm.runInContext('state.cfg={setup:{email_verification:true}}',c);
 assert.equal(vm.runInContext("postSignInDestination({role:'customer',email_verified_at:null},'dashboard')",c),'verify-email');
 assert.equal(vm.runInContext("postSignInDestination({role:'customer',email_verified_at:null},'hosting')",c),'verify-email');
});
test('verified customer goes to dashboard, admin goes to separate admin centre',()=>{
 const c=context();vm.runInContext('state.cfg={setup:{email_verification:true}}',c);
 assert.equal(vm.runInContext("postSignInDestination({role:'customer',email_verified_at:'2026-10-23T13:00:00Z'},null)",c),'dashboard');
 assert.equal(vm.runInContext("postSignInDestination({role:'admin',email_verified_at:null},null)",c),'admin');
});
test('verification page contains a code form and a resend button but no dashboard bypass',()=>{
 const c=context();vm.runInContext("state.user={role:'customer',email:'abc@example.com',email_verified_at:null};state.cfg={setup:{email_verification:true}}",c);
 const html=vm.runInContext('verifyEmailPage()',c);
 assert.match(html,/data-form="email-verify"/);assert.match(html,/data-form="email-send"/);
 assert.doesNotMatch(html,/Go to my dashboard/);
});
test('route gate redirects direct dashboard visits to verify-email and verifies before redirect',()=>{
 assert.match(source,/VERIFY_FIRST_PAGES\.has\(current\)\)\{go\('verify-email'\)/);
 assert.match(source,/go\('dashboard'\);await refreshPage\(\);return;\}/);
});

test('server restricts unverified customers accessing private API data',()=>{
 const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
 assert.match(server,/req\.path\.startsWith\('\/api\/'\)/);
 assert.match(server,/!req\.path\.startsWith\('\/api\/auth\/'\)/);
 assert.match(server,/Verify your email before accessing the dashboard and services/);
});
