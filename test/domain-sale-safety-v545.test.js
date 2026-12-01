'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const dynadot=require('../lib/dynadot');
const mail=require('../lib/transactional-email');
const root=path.join(__dirname,'..');
const server=fs.readFileSync(path.join(root,'server.js'),'utf8');
const ui=fs.readFileSync(path.join(root,'public/app.js'),'utf8');
test('registrar-specific failures safely classify 400 without leaking contact data',async()=>{
 const old={...process.env},fetchBefore=global.fetch;
 try{
  process.env.DYNADOT_MODE='sandbox';
  process.env.DYNADOT_SANDBOX_API_KEY='test-token';
  process.env.DYNADOT_SANDBOX_SECRET_KEY='test-secret';
  global.fetch=async()=>({ok:false,status:400,json:async()=>({code:400,error:{description:'Could not parse contact for secret@example.com'}})});
  await assert.rejects(dynadot.register('example.com',{
   name:'Test Buyer',email:'test@example.com',phonecc:'234',phonenum:'8012345678',address1:'123 Road',city:'Lagos',zip:'101001',country:'NG'
  }),e=>e.name==='DynadotApiError'&&e.reason==='REGISTRANT_CONTACT_REJECTED'&&!e.message.includes('secret@example.com'));
 }finally{process.env=old;global.fetch=fetchBefore;}
});
test('invalid registrar name rejected before any payment API request',()=>{
 const c={name:'Test',email:'test@example.com',phonecc:'234',phonenum:'8012345678',address1:'123 Road',city:'Lagos',zip:'101001',country:'NG'};
 assert.throws(()=>dynadot.restContact(c),/first and last/i);
 assert.ok(server.indexOf('dynadot.restContact(registrant)')<server.indexOf('oxapay.createInvoice('));
});
test('customer receives clear but non-guaranteed payment, review and registration notices',()=>{
 const base={name:'Test Buyer',domain:'example.com',reference:'HND-test',price_cents:313};
 const paid=mail.renderMail('domain_payment_confirmed',base);
 const issue=mail.renderMail('domain_registration_review',base);
 const active=mail.renderMail('domain_registered',base);
 assert.match(paid.text,/not yet complete/i);
 assert.match(issue.text,/payment was confirmed|payment was received|payment was confirmed/i);
 assert.match(issue.text,/do not send another payment/i);
 assert.match(issue.text,/refund/i);
 assert.match(active.text,/registration is complete/i);
});
test('paid registrar 400 pauses new checkout but does not cancel payment reconciliation',()=>{
 assert.match(server,/pauseDomainSalesOnRegistrarRejection/);
 assert.match(server,/domain_checkout_enabled','false'/);
 assert.match(server,/registration_attempted_at IS NULL/);
 assert.match(server,/sweepDomainPayments/);
 assert.match(server,/domain_customer_events/);
 assert.match(server,/queueDomainCustomerNotice\(id,'domain_registration_review'\)/);
 assert.match(server,/registrar_issue_resolved/);
});
test('public availability is not mislabeled; payable status is separately checked',()=>{
 assert.match(server,/purchase_available:purchaseAvailable/);
 assert.match(server,/credit\.available_cents<result\.cost_cents/);
 assert.match(ui,/purchase_available===false/);
 assert.match(ui,/Temporarily unavailable for purchase/);
 assert.match(ui,/Contact support/);
});
