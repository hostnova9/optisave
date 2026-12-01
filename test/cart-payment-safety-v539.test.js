'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const backend=fs.readFileSync(path.join(root,'server.js'),'utf8');
const pay=require('../lib/nowpayments');

test('cart never prints a false $0 price for domains without a quote',()=>{
 assert.match(app,/Live quote pending/);
 assert.match(app,/async function refreshCartDomainQuotes/);
 assert.match(app,/\/domains\/check\?domain=/);
 assert.match(app,/if\(requestedRoute==='cart-checkout'\)add\(refreshCartDomainQuotes\)/);
});
test('unpaid domain invoice stays server-persisted while payment cart removes paid/registered selections',()=>{
 assert.match(app,/async function loadDomainOrders\(\).*syncPaidOrInvoicedDomainsFromCart\(\)/);
 assert.match(app,/\['awaiting_payment','paid','registering','registered','needs_review'\]/);
 assert.match(app,/await loadDomainOrders\(\);\s*go\('domains'\)/);
 assert.match(app,/setInterval\(async\(\)=>\{[\s\S]*?await loadDomainOrders\(\)/);
});
test('cart presents three-dot menus for selections and unpaid invoices',()=>{
 assert.match(app,/Invoice options for \$\{esc\(o\.domain\)\}/);
 assert.match(app,/Options for \$\{esc\(d\)\}/);
 assert.match(app,/data-action="domain-cancel-invoice"/);
 assert.match(app,/data-action="cart-remove-domain"/);
 assert.match(app,/data-action="cpanel-cancel-invoice"/);
 assert.match(backend,/app\.post\('\/api\/manual-cpanel\/orders\/:id\/cancel'/);
 assert.match(backend,/tx_hash IS NULL AND paid_at IS NULL AND verified_at IS NULL/);
});
test('definitively rejected provider invoices do not lock a domain for life',()=>{
 assert.match(backend,/if\(e\.providerRejected\)/);
 assert.match(backend,/status='failed',payment_status='provider_rejected'/);
 assert.match(backend,/status='needs_review',payment_status='creation_uncertain'/);
 assert.match(backend,/reused:true/);
});
test('NOWPayments minimum amount API is queried before creating an invoice',()=>{
 assert.match(backend,/await nowpay\.minimumAmount\(/);
 assert.match(backend,/No invoice or payment was created/);
});
test('NOWPayments minimum comparison returns USD threshold without a fabricated price',async()=>{
 const prev=global.fetch,oldKey=process.env.NOWPAYMENTS_API_KEY;
 process.env.NOWPAYMENTS_API_KEY='test-only-placeholder';
 try{
  global.fetch=async url=>{
   assert.match(String(url),/\/v1\/min-amount\?currency_from=btc&currency_to=btc&fiat_equivalent=usd&is_fixed_rate=true$/);
   return {ok:true,json:async()=>({min_amount:'0.0001',fiat_equivalent:'11.50'})};
  };
  const result=await pay.minimumAmount({payCurrency:'btc',payoutCurrency:'btc',fixedRate:true});
  assert.equal(result.fiatUsd,11.50);
  assert.equal(result.minAmount,0.0001);
 } finally {global.fetch=prev;if(oldKey===undefined)delete process.env.NOWPAYMENTS_API_KEY;else process.env.NOWPAYMENTS_API_KEY=oldKey;}
});
test('NOWPayments sanitized provider 422 rejections carry only safe classifications',async()=>{
 const prev=global.fetch,oldKey=process.env.NOWPAYMENTS_API_KEY;
 process.env.NOWPAYMENTS_API_KEY='test-only-placeholder';
 try{
  global.fetch=async()=>({ok:false,status:422,json:async()=>({message:'Minimum payment amount not reached, secret provider detail'})});
  await assert.rejects(pay.api('/payment',{method:'POST',body:{price_amount:3,price_currency:'usd'}}),e=>{
   assert.equal(e.providerRejected,true);assert.equal(e.providerMinimum,true);
   assert.equal(e.providerCode,'PROVIDER_REJECTED_422');assert.doesNotMatch(e.message,/secret provider detail/);
   return true;
  });
 } finally {global.fetch=prev;if(oldKey===undefined)delete process.env.NOWPAYMENTS_API_KEY;else process.env.NOWPAYMENTS_API_KEY=oldKey;}
});
