'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const css=fs.readFileSync(path.join(root,'public/styles.css'),'utf8');

test('cPanel overview queries database-wide lifetime totals rather than summing 150 visible orders',()=>{
 const start=server.indexOf("app.get('/api/admin/manual-cpanel/overview'");
 assert.ok(start>=0,'Missing admin-authenticated cPanel overview endpoint');
 const section=server.slice(start,server.indexOf('// Owner-only test:',start));
 assert.match(section,/auth,admin,asyncRoute/);
 assert.match(section,/SELECT COUNT\(\*\)::int AS total_orders/);
 assert.match(section,/SUM\(usd_cents\) FILTER/);
 assert.match(section,/paid_at IS NOT NULL AND invoice_state='paid' AND status IN \('pending','active'\)/);
 assert.match(section,/confirmed_payments/);
 assert.match(section,/confirmed_gross_cents/);
 assert.match(section,/lifetime:\{total_orders:/);
 assert.match(section,/LIMIT 150/); // Only the displayed order list is limited
});

test('visible cPanel admin card shows gross USD amount and verified payment count',()=>{
 assert.match(app,/All-time cPanel payments accepted/);
 assert.match(app,/fmt\(paidGross\)/);
 assert.match(app,/paidCount\.toLocaleString\(\)/);
 assert.match(app,/Unpaid invoices and customer-reported transfers awaiting verification are excluded/);
 assert.match(css,/\.hn-cpanel-lifetime/);
});
