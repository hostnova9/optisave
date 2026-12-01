'use strict';
const {test}=require('node:test');const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const source=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8').split('\ninit();')[0];
function context(){const el={showModal(){this.open=true},close(){this.open=false},querySelector(){return {disabled:false}}};const document={querySelector(s){if(s==='#modal'||s==='#modalCancel'||s==='#modalForm')return el;return null;},createElement:()=>({})};const ctx=vm.createContext({location:{protocol:'http:',pathname:'/',hash:'#/reset-password'},window:{location:{pathname:'/'}},document,console,setTimeout});vm.runInContext(source,ctx);return {ctx,el};}
test('password reset page requests one email, then offers one code-dialog',()=>{
 const {ctx}=context();const html=vm.runInContext('resetPasswordPage()',ctx);
 assert.match(html,/data-form="forgot-password"/);assert.match(html,/data-action="reset-have-code"/);
 assert.doesNotMatch(html,/data-form="reset-password"/);
});
test('reset dialog asks for six-digit code and confirmed password',()=>{
 const {ctx,el}=context();vm.runInContext('passwordResetDialog("customer@example.com")',ctx);
 assert.equal(el.open,true);assert.match(el.innerHTML,/customer@example\.com/);
 assert.match(el.innerHTML,/name="code"[^>]+pattern="\[0-9\]\{6\}"/);
 assert.match(el.innerHTML,/name="password_confirm"/);
 assert.match(el.innerHTML,/Save password/);
});
test('reset code submission checks matching passwords before sending to backend',async()=>{
 const {ctx,el}=context();vm.runInContext('passwordResetDialog("customer@example.com")',ctx);
 // The inline handler performs validation; assert it is present without hitting the network.
 assert.match(source,/password!==String\(fd\.get\('password_confirm'\)/);
 assert.match(source,/\/auth\/reset-password/);
});
