'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const {periodRange,statementCSV,sumMoney,financePDF}=require('../lib/finance-report');
const server=fs.readFileSync(path.join(__dirname,'../server.js'),'utf8');
const app=fs.readFileSync(path.join(__dirname,'../public/app.js'),'utf8');
test('Finance: Africa/Lagos Monday week, month boundary, all',()=>{
 const now=new Date('2026-10-26T15:00:00Z');
 assert.equal(periodRange('week',now).start.toISOString(),'2026-10-25T23:00:00.000Z');
 assert.equal(periodRange('month',now).start.toISOString(),'2026-09-30T23:00:00.000Z');
 assert.equal(periodRange('all',now).start,null);
 assert.throws(()=>periodRange('year',now),/Choose week/);
});
test('Finance: recognized sales exclude topups and paid/unregistered domains',()=>{
 const rows=[{entry_type:'cpanel_payment',gross_cents:3000,supplier_cost_cents:0},{entry_type:'domain_registration',gross_cents:2500,supplier_cost_cents:1800},{entry_type:'domain_paid_pending',gross_cents:4000,supplier_cost_cents:3200},{entry_type:'customer_credit_topup',gross_cents:8000}];
 assert.deepEqual(sumMoney(rows),{cpanel_cents:3000,domain_cents:2500,cost_cents:1800,sales_cents:5500,pending_domain_cents:4000,credit_topups_cents:8000});
});
test('Finance: CSV statement has download rows and formula escaping',()=>{
 const csv=statementCSV([{recorded_at:'2026-10-26T12:00:00Z',entry_type:'cpanel_payment',reference:'HN123',description:'=HYPERLINK("bad")',customer_email:'customer@example.com',gross_cents:4500,supplier_cost_cents:0,status:'active'}],{period:'week'});
 assert.ok(csv.startsWith('\uFEFF'));
 assert.match(csv,/HostNova financial activity statement/);
 assert.match(csv,/customer@example.com/);
 assert.match(csv,/45\.00/);
 assert.match(csv,/'=HYPERLINK/);
});
test('Finance: generated PDF contains standard header and paginates',()=>{
 const rows=Array.from({length:68},(_,i)=>({recorded_at:'2026-10-26T12:00:00Z',entry_type:'cpanel_payment',reference:'INV'+i,gross_cents:3000,supplier_cost_cents:0,status:'active'}));
 const pdf=financePDF(rows,{period:'month'});
 assert.match(pdf.toString('utf8',0,9),/%PDF-1.4/);
 assert.match(pdf.toString(),/\/Count 3/);
 assert.match(pdf.toString(),/HostNova/);
});
test('Finance: API reports and exports are owner-authenticated, invoices excluded from earnings',()=>{
 assert.match(server,/app\.get\('\/api\/admin\/finance\/summary',auth,ownerOnly/);
 assert.match(server,/app\.get\('\/api\/admin\/finance\/statement',auth,ownerOnly/);
 assert.match(server,/m\.paid_at IS NOT NULL AND m\.status IN \('pending','active'\)/);
 assert.match(server,/l\.source_type='domain'/);
 assert.match(server,/payment_status='finished' AND d\.status IN \('paid','registering','needs_review'\)/);
});
test('cPanel: distinct action unpaid active all views; completed services have a Manage button',()=>{
 assert.match(app,/Needs activation/);
 assert.match(app,/Awaiting payment/);
 assert.match(app,/Activated/);
 assert.match(app,/admin-cpanel-filter/);
 assert.match(app,/admin-cpanel-manage/);
 assert.match(app,/hn-cpanel-completed/);
 assert.match(app,/state\.adminCpanelEditingId===o\.id/);
});
test('Finance: page has visible weekly and monthly summary and both download buttons',()=>{
 assert.match(app,/This week/);assert.match(app,/This month/);
 assert.match(app,/Download CSV/);assert.match(app,/Download PDF/);
 assert.match(app,/admin-finance-export/);
});
