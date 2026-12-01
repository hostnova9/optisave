'use strict';
const crypto=require('node:crypto');
const BASE='https://api.oxapay.com/v1';
const OPTIONS=Object.freeze([{id:'oxapay',label:'OxaPay — choose crypto on payment page',network:'OxaPay secure checkout'}]);
function isReady(){return Boolean(process.env.OXAPAY_MERCHANT_API_KEY);}
function validPaymentUrl(value){
 try{const u=new URL(value);return u.protocol==='https:'&&(u.hostname==='oxapay.com'||u.hostname.endsWith('.oxapay.com'))&&!!u.pathname;}catch{return false;}
}
function checkSignature(raw,signature){
 const key=process.env.OXAPAY_MERCHANT_API_KEY;
 if(!key||!Buffer.isBuffer(raw)||!/^[a-f0-9]{128}$/i.test(String(signature||'')))return false;
 const expected=crypto.createHmac('sha512',key).update(raw).digest();
 const received=Buffer.from(signature,'hex');
 return received.length===expected.length&&crypto.timingSafeEqual(expected,received);
}
async function api(endpoint,{method='GET',body}={}){
 if(!isReady())throw Object.assign(new Error('OxaPay is not configured.'),{status:503});
 if(!['/payment/invoice'].includes(endpoint)&&!/^\/payment\/[a-zA-Z0-9_-]{1,100}$/.test(endpoint))throw new Error('Unsupported OxaPay API endpoint.');
 let response;
 try{response=await fetch(BASE+endpoint,{method,headers:{merchant_api_key:process.env.OXAPAY_MERCHANT_API_KEY,'Content-Type':'application/json'},body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(16000)});}
 catch(error){throw Object.assign(new Error('OxaPay connection failed or timed out.'),{providerRejected:false,cause:error});}
 const data=await response.json().catch(()=>null);
 // OxaPay's successful JSON examples include error: {}. An empty error object
 // is not a failed invoice; reject only populated error details or bad status.
 const providerError=data?.error;
 const hasProviderError=Boolean(providerError) && (
   typeof providerError==='object' ? Object.keys(providerError).length>0 :
   typeof providerError==='string' ? providerError.trim().length>0 : true
 );
 if(!response.ok||!data||Number(data.status)!==200||hasProviderError){
  const status=Number(data?.status)||response.status;
  const rejected=[400,401,403,422].includes(status);
  throw Object.assign(new Error('OxaPay did not accept this invoice or request.'),{providerRejected:rejected,providerStatus:status,providerCode:rejected?'OXAPAY_REJECTED_'+status:'OXAPAY_UNAVAILABLE'});
 }
 return data.data;
}
async function createInvoice({amountUsd,orderId,description,email,callbackUrl,returnUrl}){
 const amount=Number(amountUsd);
 if(!Number.isFinite(amount)||amount<1||amount>5000||Math.abs(Math.round(amount*100)-amount*100)>0.000001)throw new Error('Invalid USD amount.');
 const data=await api('/payment/invoice',{method:'POST',body:{amount,currency:'USD',lifetime:30,under_paid_coverage:0,fee_paid_by_payer:0,mixed_payment:false,auto_withdrawal:false,order_id:orderId,description,email,callback_url:callbackUrl,return_url:returnUrl,sandbox:false}});
 if(!data?.track_id||!validPaymentUrl(data.payment_url))throw Object.assign(new Error('Incomplete OxaPay invoice response.'),{providerRejected:false});
 return {trackId:String(data.track_id),paymentUrl:String(data.payment_url),expiresAt:data.expired_at};
}
async function paymentInformation(trackId){return api('/payment/'+encodeURIComponent(trackId));}
function paymentEvidence(remote,invoice){
 if(!remote||String(remote.track_id)!==String(invoice.payment_id)||String(remote.order_id)!==String(invoice.reference)||
   String(remote.type||'').toLowerCase()!=='invoice'||String(remote.currency||'').toUpperCase()!=='USD'||
   !Number.isFinite(Number(remote.amount))||Math.round(Number(remote.amount)*100)!==Number(invoice.price_cents))
   return {safe:false,reason:'invoice_mismatch'};
 const status=String(remote.status||'').toLowerCase();
 if(status==='paid')return {safe:true,reason:'finished'};
 if(status==='paying'||status==='confirming')return {safe:false,reason:'confirming'};
 return {safe:false,reason:status||'unknown'};
}
module.exports={OPTIONS,isReady,api,createInvoice,paymentInformation,paymentEvidence,checkSignature,validPaymentUrl};
