'use strict';
const t=require('node:test'); const assert=require('node:assert/strict');
const inv=require('../lib/cpanel-invoice');
const x={payment_provider_id:'123',invoice_reference:'HNC-'+'a'.repeat(28),pay_currency:'usdttrc20',usd_cents:1900};
const valid={payment_id:123,order_id:x.invoice_reference,pay_currency:'usdttrc20',price_currency:'usd',price_amount:19,payment_status:'finished'};
t('remote provider invoice must match id, reference, coin and exact USD amount',()=>{
 assert.equal(inv.providerPaymentMatches(x,valid),true);
 for(const changes of [{order_id:'not-ours'},{pay_currency:'usdterc20'},{price_amount:9},{payment_id:321},{price_currency:'eur'}, {price_amount:'NaN'}]){
  assert.equal(inv.providerPaymentMatches(x,{...valid,...changes}),false);
 }
});
t('pending or partially paid is not confirmed',()=>{
 for(const status of ['waiting','confirming','partially_paid','expired','failed'])assert.equal(inv.isConfirmed(status),false);
 assert.equal(inv.isConfirmed('finished'),true);
});
t('access cannot be delivered before the payment is verified',()=>{
 for(const status of ['awaiting_payment','awaiting_quote','payment_review'])assert.equal(inv.invoiceCanBeDelivered(status),false);
 for(const status of ['pending','active'])assert.equal(inv.invoiceCanBeDelivered(status),true);
});
