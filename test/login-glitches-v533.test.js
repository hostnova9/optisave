'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

function uiContext(fetchImpl){
 const replaced=[];let redirect='#/login';
 const location={protocol:'https:',pathname:'/admin',get hash(){return redirect;},set hash(v){redirect=v;},replace:x=>replaced.push(x)};
 const doc={hidden:false,querySelector:()=>null};
 const ctx=vm.createContext({location,window:{location,scrollTo(){}},document:doc,console,Date,setTimeout,clearTimeout,
  fetch:fetchImpl||(async()=>({ok:true,json:async()=>({ok:true})})),});
 vm.runInContext(client.split('\ninit();')[0],ctx);
 return {ctx,replaced,doc};
}

test('existing OTP session is reused only after matching user + password path',async()=>{
 assert.match(server,/const allowed=user\.auth_source==='env_owner'/);
 assert.match(server,/if\(!allowed\)throw bad\('Invalid credentials\.'/);
 assert.match(server,/const existing=needsOtp\?await existingPendingLogin\(req,user\.id\):null/);
 assert.match(server,/const hash=existing\?\.hash \|\| await issueSession\(res,user\.id\)/);
 assert.match(server,/if\(needsOtp && !codeReused\)/);
 assert.match(server,/login_otp_reused:codeReused/);
 const source=server.slice(server.indexOf('async function existingPendingLogin('),server.indexOf('async function sessionFromCookie('));
 const token='abc-strong-random-token';const hash=crypto.createHash('sha256').update(token).digest('hex');
 let calls=0;
 const ctx=vm.createContext({crypto,Date,LOGIN_OTP_PENDING_SECONDS:1800,cookieName:'__Host-hn_session',
  parseCookies:h=>Object.fromEntries(h.split(';').map(part=>part.trim().split('='))),
  query:async(sql,params)=>{calls++;assert.equal(params[0],hash);assert.equal(params[1],'owner-id');
    return {rows:[{token_hash:hash,code_expires_at:new Date(Date.now()+600000),code_sent_at:new Date(Date.now()-15000)}]};}
 });
 vm.runInContext(source,ctx);
 const existing=await vm.runInContext(`existingPendingLogin({headers:{cookie:'__Host-hn_session=${token}'}},'owner-id')`,ctx);
 assert.equal(existing.hash,hash);assert.equal(existing.hasCode,true);
 assert(existing.secondsUntilResend>=44 && existing.secondsUntilResend<=46);
 assert.equal(calls,1);
});

test('resend is visibly disabled during cooldown, without rendering a second sign-in form',()=>{
 const {ctx}=uiContext();
 vm.runInContext("state.pendingLoginEmail='admin@example.com';state.loginOtpPending=true;state.otpResendAvailableAt=Date.now()+60000",ctx);
 const html=vm.runInContext('loginOtpPage()',ctx);
 assert.match(html,/data-form="login-otp"/);
 assert.doesNotMatch(html,/data-form="login"/);
 assert.match(html,/data-action="login-otp-resend" disabled/);
 assert.match(html,/Resend in 60s/);
 const again=vm.runInContext('state.otpResendAvailableAt=0;loginOtpPage()',ctx);
 assert.match(again,/data-action="login-otp-resend" >Resend code/);
});

test('stale failed API request cannot log out a newly started OTP flow',async()=>{
 let resolveReq;
 const {ctx,replaced}=uiContext(()=>new Promise(resolve=>{resolveReq=resolve;}));
 vm.runInContext("state.user={role:'admin',email_verified_at:'2026-10-26'};state.cfg={};",ctx);
 const pending=vm.runInContext("api('/admin/example')",ctx);
 vm.runInContext("authGeneration++;state.user=null;state.loginOtpPending=true;state.pendingLoginEmail='admin@example.com'",ctx);
 resolveReq({ok:false,status:401,json:async()=>({code:'SESSION_EXPIRED',error:'Earlier session expired'})});
 await assert.rejects(pending,/Earlier session expired/);
 assert.deepEqual(replaced,[]);
 assert.equal(vm.runInContext('state.loginOtpPending',ctx),true);
});

test('current session expiry redirects once WITHOUT firing a racing logout request',async()=>{
 let hits=0;
 const {ctx,replaced}=uiContext(async()=>{hits++;return {ok:false,status:401,json:async()=>({code:'SESSION_EXPIRED',error:'Session expired'})};});
 vm.runInContext("state.user={role:'admin',email_verified_at:'2026-10-26'};state.cfg={};",ctx);
 await assert.rejects(vm.runInContext("api('/admin/example')",ctx),/Session expired/);
 assert.deepEqual(replaced,['/admin#/login']);
 assert.equal(hits,1);
});

test('OTP completion navigates exactly once without duplicate dashboard fetch',()=>{
 assert.match(client,/if\(adminPortalMode\)\{go\('admin'\);toast\('Welcome back!'\);return;/);
 assert.doesNotMatch(client,/if\(adminPortalMode\)\{go\('admin'\);await refreshPage\(\)/);
 assert.match(client,/if\(submittingForms\.has\(f\) \|\| \(isAuthForm && authFormInProgress\)\)return/);
 assert.match(client,/setInterval\(updateOtpResendButton,1000\)/);
});

test('two near-simultaneous Sign in submits make only one network request',async()=>{
 const {ctx}=uiContext();
 let called=0,finish;
 const deferred=new Promise(resolve=>finish=resolve);
 const submit={disabled:false,isConnected:true};
 const form={dataset:{form:'login'},querySelector:()=>submit};
 ctx.FormData=function(){return new Map([['email','admin@example.com'],['password','not-a-real-password']]);};
 // Keep the backend request outstanding while a second tap arrives.
 vm.runInContext("api=async(path)=>{globalThis.loginRequests=(globalThis.loginRequests||0)+1;return globalThis.loginDeferred;}; afterLogin=async()=>{};",ctx);
 ctx.loginDeferred=deferred;
 const event={target:form,preventDefault(){}};
 const first=vm.runInContext('handleForm(globalThis.loginEvent)',Object.assign(ctx,{loginEvent:event}));
 const second=vm.runInContext('handleForm(globalThis.loginEvent)',ctx);
 assert.equal(vm.runInContext('loginRequests',ctx),1);
 finish({user:{email:'admin@example.com',email_verified_at:'2026-10-26'},login_otp_required:true});
 await Promise.all([first,second]);
 assert.equal(submit.disabled,false);
});
