'use strict';
const { test } = require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dynadot=require('../lib/dynadot');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const app=fs.readFileSync(path.join(root,'public/app.js'),'utf8');

test('domain checkout readiness is independent of registration charging permission',()=>{
 const before={...process.env};
 try{
  process.env.DYNADOT_MODE='live';process.env.DYNADOT_API_KEY='dummy-private';process.env.DYNADOT_SECRET_KEY='dummy-secret';
  process.env.ENABLE_DOMAIN_ORDERS='true';process.env.ENABLE_DOMAIN_LIVE_REGISTRATION='false';
  assert.equal(dynadot.enabledForCheckout(),true);
  assert.equal(dynadot.enabledToSell(),false);
  process.env.ENABLE_DOMAIN_LIVE_REGISTRATION='true';assert.equal(dynadot.enabledToSell(),true);
 }finally{process.env=before;}
});
test('checkout can only be turned on by admin, and customer methods are server-enforced',()=>{
 assert.match(server,/app\.patch\('\/api\/admin\/domain-checkout',auth,admin/);
 assert.match(server,/domainCheckoutOn=enable/);
 assert.match(server,/domainCheckoutReady\(\) && acceptedCoins\.length>0/);
 assert.match(server,/\(await currentDomainCoins\(\)\)\.includes\(coin\.id\)/);
 assert.match(app,/data-form="domain-payment-settings"/);
 assert.match(app,/domain_payment_methods/);
 assert.match(app,/Choose cryptocurrency to pay with/);
});
test('domain invoice receipts and history do not assume registration on successful payment',()=>{
 assert.match(server,/app\.get\('\/domain-receipts\/:id',auth/);
 assert.match(server,/app\.get\('\/admin\/domain-receipts\/:id',auth,admin/);
 assert.match(app,/My domain payments, invoices & history/);
 assert.match(server,/status='paid',payment_status='finished'/);
 assert.match(app,/registration pending|waiting for Dynadot registration/i);
});
test('paid domain registration requires prepaid credit, live flag, and one-shot registrar protection',()=>{
 assert.match(server,/if\(reconcileRunning\|\|!dbReady\|\|\(!nowpay\.isReady\(\)\&\&!oxapay\.isReady\(\)\)\)return/);
 assert.match(server,/app\.post\('\/api\/admin\/domain-orders\/:id\/register',auth,admin/);
 assert.match(server,/automaticallyRegisterPaidDomain/);
 assert.match(server,/dynadot\.accountBalance\(\)/);
 assert.match(server,/pg_try_advisory_lock/);
 assert.match(server,/registration_attempted_at IS NULL/);
});
