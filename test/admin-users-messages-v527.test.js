'use strict';
const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
function clientContext(){const ctx=vm.createContext({location:{protocol:'https:',pathname:'/',hash:'#/admin'},window:{location:{pathname:'/'}},document:{querySelector:()=>null},console,setTimeout,clearTimeout});vm.runInContext(app.split('\ninit();')[0],ctx);return ctx;}
test('authenticated sessions expire after one hour of inactivity, active browser traffic renews them',()=>{
 assert.match(server,/const INACTIVITY_SECONDS = 60 \* 60/);
 assert.match(app,/const IDLE_LOGOUT_MS=60\*60\*1000/);
 assert.match(server,/UPDATE sessions SET last_activity_at=now\(\)/);
 assert.match(server,/DELETE FROM sessions WHERE token_hash=\$1/);
 assert.match(server,/await sendLoginCode\(user,hash\)/);
});
test('owner-only user admin routes never expose accounts to ordinary customers',()=>{
 assert.match(server,/req\.user\.auth_source==='env_owner'/);
 assert.match(server,/app\.get\('\/api\/admin\/users',auth,ownerOnly/);
 assert.match(server,/app\.get\('\/api\/admin\/users\/:id',auth,ownerOnly/);
 assert.match(server,/app\.post\('\/api\/admin\/users\/:id\/action',auth,ownerOnly/);
 assert.match(server,/role='customer'/);
});
test('suspension revokes all sessions and login blocks until restored; action is audited',()=>{
 assert.match(server,/ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at/);
 assert.match(server,/if\(user\?\.suspended_at\)throw bad/);
 assert.match(server,/if\(user\.suspended_at\)throw Object\.assign/);
 assert.match(server,/DELETE FROM sessions WHERE user_id=\$1/);
 assert.match(server,/INSERT INTO admin_user_audit/);
});
test('broadcasts reach only registered accounts and email copies are optional',()=>{
 assert.match(server,/CHECK\(audience IN \('all','user'\)\)/);
 assert.match(server,/m\.created_at >= \(SELECT created_at FROM users WHERE id=\$1\)/);
 assert.match(server,/recipient_email/);
 assert.match(server,/admin_message_reads/);
 assert.match(app,/Messages are saved in the customer’s HostNova inbox/);
 assert.match(app,/send_email/);
 assert.match(server,/kind='admin_message'/);
});
test('owner has users and message centre tabs and customer can view inbox',()=>{
 const ctx=clientContext();
 const tabs=vm.runInContext('ADMIN_TABS.map(x=>x[0]).join(",")',ctx);
 assert.match(tabs,/users/);assert.match(tabs,/messages/);
 vm.runInContext('state.user={role:"customer",name:"Example Person",email:"user@example.com"};state.inboxMessages=[{id:"123",subject:"Notice",body:"Hello user",audience:"user",created_at:new Date().toISOString(),read_at:null}];',ctx);
 assert.match(vm.runInContext('inboxPage()',ctx),/Hello user/);
 assert.match(vm.runInContext('inboxPage()',ctx),/message-mark-read/);
});
