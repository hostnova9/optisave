'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const formSource=app.slice(app.indexOf('function authPage(mode){'),app.indexOf('function loginOtpPage(){'));
assert.ok(formSource.startsWith('function authPage(mode){'));
function renderAuth(mode,adminPortalMode){
 return vm.runInNewContext(`${formSource}\nauthPage(${JSON.stringify(mode)})`,{adminPortalMode,state:{user:null},countryDropdown:(name)=>'<select name="'+name+'" required><option value="NG">Nigeria</option></select>'});
}
test('admin login Register tab opens public customer registration via full navigation',()=>{
 const html=renderAuth('login',true);
 assert.match(html,/<a href="\/#\/register"[^>]+>Register<\/a>/);
 assert.match(html,/<a href="\/#\/register">Create an account →<\/a>/);
 assert.match(html,/Customer registration opens the public HostNova website/);
 assert.doesNotMatch(html,/href="#\/register"/);
});
test('public login Register tab and Create Account link also use reliable public registration address',()=>{
 const html=renderAuth('login',false);
 assert.match(html,/<a href="\/#\/register"[^>]+>Register<\/a>/);
 assert.match(html,/<a href="\/#\/register">Create an account →<\/a>/);
 assert.doesNotMatch(html,/href="#\/register"/);
});
test('actual public registration still renders all three registration steps and fields',()=>{
 const html=renderAuth('register',false);
 assert.match(html,/data-form="register"/);
 for(const step of [1,2,3])assert.ok(html.includes(`data-register-step="${step}"`));
 for(const field of ['name','username','email','phone','country','address','password','password_confirm'])assert.match(html,new RegExp(`name="${field}"`));
});
test('legacy admin hash registration is routed to public registration, not silently reset to login',()=>{
 assert.match(app,/if\(adminPortalMode && current==='register' && !state\.user && !state\.loginOtpPending\)\{\s*window\.location\.replace\('\/#\/register'\);return true;/);
 assert.match(app,/if\(!state\.user\)\{if\(current!=='login'\)\{go\('login'\)/); // keep existing admin gate
});
test('all public sign-up entry points use public origin, not an ambiguous relative admin hash',()=>{
 assert.doesNotMatch(app,/href="#\/register"/);
 assert.match(app,/href="\/#\/register"/);
});
test('both public and admin pages include fresh versioned bundle',()=>{
 for(const name of ['index.html','admin.html']){
  const html=fs.readFileSync(path.join(root,'public',name),'utf8');
  const currentVersion=require('../package.json').version;
  assert.ok(html.includes('app.js?v='+currentVersion));
  assert.ok(html.includes('name="hostnova-build" content="'+currentVersion+'"'));
 }
});
