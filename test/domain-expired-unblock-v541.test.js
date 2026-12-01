'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');
const root=path.resolve(__dirname,'..');
const source=fs.readFileSync(path.join(root,'server.js'),'utf8');
const frontend=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
const {paymentEvidence}=require('../lib/domain-activation');
const fn=source.slice(source.indexOf('async function releaseVerifiedUnpaidExpiredDomainInvoice(order){'),source.indexOf('// Admin may safely recheck another account'));
const old={id:'old-order',status:'awaiting_payment',reference:'HND-'+'a'.repeat(28),payment_id:'p123',
  pay_address:'LTC_SAVED_ADDRESS',pay_currency:'ltc',price_cents:300,pay_amount:'0.05',
  expires_at:new Date(Date.now()-60_000).toISOString()};
function testContext(status, options={}){
 const queries=[], calls=[];
 const remote={payment_id:old.payment_id,order_id:old.reference,pay_currency:old.pay_currency,
  price_currency:'usd',price_amount:3,pay_address:old.pay_address,payment_status:status,
  actually_paid:'0.05'};
 const ctx={order:{...old,...options.order},nowpay:{api:async(path)=>{calls.push(path);return {...remote,...options.remote};}},
  query:async(sql)=>{queries.push(sql);if(sql.includes('RETURNING id'))return {rows:[{id:old.id}]};return {rows:[]};},
  paymentEvidence, domainInvoiceExpired:x=>new Date(x.expires_at).getTime()<=Date.now(),
  reconcileDomainOrder:async()=>{calls.push('RECONCILE');return {status:'needs_review'};},
  bad:(message,status)=>Object.assign(new Error(message),{status}), encodeURIComponent};
 const context=vm.createContext(ctx);
 const release=()=>vm.runInContext(fn+'\nreleaseVerifiedUnpaidExpiredDomainInvoice(order)',context);
 return {release,queries,calls};
}
test('checkout auto-releases only an expired verified unpaid reservation',async()=>{
 const c=testContext('waiting');
 assert.equal(await c.release(),true);
 assert.equal(c.calls[0],'/payment/p123');
 assert.equal(c.queries.length,1);
 assert.match(c.queries[0],/status='expired'/);
 assert.match(c.queries[0],/expires_at<=now\(\)/);
 assert.doesNotMatch(c.queries[0],/DELETE FROM/);
});
test('a transfer in progress is never automatically released',async()=>{
 const c=testContext('confirming');
 assert.equal(await c.release(),false);
 assert.equal(c.queries.length,0);
});
test('fully or partially paid expired invoices require reconciliation, not release',async()=>{
 for(const status of ['finished','partially_paid']){
  const c=testContext(status);
  assert.equal(await c.release(),false);
  assert.ok(c.calls.includes('RECONCILE') || !c.queries.some(q=>q.includes("status='expired'")));
 }
});
test('an invoice with no confirmed remote ID is never released',async()=>{
 const c=testContext('waiting',{order:{payment_id:null}});
 assert.equal(await c.release(),false);
 assert.equal(c.calls.length,0);
 assert.equal(c.queries.length,0);
});
test('provider mismatches require review instead of release',async()=>{
 const c=testContext('waiting',{remote:{order_id:'WRONG'}});
 assert.equal(await c.release(),false);
 assert.match(c.queries[0],/status='needs_review'/);
 assert.doesNotMatch(c.queries[0],/status='expired'/);
});
test('provider interruption never releases the domain',async()=>{
 const context={order:{...old},nowpay:{api:async()=>{throw new Error('provider unavailable');}},
  query:async()=>{throw new Error('should not query');},paymentEvidence,
  domainInvoiceExpired:x=>new Date(x.expires_at).getTime()<=Date.now(),
  bad:(message,status)=>Object.assign(new Error(message),{status}),encodeURIComponent};
 await assert.rejects(vm.runInNewContext(fn+'\nreleaseVerifiedUnpaidExpiredDomainInvoice(order)',context),
  err=>err.status===503&&/cannot verify/i.test(err.message));
});
test('domain checkout has expired recheck and admin has dedicated verified release action',()=>{
 assert.match(source,/if\(previous\.rows\.length && previous\.rows\[0\]\.status==='awaiting_payment' && domainInvoiceExpired/);
 assert.match(source,/if\(released\)previous=await query/);
 assert.match(source,/app\.post\('\/api\/admin\/domain-orders\/:id\/release-expired'/);
 assert.match(frontend,/data-action="admin-release-expired-domain"/);
 assert.match(frontend,/Check expired payment & release if safe/);
});
