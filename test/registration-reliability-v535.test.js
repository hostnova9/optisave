'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');
const crypto=require('node:crypto');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

function registrationHandler({onQuery}={}) {
 const prefix="app.post('/api/auth/register',registerLimiter,asyncRoute(";
 const start=server.indexOf(prefix);assert.ok(start>=0);
 const tail=server.slice(start+prefix.length);
 const end=tail.indexOf("));\napp.post('/api/auth/login'");assert.ok(end>0);
 const body=tail.slice(0,end); // trailing `}` is part of function expression
 const queries=[],calls=[];
 const db={query:async(sql,vals=[])=>{
   queries.push(sql.trim().split(/\s+/).slice(0,4).join(' '));
   if(onQuery)await onQuery(sql,vals);
   return {rows:[]};
 },release:()=>calls.push('release')};
 const context={crypto,emailOkay:require('../lib/core').emailOkay,pool:{connect:async()=>db},dbReady:true,
  safeServiceError:(m)=>Object.assign(new Error(m),{status:503,clientSafe:true}),emailOtpReady:()=>true,hashPassword:async()=> 'SAFE_HASH',
  setSessionCookie:(res,token)=>calls.push(['cookie',token]),
  bad:(msg,status=400)=>Object.assign(new Error(msg),{status}),console,COUNTRY_BY_CODE:{NG:'Nigeria'},googlePlacesEnabled:()=>false};
 return {handle:vm.runInNewContext('('+body+')',context),queries,calls};
}
const input={name:'New Customer',username:'newcustomer',email:'new@example.com',phone:'+234 801 111 1111',country:'NG',address:'Victoria Island Lagos',password:'strong-password-2026'};
function resSpy(){return {statusCode:null,result:null,status(x){this.statusCode=x;return this;},set(){return this;},json(x){this.result=x;return this;}};}
test('customer registration creates user and first OTP-pending session in one transaction before cookie',async()=>{
 const {handle,queries,calls}=registrationHandler();const res=resSpy();
 await handle({body:input},res);
 assert.equal(res.statusCode,201);
 assert.equal(res.result.needs_email_confirmation,true);
 assert.equal(res.result.user.email,'new@example.com');
 assert.deepEqual(queries,['BEGIN','INSERT INTO users(id,name,username,email,phone,country,address,country_code,address_place_id,address_verified,password_hash) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)','INSERT INTO sessions(token_hash,user_id,expires_at,login_verified,last_activity_at) VALUES($1,$2,now()+interval','COMMIT']);
 assert.equal(calls.length,2);
 assert.equal(calls[0],'release');assert.equal(calls[1][0],'cookie');
});
test('registration rolls back account insertion if session write fails, preventing ghost duplicate accounts',async()=>{
 const {handle,queries,calls}=registrationHandler({onQuery:async sql=>{if(sql.includes('INSERT INTO sessions')){const e=new Error('DB connection');e.code='08006';throw e;}}});
 const res=resSpy();await assert.rejects(handle({body:input},res),err=>err.status===503 && /could not finish/i.test(err.message));
 assert.equal(queries.at(-1),'ROLLBACK');
 assert.equal(calls.filter(c=>Array.isArray(c)).length,0,'should not set a cookie for rolled-back registration');
});
test('duplicate email/username yields clear recoverable error, not anonymous HTTP 500',async()=>{
 const {handle,queries}=registrationHandler({onQuery:async sql=>{if(sql.includes('INSERT INTO users')){const e=new Error('duplicate');e.code='23505';throw e;}}});
 await assert.rejects(handle({body:input},resSpy()),err=>err.status===409 && /sign in/i.test(err.message));
 assert.equal(queries.at(-1),'ROLLBACK');
});
test('client validates previous hidden wizard steps and keeps a visible field-level error',()=>{
 assert.match(client,/function validateRegistrationForm\(form\)/);
 assert.match(client,/for\(const step of \[1,2,3\]\)/);
 assert.match(client,/function setRegistrationStep\(form,step\)/);
 assert.match(client,/function registrationFieldError\(form,message\)/);
 assert.match(client,/if\(f\.dataset\.form==='register' && !validateRegistrationForm\(f\)\)return/);
 assert.match(client,/if\(f\.dataset\.form==='register'\)registrationFieldError\(f,err\.message\)/);
 assert.match(client,/Account created successfully, but the verification email could not be sent/);
});
test('domain checkout saves immediately even if optional finance refresh fails',()=>{
 assert.match(client,/state\.adminSettings=\{\.\.\.state\.adminSettings,domain_checkout_enabled:out\.enabled,domain_payment_coins:out\.coins\}/);
 assert.match(client,/await Promise\.allSettled\(\[loadAdmin\(\),loadAdminFinance\(\),api\('\/public'\)/);
 assert.match(server,/domainCheckoutOn=enable;/);
});
