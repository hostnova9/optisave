'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const client=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const start=client.indexOf("const ADMIN_TIME_ZONE='Africa/Lagos';");
const end=client.indexOf('const pill = status',start);
assert.ok(start>0 && end>start,'Timestamps must be a separate formatting utility');
const timeSource=client.slice(start,end);
function renderTime(code){
 return vm.runInNewContext(`${timeSource}\n${code}`,{Intl,Date,document:{querySelectorAll:()=>[]},esc:input=>String(input).replace(/</g,'&lt;').replace(/"/g,'&quot;')});
}
test('Admin formats UTC database timestamps into Lagos time, including midnight crossing',()=>{
 const formatted=renderTime("adminTimeText('2026-10-26T23:30:00.000Z')");
 assert.match(formatted,/27 Oct 2026/);
 assert.match(formatted,/12:30\s*am/i);
 assert.match(formatted,/WAT/);
 const before=renderTime("adminTimeText('2026-10-26T13:45:00.000Z')");
 assert.match(before,/02:45\s*pm/i);
 assert.equal(renderTime('adminTimeText(null)'), 'Not recorded');
});
test('Admin events contain ISO UTC machine-readable timestamps and distinct received labels',()=>{
 const html=renderTime("adminEventTime('2026-10-26T23:30:00.000Z','Order received')");
 assert.match(html,/Order received/);
 assert.match(html,/datetime="2026-10-26T23:30:00\.000Z"/);
 assert.match(html,/27 Oct 2026/);
 assert.match(html,/WAT/);
});
test('Support tickets show true creation timestamp separately from status-update timestamps',()=>{
 assert.match(client,/adminEventTime\(t\.created_at,'Received'\)/);
 assert.match(client,/adminEventTime\(t\.updated_at,'Last update'\)/);
 assert.match(client,/adminEventTime\(m\.created_at,'Sent'\)/);
 assert.match(server,/FROM tickets t JOIN users u/);
 assert.match(server,/SELECT m\.id,m\.body,m\.created_at/);
});
test('cPanel orders, verified payments and fulfilled domains display times from existing persistent records',()=>{
 for(const expected of [
  /adminEventTime\(o\.created_at,'Order received'\)/,
  /adminEventTime\(o\.verified_at,'Payment verified'\)/,
  /adminEventTime\(o\.delivered_at,'Activated'\)/,
  /adminEventTime\(o\.created_at,'Invoice created'\)/,
  /adminEventTime\(o\.registered_at,'Registered'\)/,
  /adminEventTime\(r\.created_at,'Received'\)/
 ])assert.match(client,expected);
});
test('Recent activity timeline is authenticated/admin-only and read-only',()=>{
 assert.match(server,/app\.get\('\/api\/admin\/activity',auth,admin,asyncRoute/);
 assert.match(server,/FROM tickets t JOIN users u/);
 assert.match(server,/FROM domain_orders d JOIN users u/);
 assert.match(server,/FROM manual_cpanel_orders m JOIN users u/);
 assert.match(server,/ORDER BY occurred_at DESC LIMIT 60/);
 assert.match(client,/Recent customer activity/);
 assert.match(client,/data-action="admin-refresh-activity"/);
 assert.match(client,/data-action="admin-activity-open"/);
 assert.match(client,/if\(state\.adminTab==='overview'\)add\(loadAdminActivity\)/);
});
