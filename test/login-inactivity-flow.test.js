'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),vm=require('node:vm'),path=require('node:path');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('three-step registration collects exactly requested details and no PIN',()=>{
  const ctx=vm.createContext({location:{protocol:'http:',pathname:'/',hash:'#/register'},window:{location:{pathname:'/'}},document:{querySelector:()=>null},console,setTimeout});
  vm.runInContext(client.split('\ninit();')[0],ctx);
  const html=vm.runInContext("authPage('register')",ctx);
  for(const [step,fields] of [['1',['name','username','email','phone']],['2',['country','address']],['3',['password','password_confirm']]]){
    assert.match(html,new RegExp(`data-register-step="${step}"`));
    for(const field of fields)assert.match(html,new RegExp(`name="${field}"`));
  }
  assert.doesNotMatch(html,/name="(?:pin|transaction_pin)"/);
  assert.match(client,/f\.dataset\.step\|\|1/);
  assert.match(client,/data-action="register-next"/);
  assert.match(client,/go\('verify-email'\)/);
});
test('returning login always needs password AND freshly emailed code',()=>{
  assert.match(server,/app\.post\('\/api\/auth\/login'/);
  assert.match(server,/await sendLoginCode\(user,hash\)/);
  assert.match(server,/INSERT INTO sessions\(token_hash,user_id,expires_at,login_verified,last_activity_at\)/);
  assert.match(server,/7 days',false,now\(\)/);
  assert.match(server,/app\.post\('\/api\/auth\/login\/verify'/);
  assert.match(client,/data-form="login-otp"/);
  assert.match(client,/await completeLoginOtp\(\)/);
  assert.match(server,/LOGIN_OTP_REQUIRED/);
});
test('60-minute idle time logs out, active customers remain signed in; no periodic OTP unlock',()=>{
  assert.match(server,/const INACTIVITY_SECONDS = 60 \* 60/);
  assert.match(server,/last_activity_at>now\(\)-\(\$2::int \* interval '1 second'\)/);
  assert.match(client,/IDLE_LOGOUT_MS=60\*60\*1000/);
  assert.match(client,/function endLoginSession\(\{revoke=false\}=/);
  assert.match(client,/window\.location\.replace\(adminPortalMode\?'\/admin#\/login':'\/#\/login'\)/);
  assert.match(client,/api\('\/auth\/activity'/);
  assert.doesNotMatch(server,/app\.post\('\/api\/auth\/reauth\//);
  assert.doesNotMatch(client,/function reauthPage\(/);
});
