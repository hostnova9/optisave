'use strict';
const crypto = require('node:crypto');
// Codes identify the coin AND chain. Never send a TRC20 transfer to an ERC20 address.
const COIN_OPTIONS = Object.freeze([
  {id:'btc',label:'Bitcoin (BTC)',network:'Bitcoin'},
  {id:'eth',label:'Ethereum (ETH)',network:'Ethereum'},
  {id:'ltc',label:'Litecoin (LTC)',network:'Litecoin'},
  {id:'usdttrc20',label:'USDT (TRC20)',network:'TRON (TRC20)'},
  {id:'usdterc20',label:'USDT (ERC20)',network:'Ethereum (ERC20)'},
  {id:'usdc',label:'USDC (Ethereum)',network:'Ethereum (ERC20)'}
]);
function findCoin(value){return COIN_OPTIONS.find(c=>c.id===String(value||'').toLowerCase())||null;}
function isReady(){return Boolean(process.env.NOWPAYMENTS_API_KEY && process.env.NOWPAYMENTS_IPN_SECRET);}
function sorted(value){
  if(Array.isArray(value))return value.map(sorted);
  if(value && typeof value==='object')return Object.fromEntries(Object.keys(value).sort().map(k=>[k,sorted(value[k])]));
  return value;
}
function checkSignature(body, signature){
  const secret=process.env.NOWPAYMENTS_IPN_SECRET;
  if(!secret || !/^[0-9a-f]{128}$/i.test(signature) || !body || typeof body!=='object')return false;
  const expected=crypto.createHmac('sha512',secret).update(JSON.stringify(sorted(body))).digest();
  const actual=Buffer.from(signature,'hex');
  return actual.length===expected.length && crypto.timingSafeEqual(expected,actual);
}
async function api(endpoint,{method='GET',body}={}){
  if(!process.env.NOWPAYMENTS_API_KEY)throw Object.assign(new Error('Crypto payment API is not configured.'),{status:503});
  if(!/^\/(payment(?:\/[0-9]+)?|balance|min-amount\?currency_from=[a-z0-9]+&currency_to=[a-z0-9]+&fiat_equivalent=usd&is_fixed_rate=true)$/.test(endpoint))throw new Error('Unsupported API endpoint.');
  const response=await fetch('https://api.nowpayments.io/v1'+endpoint,{
    method,headers:{'x-api-key':process.env.NOWPAYMENTS_API_KEY,'Content-Type':'application/json'},
    body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(16000)
  });
  const data=await response.json().catch(()=>({}));
  if(!response.ok){
    const reason=String(data.message||data.msg||data.error||'Crypto payment provider error').slice(0,180);
    // Expose a SAFE classification, not raw provider messages or credentials.
    const rejected=[400,401,403,404,422].includes(response.status);
    throw Object.assign(new Error('NOWPayments returned a payment-provider error.'),{
      status:502,providerStatus:response.status,providerRejected:rejected,
      providerMinimum:/minim|too small|less than|lower than|limit|smallest/i.test(reason),
      providerCode:rejected?'PROVIDER_REJECTED_'+response.status:'PROVIDER_UNAVAILABLE'
    });
  }
  return data;
}
function parseMerchantBalance(data){
 // GET /v1/balance only represents NOWPayments-managed balances, when supported
 // by the merchant account. Externally forwarded payouts are NOT counted here.
 if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Merchant balance response is unavailable.');
 const balances=[];
 for(const [symbol,row] of Object.entries(data)){
   if(!/^[a-z0-9_-]{2,32}$/i.test(symbol)||!row||typeof row!=='object'||Array.isArray(row))continue;
   const amount=Number(row.amount),pending=Number(row.pendingAmount??0);
   if(!Number.isFinite(amount)||!Number.isFinite(pending)||amount<0||pending<0)continue;
   balances.push({coin:symbol.toUpperCase(),amount,pending_amount:pending});
 }
 return balances;
}
async function merchantBalance(){return parseMerchantBalance(await api('/balance'));}

async function minimumAmount({payCurrency,payoutCurrency='btc',fixedRate=true}={}){
 const from=String(payCurrency||'').toLowerCase(),to=String(payoutCurrency||'').toLowerCase();
 if(!/^[a-z0-9]{2,20}$/.test(from)||!/^[a-z0-9]{2,20}$/.test(to))throw new Error('Invalid payment minimum currency pair.');
 const response=await api('/min-amount?currency_from='+from+'&currency_to='+to+'&fiat_equivalent=usd&is_fixed_rate='+String(!!fixedRate));
 // If NOWPayments does not return a convertible USD value, decline to guess.
 const fiat=Number(response?.fiat_equivalent);
 return {minAmount:Number.isFinite(Number(response?.min_amount))?Number(response.min_amount):null,
   fiatUsd:Number.isFinite(fiat)&&fiat>0?fiat:null,from,to};
}

module.exports={minimumAmount,COIN_OPTIONS,findCoin,isReady,sorted,checkSignature,api,merchantBalance,parseMerchantBalance};
