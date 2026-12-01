'use strict';
// The payment provider's status alone is not enough if the merchant has selected
// "treat underpaid transfers as finished". Reconcile every amount to the
// invoice saved when HostNova created the charge.
const normalize = value => String(value ?? '').trim().toLowerCase();
function paymentEvidence(remote,invoice){
 if(String(remote.payment_id)!==String(invoice.payment_id) ||
    String(remote.order_id)!==String(invoice.reference) ||
    normalize(remote.pay_currency)!==normalize(invoice.pay_currency) ||
    normalize(remote.price_currency)!=='usd' ||
    !Number.isFinite(Number(remote.price_amount)) ||
    Math.round(Number(remote.price_amount)*100)!==Number(invoice.price_cents) ||
    normalize(remote.pay_address)!==normalize(invoice.pay_address))
   return {safe:false,reason:'invoice_mismatch'};
 const status=normalize(remote.payment_status);
 if(status!=='finished')return {safe:false,reason:status||'unknown'};
 const due=Number(invoice.pay_amount),paid=Number(remote.actually_paid);
 // If we cannot prove enough funds were received, hold for human review.
 if(!Number.isFinite(due)||due<=0||remote.actually_paid===undefined||remote.actually_paid===null||
    !Number.isFinite(paid)||paid<=0)
   return {safe:false,reason:'missing_settlement_evidence'};
 if(paid+1e-8<due)return {safe:false,reason:'underpaid_review'};
 return {safe:true,reason:'finished'};
}
function isVerifiedRegistrantDomain(info,domain){
 return info && info.registered===true && String(info.domain).toLowerCase()===String(domain).toLowerCase();
}
module.exports={paymentEvidence,isVerifiedRegistrantDomain};
