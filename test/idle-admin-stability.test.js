'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const root=path.join(__dirname,'..');
const js=fs.readFileSync(path.join(root,'public/app.js'),'utf8').split('\ninit();')[0];
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
function makeContext(pathname='/'){
  const replaced=[];
  let nextId=0;
  const pending=new Map();
  const doc={hidden:false,querySelector:()=>null};
  const location={protocol:'https:',pathname,hash:'#/dashboard',replace:url=>replaced.push(url)};
  const ctx=vm.createContext({location,document:doc,window:{location,__HOSTNOVA_PREVIEW__:false},
    console,setTimeout:(cb)=>{const id=++nextId;pending.set(id,cb);return id;},
    clearTimeout:id=>pending.delete(id),fetch:async()=>({ok:true,json:async()=>({ok:true})}),
  });
  vm.runInContext(js,ctx);
  vm.runInContext('let mockTime=Date.now(); Date.now=()=>mockTime;',ctx);
  return {ctx,doc,replaced,pending};
}
test('repeated real foreground interactions beyond one hour keep the user logged in',async()=>{
  const {ctx,replaced}=makeContext();
  vm.runInContext("state.user={role:'customer',email_verified_at:'2026-10-24'};state.cfg={};state.lastInteractionAt=mockTime;state.lastActivityPing=mockTime;",ctx);
  for(let count=0;count<7;count++){
    vm.runInContext('mockTime+=4*60*1000;trackRealActivity();',ctx);
  }
  assert.equal(vm.runInContext('!!state.user',ctx),true);
  assert.equal(replaced.length,0);
  assert.equal(vm.runInContext('mockTime-state.lastInteractionAt',ctx),0);
});
test('time away from the phone counts; a resumed page checks server before granting access',async()=>{
  const {ctx,doc,replaced}=makeContext();
  vm.runInContext("state.user={role:'customer',email_verified_at:'2026-10-24'};state.cfg={};state.lastInteractionAt=mockTime;state.lastActivityPing=mockTime;",ctx);
  doc.hidden=true;
  vm.runInContext('mockTime+=61*60*1000;trackRealActivity();',ctx);
  assert.equal(vm.runInContext('!!state.user',ctx),true);
  doc.hidden=false;
  vm.runInContext("api=async(path)=>({login_otp_required:false,last_activity_at:new Date(mockTime-61*60*1000).toISOString()});",ctx);
  await vm.runInContext('confirmIdleExpiry()',ctx);
  assert.equal(vm.runInContext('!!state.user',ctx),false);
  assert.deepEqual(replaced,['/#/login']);
});
test('inactivity handling sends admin back to admin login rather than public login',async()=>{
  const {ctx,doc,replaced}=makeContext('/admin');
  vm.runInContext("state.user={role:'admin'};state.cfg={};state.lastInteractionAt=mockTime;mockTime+=61*60*1000;api=async()=>({login_otp_required:false,last_activity_at:new Date(mockTime-61*60*1000).toISOString()});",ctx);
  await vm.runInContext('confirmIdleExpiry()',ctx);
  assert.deepEqual(replaced,['/admin#/login']);
  assert.equal(vm.runInContext('adminPortalMode',ctx),true);
});
test('backend has separate OTP-pending deadline and 60 minute rolling authenticated deadline',()=>{
  assert.match(server,/const INACTIVITY_SECONDS = 60 \* 60/);
  assert.match(server,/const LOGIN_OTP_PENDING_SECONDS = 30 \* 60/);
  assert.match(server,/s\.login_verified=true AND s\.last_activity_at>/);
  assert.match(server,/s\.login_verified=false AND s\.created_at>/);
  assert.match(server,/login_verified=true AND last_activity_at>now\(\)-\(\$2::int/);
  assert.match(server,/expires_at>now\(\) AND created_at>now\(\)-\(\$2::int/);
  assert.match(server,/app\.post\('\/api\/auth\/login\/verify'/);
});
test('admin login and code entry stay at /admin without public-page redirect',()=>{
  assert.match(js,/if\(!state\.user\)\{if\(current!=='login'\)\{go\('login'\)/);
  assert.match(js,/adminPortalMode\?adminGuestHeader\(\)\+loginOtpPage\(\)/);
  assert.match(js,/if\(adminPortalMode\)\{go\('admin'\);toast\('Welcome back!'\)/);
  assert.match(js,/state\.loginOtpPending=true/);
});
