'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const countries=require('../public/countries.json');

test('ISO country selector enumerates worldwide locations without free-text spoofing',()=>{
 assert.ok(countries.length>=240);
 assert.ok(countries.some(c=>c.code==='NG'&&c.name==='Nigeria'));
 assert.ok(countries.some(c=>c.code==='US'&&c.name==='United States'));
 assert.equal(new Set(countries.map(c=>c.code)).size,countries.length);
 assert.match(app,/function countryDropdown\(/);
 assert.match(app,/<select class="input hn-country-select"/);
 assert.match(server,/const country=COUNTRY_BY_CODE\[countryCode\]/);
});
test('both registration and domain purchase have independent Google address fields',()=>{
 assert.match(app,/name="address_place_id"/);
 assert.match(app,/name="reg_address1_place_id"/);
 assert.match(app,/name="reg_country"|countryDropdown\('reg_country'/);
 assert.match(app,/data-hn-google-address/);
 assert.match(app,/mountGoogleAddressWidgets/);
 assert.match(server,/GOOGLE_MAPS_BROWSER_KEY&&process\.env\.GOOGLE_PLACES_SERVER_KEY/);
 assert.match(server,/places\.googleapis\.com\/v1\/places/);
 assert.match(server,/data\?\.id!==placeId\|\|country!==/);
});
test('server persists owner-visible address metadata but never offers passwords through user management',()=>{
 assert.match(server,/address_verified boolean NOT NULL DEFAULT false/);
 assert.match(server,/registrant_address_verified boolean NOT NULL DEFAULT false/);
 const start=server.indexOf("app.get('/api/admin/users/:id'");
 const end=server.indexOf("app.post('/api/admin/users/:id/action'",start);
 assert.ok(start>0&&end>start);
 const src=server.slice(start,end);
 assert.match(src,/country_code,address,address_place_id,address_verified/);
 assert.match(src,/registrant,registrant_place_id,registrant_address_verified/);
 assert.doesNotMatch(src,/password_hash|temporary_password/);
});
test('customer domain invoices have a 30-minute DB deadline and retain historic records',()=>{
 assert.match(server,/now\(\)\+interval '30 minutes'/);
 assert.match(server,/ADD COLUMN IF NOT EXISTS expires_at timestamptz/);
 assert.match(server,/status='expired'/);
 assert.match(server,/status='late_payment_review'.+payment_status='late_settlement_review'/);
 assert.match(server,/domainInvoiceExpired\(o\)/);
 assert.match(server,/WHERE id=\$1 AND status='awaiting_payment' AND \(expires_at IS NULL OR expires_at>now\(\)\)/);
});
test('customer cancel requires a signed provider lookup and keeps invoices for audit',()=>{
 const start=server.indexOf("app.post('/api/domain-orders/:id/cancel'");
 const end=server.indexOf("app.get('/api/domain-orders'",start);
 assert.ok(start>0&&end>start);
 const code=server.slice(start,end);
 assert.match(code,/WHERE id=\$1 AND user_id=\$2/);
 assert.match(code,/nowpay\.api\('\/payment\/'/);
 assert.match(code,/paymentEvidence\(remote,o\)/);
 assert.match(code,/status='cancelled'/);
 assert.doesNotMatch(code,/DELETE FROM domain_orders/);
});
test('invoice UI includes countdown, resume, and manual cancel actions',()=>{
 assert.match(app,/function domainCartInvoices/);
 assert.match(app,/const domainInvoiceExpired=/);
 assert.match(app,/data-invoice-deadline/);
 assert.match(app,/data-action="domain-cancel-invoice"/);
 assert.match(app,/data-action="domain-open-invoice"/);
 assert.match(app,/domainInvoiceExpired\(order\)/);
});
test('abandoned cart selections are pruned after 24 hours without erasing invoice ledgers',()=>{
 const start=app.indexOf('function freshCartSelections()');
 const end=app.indexOf('function cartCount()',start);
 assert.ok(start>0&&end>start);
 assert.match(app.slice(start,end),/86400000/);
 assert.match(app,/pendingDomainInvoices=\(\)=>state\.domainOrders\.filter/);
 assert.match(app,/isInvoicePast24Hours/);
 assert.doesNotMatch(server,/DELETE FROM domain_orders/);
});
test('UI domain time calculation is based on ISO timestamps, no browser-only payment extension',()=>{
 const start=app.indexOf('const isInvoicePast24Hours=');
 const end=app.indexOf('function domainCartInvoices()',start);
 const scope=app.slice(start,end);
 const now=Date.now();
 const result=vm.runInNewContext(scope+`\n[domainInvoiceTimeRemaining({expires_at:${JSON.stringify(new Date(now+90000).toISOString())}}), domainInvoiceExpired({status:'awaiting_payment',expires_at:${JSON.stringify(new Date(now-1000).toISOString())}}), isInvoicePast24Hours({created_at:${JSON.stringify(new Date(now-86401000).toISOString())}})]`,{});
 assert.ok(result[0]>=89&&result[0]<=91);assert.equal(result[1],true);assert.equal(result[2],true);
});
test('a fully settled domain payment arriving after invoice expiry never auto-registers', async()=>{
 const prefix='async function reconcileDomainOrder(reference){';
 const start=server.indexOf(prefix),end=server.indexOf('// Repair missed provider webhooks',start);
 assert.ok(start>0&&end>start);
 const fn=server.slice(start,end);
 const ref='HND-'+('a'.repeat(28));
 const o={id:'order1',reference:ref,domain:'demo-test.site',status:'awaiting_payment',expires_at:new Date(Date.now()-1000).toISOString(),payment_id:'111',
  pay_address:'bc1qexample',pay_currency:'btc',price_cents:312,pay_amount:'0.0001'};
 let registered=0,review=0;
 const {paymentEvidence}=require('../lib/domain-activation');
 const ctx={query:async(sql)=>{
  if(sql.startsWith('SELECT * FROM domain_orders'))return {rows:[o]};
  if(sql.includes("status='late_payment_review'"))review++;
  return {rows:[]};
 },nowpay:{api:async()=>({order_id:ref,payment_id:'111',pay_address:'bc1qexample',pay_currency:'btc',price_currency:'usd',price_amount:3.12,payment_status:'finished',actually_paid:'0.0002'})},
 paymentEvidence,domainInvoiceExpired:o=>new Date(o.expires_at).getTime()<=Date.now(),notifyAdminTelegram:()=>{},queueAutomaticDomainRegistration:()=>registered++,
 bad:m=>new Error(m)};
 const out=await vm.runInNewContext(fn+`\nreconcileDomainOrder(${JSON.stringify(ref)})`,ctx);
 assert.equal(out.status,'late_payment_review');assert.equal(registered,0);assert.equal(review,1);
});
