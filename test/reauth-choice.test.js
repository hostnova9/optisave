'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..'),server=fs.readFileSync(path.join(root,'server.js'),'utf8'),client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('login confirmation has only OTP verification (no password shortcut)',()=>{
  const ctx=vm.createContext({location:{protocol:'http:',pathname:'/',hash:'#/login-verify'},window:{location:{pathname:'/'}},document:{querySelector:()=>null},console,setTimeout});
  vm.runInContext(client.split('\ninit();')[0],ctx);
  vm.runInContext("state.pendingLoginEmail='test@example.com'",ctx);
  const html=vm.runInContext('loginOtpPage()',ctx);
  assert.match(html,/data-form="login-otp"/);
  assert.match(html,/data-action="login-otp-resend"/);
  assert.doesNotMatch(html,/reauth-password|Unlock with password/);
  assert.doesNotMatch(html,/type="password"/);
});
test('same-device sign-out destroys session, next password login issues new OTP-pending session',()=>{
  assert.match(server,/app\.post\('\/api\/auth\/logout'/);
  assert.match(server,/DELETE FROM sessions WHERE token_hash=\$1/);
  assert.match(server,/existing\?\.hash \|\| await issueSession\(res,user\.id\)/);
  assert.match(server,/await sendLoginCode\(user,hash\)/);
});
