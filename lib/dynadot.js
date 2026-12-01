'use strict';
// Dynadot REST v2 is used for live account credit and domain registration.
// Retained API3 read-only helpers are not used for customer checkout. Never log URL/key.
const { validDomain } = require('./core');
const crypto = require('node:crypto');
const mode = () => process.env.DYNADOT_MODE === 'live' ? 'live' : 'sandbox';
const key = () => mode()==='live' ? process.env.DYNADOT_API_KEY : process.env.DYNADOT_SANDBOX_API_KEY;
const configured = () => Boolean(key());
const secret = () => mode()==='live' ? process.env.DYNADOT_SECRET_KEY : process.env.DYNADOT_SANDBOX_SECRET_KEY;
// Option A: fund Dynadot account credit in advance, then register each domain after verified NOWPayments settlement.
const enabledForCheckout = () => mode()==='live' && configured() && !!secret() && process.env.ENABLE_DOMAIN_ORDERS==='true';
const enabledToSell = () => enabledForCheckout() && process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true';
const host = () => mode()==='live' ? 'https://api.dynadot.com' : 'https://api-sandbox.dynadot.com';
// The legacy account-balance endpoint is subject to a separate IP allowlist.
// This is intentionally a read-only diagnostic: never include the API key,
// query URL or the provider's unfiltered response in any error or log.
function classifyLegacyError(node){
 const message=String(node?.Error||node?.ErrorMessage||node?.Status||'').toLowerCase().slice(0,300);
 if(/\bip\b|white.?list|allow.?list|not allowed from|unauthorized address/.test(message))return 'LEGACY_IP_NOT_AUTHORIZED';
 if(/invalid.*key|api.?key|authentication|unauthorized|access.?denied/.test(message))return 'API_KEY_REJECTED';
 if(/account.*lock|account.*restrict|permission|forbidden|cannot process/.test(message))return 'ACCOUNT_PERMISSION_DENIED';
 if(/rate.?limit|too many|quota/.test(message))return 'RATE_LIMITED';
 return 'LEGACY_API_REJECTED';
}
async function command(command, params={}) {
 if(!configured())throw new DynadotApiError(0,'API_KEY_NOT_CONFIGURED');
 if(!['search','tld_price','account_info','get_account_balance','create_contact','register','domain_info'].includes(command))throw new Error('Unsupported Dynadot API command');
 const q=new URLSearchParams({key:key(),command,...params});
 let res;
 try{res=await fetch(`${host()}/api3.json?${q.toString()}`,{signal:AbortSignal.timeout(16000),headers:{'Accept':'application/json'}});}
 catch(e){throw new DynadotApiError(0,e?.name==='TimeoutError'?'CONNECTION_TIMEOUT':'NETWORK_FAILURE');}
 if(!res.ok)throw new DynadotApiError(res.status,safeReason(res.status));
 let json;
 try{json=await res.json();}catch{throw new DynadotApiError(0,'INVALID_JSON');}
 const node=Object.values(json||{})[0];
 if(!node||typeof node!=='object')throw new DynadotApiError(0,'INVALID_RESPONSE');
 if(String(node.ResponseCode??node?.RegisterHeader?.SuccessCode??'-1')!=='0'||String(node.Status||'success').toLowerCase()==='error'){
   throw new DynadotApiError(0,classifyLegacyError(node));
 }
 return node;
}
function parseMoney(value){
  const str=String(value||'').trim();
  const m=str.match(/^\$?(\d+(?:\.\d{1,2})?)(?:\s+in\s+USD(?:\s+and\s+domain\s+is\s+not\s+premium)?)?$/i);
  if(!m)return null;
  const cents=Math.round(Number(m[1])*100);
  return Number.isSafeInteger(cents)&&cents>0&&cents<100000000?cents:null;
}
function parseSearch(node,domain){
 const item=(node.SearchResults||[]).find(r=>String(r.DomainName||'').toLowerCase()===domain);
 if(!item)return {domain,availability:'unknown',cost_cents:null,environment:mode()};
 return {domain,availability:String(item.Available||'').toLowerCase()==='yes'?'available':String(item.Available||'').toLowerCase()==='no'?'unavailable':'unknown',cost_cents:parseMoney(item.Price),premium:['yes','true','1'].includes(String(item.Premium||item.IsPremium||'').toLowerCase())|| /domain is premium/i.test(String(item.Price||'')),environment:mode()};
}
// REST v2 read-only API. Dynadot is retiring API3. A production key is used in
// the Authorization header, never placed in a query string or browser response.
// Dynadot's public read endpoints for domain search and prices require the API
// key, not a signed payment / registration request. Order creation stays off.
class DynadotApiError extends Error {
 constructor(code, reason='') {
   super('Dynadot '+(code||'API')+' '+reason);
   this.name='DynadotApiError';this.httpStatus=code;
   this.reason=reason;
 }
}
// The Dynadot REST 400 response usually contains a useful error.description.
// Classify it without ever retaining the raw response (which may contain contact PII).
function safeRegistrarResponseReason(status, payload){
 const detail=String(payload?.error?.description||payload?.error?.message||payload?.message||'').toLowerCase();
 if(status===400){
  if(/zip|postal/.test(detail))return 'POSTAL_CODE_REJECTED';
  if(/contact|registrant|first.*last|name.*invalid/.test(detail))return 'REGISTRANT_CONTACT_REJECTED';
  if(/not supported|account type|unsupported domain/.test(detail))return 'TLD_NOT_PERMITTED';
  if(/default.*contact/.test(detail))return 'DEFAULT_CONTACT_MISSING';
  if(/invalid request body|not.*json|parameter.*missing|parameter.*invalid/.test(detail))return 'REGISTRATION_REQUEST_INVALID';
 }
 if(status===402)return 'INSUFFICIENT_REGISTRAR_CREDIT';
 if(status===409&&/not available|already owned|already registered/.test(detail))return 'REGISTRY_DOMAIN_UNAVAILABLE';
 return safeReason(status);
}
function safeReason(code){
 if(code===401)return 'API_KEY_REJECTED';
 if(code===403)return 'ACCESS_RESTRICTED_CHECK_IP';
 if(code===429)return 'RATE_LIMITED';
 if(code===404)return 'ACCOUNT_OR_ENDPOINT_NOT_FOUND';
 if(code===400)return 'REQUEST_REJECTED';
 if(code===502||code===503||code===504)return 'SUPPLIER_TEMPORARILY_UNAVAILABLE';
 if(code>=500)return 'SUPPLIER_ERROR';
 return 'API_ERROR';
}
async function restGet(pathname, params={}){
 if(!configured())throw new DynadotApiError(0,'API_KEY_NOT_CONFIGURED');
 if(!pathname.startsWith('/restful/v2/'))throw new DynadotApiError(0,'INVALID_ENDPOINT');
 const url=new URL(host()+pathname);
 for(const [k,v] of Object.entries(params))url.searchParams.set(k,String(v));
 let r;
 try{r=await fetch(url,{signal:AbortSignal.timeout(16000),headers:{Accept:'application/json',Authorization:'Bearer '+key()}});}
 catch(e){throw new DynadotApiError(0,e?.name==='TimeoutError'?'CONNECTION_TIMEOUT':'NETWORK_FAILURE');}
 if(!r.ok)throw new DynadotApiError(r.status,safeReason(r.status));
 let payload;
 try{payload=await r.json();}catch{throw new DynadotApiError(0,'INVALID_JSON');}
 const code=Number(payload?.code??payload?.status?.code??payload?.status?.Code??200);
 if(!Number.isFinite(code)||code<200||code>=300)throw new DynadotApiError(code,safeReason(code));
 if(!payload||typeof payload.data!=='object'||payload.data===null)throw new DynadotApiError(0,'INVALID_RESPONSE');
 return payload.data;
}
function parseRestSearch(data,domain){
 const name=String(data.domain_name||'').toLowerCase();
 if(name&&name!==domain)return {domain,availability:'unknown',cost_cents:null,premium:false,environment:mode()};
 const a=String(data.available??'').toLowerCase();
 const availability=['yes','true','1'].includes(a)?'available':['no','false','0'].includes(a)?'unavailable':'unknown';
 const premium=['yes','true','1'].includes(String(data.premium??'').toLowerCase());
 const prices=Array.isArray(data.price_list)?data.price_list:[];
 const yearOne=prices.find(x=>String(x?.currency||'').toUpperCase()==='USD' && /1\s*year/i.test(String(x?.unit||'')));
 const cost=yearOne?parseMoney(yearOne.registration_price):null;
 const renewal=yearOne?parseMoney(yearOne.renewal_price):null;
 return {domain,availability,cost_cents:availability==='available'?cost:null,renewal_cents:renewal,premium,environment:mode()};
}
async function search(domains){
 const d=domains.filter(x=>validDomain(x)).slice(0,1);
 if(!d.length)return [];
 const domain=d[0];
 const data=await restGet('/restful/v2/domains/'+encodeURIComponent(domain)+'/search',{show_price:'true',currency:'usd'});
 return [parseRestSearch(data,domain)];
}

// Returns account-specific domain registration and renewal costs where Dynadot provides
// unambiguous USD values. Nothing here is a customer charge or a sandbox live quote.
function parseTldPrices(node){
 const rows=node?.TldPrice||node?.TldPriceContent?.TldContent||node?.TldPriceContent?.TldPrice||[];
 const currency=String(node?.Currency||node?.TldPriceResponseHeader?.Currency||'').toUpperCase();
 if(currency!=='USD')return {};
 const out={};
 for(const row of Array.isArray(rows)?rows:[rows]){
   const tld=String(row?.Tld||'').replace(/^\./,'').toLowerCase();
   if(!/^[a-z0-9.-]{2,50}$/.test(tld))continue;
   const reg=parseMoney(row?.Price?.Register);const ren=parseMoney(row?.Price?.Renew);
   if(reg!==null||ren!==null)out[tld]={register_cents:reg,renew_cents:ren,promo:String(row?.OnSale||'').toLowerCase()==='yes'};
 }
 return out;
}
// Cache the account's standard TLD price book (not availability) for 20 minutes.
// No other provider, fixed promotional price, or previous cache is used when
// Dynadot is unreachable. A failed request is reported as a temporary outage.
let priceCache={expiry:0,data:null};
function annualPrice(x){
 if(x==null)return null;
 if(Array.isArray(x)){
   if(!x.length)return null;
   const obj=x.find(v=>typeof v==='object'&&Number(v?.year??v?.duration??v?.years)===1);
   return annualPrice(obj||x[0]);
 }
 if(typeof x==='object')return parseMoney(x.price??x.amount??x.registration_price??x.renewal_price??x.value);
 return parseMoney(x);
}
function parseRestTldPrices(data){
 if(String(data?.currency||'').toUpperCase()!=='USD')return {};
 const rows=Array.isArray(data?.tld_price_list)?data.tld_price_list:[];
 const out={};
 for(const x of rows){
  const tld=String(x?.tld||'').toLowerCase().replace(/^\./,'');
  if(!/^[a-z0-9.-]{2,50}$/.test(tld))continue;
  const reg=annualPrice(x.all_years_register_price??x.registration_price);
  const renew=annualPrice(x.all_years_renew_price??x.renewal_price);
  if(reg!==null||renew!==null)out[tld]={register_cents:reg,renew_cents:renew,promo:String(x.on_sale||'').toLowerCase()==='yes'};
 }
 return out;
}
async function tldPrices(){
 if(priceCache.data&&priceCache.expiry>Date.now())return priceCache.data;
 const all={};const perPage=100;
 for(let page=1;page<=15;page++){
   const data=await restGet('/restful/v2/domains/get_tld_price',{currency:'usd',page,page_size:perPage,sort:'rank_asc'});
   Object.assign(all,parseRestTldPrices(data));
   const count=Array.isArray(data?.tld_price_list)?data.tld_price_list.length:0;
   const actualPageSize=Number(data?.page_size)||perPage;
   if(!count||count<actualPageSize)break;
 }
 priceCache={data:all,expiry:Date.now()+20*60*1000};
 return all;
}


function parseAccountBalance(response){
 const rows=Array.isArray(response?.BalanceList)?response.BalanceList:[];
 const usd=rows.find(item=>String(item?.Currency||'').toUpperCase()==='USD');
 if(!usd || !/^\d+(?:\.\d{1,2})?$/.test(String(usd.Amount??'')))throw new DynadotApiError(0,'USD_BALANCE_NOT_RETURNED');
 const cents=Math.round(Number(usd.Amount)*100);
 if(!Number.isSafeInteger(cents)||cents<0)throw new DynadotApiError(0,'INVALID_BALANCE_RESPONSE');
 return {currency:'USD',available_cents:cents};
}
// Dynadot REST v2 GET /accounts/info includes the current account balance.
// This avoids API3, which Dynadot is retiring and which rejected this account's
// legacy balance request. Balance, including zero, is parsed strictly: a missing
// or ambiguous currency is NOT interpreted as $0 for customer checkout safety.
function parseRestAccountBalance(data){
 const info=data?.account_info ?? data?.accountInfo ?? data;
 if(!info || typeof info!=='object')throw new DynadotApiError(0,'USD_BALANCE_NOT_RETURNED');
 const rows=info.balance_list ?? info.balanceList ?? null;
 if(Array.isArray(rows)){
   const usd=rows.find(row=>String(row?.currency??row?.Currency??'').toUpperCase()==='USD');
   if(usd)return parseAccountBalance({BalanceList:[{Currency:'USD',Amount:usd.amount??usd.Amount}]});
   // Another currency does not imply that the USD balance is zero.
   if(rows.length)throw new DynadotApiError(0,'USD_BALANCE_NOT_RETURNED');
 }
 // Account-level field is a fallback only when the account explicitly reports
 // USD as its currency, or contains no competing currency-denominated entries.
 const raw=info.account_balance ?? info.accountBalance ?? info.AccountBalance;
 const currency=String(info.currency??info.account_currency??info.accountCurrency??'USD').toUpperCase();
 if(currency!=='USD'||raw===undefined||raw===null)throw new DynadotApiError(0,'USD_BALANCE_NOT_RETURNED');
 const numeric=String(raw).trim().replace(/^\$/, '');
 return parseAccountBalance({BalanceList:[{Currency:'USD',Amount:numeric}]});
}
async function accountBalance(){
 // Sensitive account information needs HMAC-SHA256 X-Signature and a bearer key.
 // No legacy API fallback: automatic registration stays paused if this fails.
 if(!secret())throw new DynadotApiError(0,'SECRET_KEY_NOT_CONFIGURED');
 const data=await restRequest('/restful/v2/accounts/info',{sign:true});
 return parseRestAccountBalance(data);
}
async function registrationCheck(domain){
 const v=(await search([domain]))[0];
 if(!v||v.availability!=='available'||!v.cost_cents||v.premium)throw new Error('This domain cannot be priced and registered automatically.');
 return v;
}
function contactData(c){
 if(!c || typeof c!=='object')throw new Error('Registrant contact is required.');
 const required=['name','email','phonecc','phonenum','address1','city','zip','country'];
 const out={};for(const n of required){const v=String(c[n]||'').trim();if(!v||v.length>120)throw new Error('Registrant field '+n+' is missing or invalid.');out[n]=v;}
 if(!/^[a-z]{2}$/i.test(out.country)||!/^[\d+]{1,5}$/.test(out.phonecc)||!/^[\d(). \-]{5,25}$/.test(out.phonenum)||!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(out.email))throw new Error('Registrant contact details are invalid.');
 // Dynadot contact records require first and last name; validate before taking money.
 if(out.name.split(/\s+/).length<2)throw new Error('Registrant full name must include first and last name.');
 if(!/^[A-Za-z0-9 .'-]{2,120}$/.test(out.name))throw new Error('Registrant name must use basic Latin characters accepted by the registrar.');
 if(c.state)out.state=String(c.state).slice(0,100);
 if(c.organization)out.organization=String(c.organization).slice(0,100);
 return out;
}
// Signed Dynadot REST v2 order. Never silently fall back to deprecated API3 for writes.
function signRest({apiKey,apiSecret,pathAndQuery,requestId='',body=''}) {
 if(!apiKey||!apiSecret) throw new Error('Dynadot production key and secret are both required.');
 const input=[apiKey,pathAndQuery,requestId,body].join('\n');
 return crypto.createHmac('sha256',apiSecret).update(input,'utf8').digest('base64');
}
async function restRequest(pathname,{method='GET',body,sign=false}={}){
 if(!pathname.startsWith('/restful/v2/'))throw new Error('Invalid registrar path.');
 if(!configured())throw new DynadotApiError(0,'API_KEY_NOT_CONFIGURED');
 const data=body===undefined?'':JSON.stringify(body);
 const requestId=crypto.randomUUID();
 const headers={'Accept':'application/json','Authorization':'Bearer '+key(),'X-Request-ID':requestId};
 if(data)headers['Content-Type']='application/json';
 if(sign){if(!secret())throw new DynadotApiError(0,'SECRET_KEY_NOT_CONFIGURED');
   headers['X-Signature']=signRest({apiKey:key(),apiSecret:secret(),pathAndQuery:pathname,requestId,body:data});}
 let response;
 try{response=await fetch(host()+pathname,{method,headers,body:data||undefined,signal:AbortSignal.timeout(18000)});}
 catch(e){throw new DynadotApiError(0,e?.name==='TimeoutError'?'CONNECTION_TIMEOUT':'NETWORK_FAILURE');}
 if(!response.ok){
  const payload=typeof response.json==='function'?await response.json().catch(()=>null):null;
  throw new DynadotApiError(response.status,safeRegistrarResponseReason(response.status,payload));
 }
 const result=await response.json().catch(()=>null);
 if(!result||Number(result.code)<200||Number(result.code)>=300)
  throw new DynadotApiError(Number(result?.code)||0,result?safeRegistrarResponseReason(Number(result.code),result):'REGISTRAR_DID_NOT_CONFIRM_SUCCESS');
 return result.data||{};
}
function restContact(raw) {
 const c=contactData(raw);
 return {name:c.name,email:c.email,phone_cc:c.phonecc,phone_number:c.phonenum,
  address1:c.address1,city:c.city,state:c.state||'',zip:c.zip,country:c.country,
  ...(c.organization?{organization:c.organization}:{})};
}
async function register(domain,contact){
 if(!validDomain(domain))throw new Error('Invalid domain name.');
 const details=restContact(contact);
 const body={domain:{duration:1,registrant_contact:details,admin_contact:details,tech_contact:details,billing_contact:details},currency:'USD',register_premium:false};
 // Calls the verified current RESTful endpoint. A timeout is an UNCERTAIN outcome;
 // the caller must mark needs_review and must not retry this charge automatically.
 const data=await restRequest('/restful/v2/domains/'+encodeURIComponent(domain)+'/register',{method:'POST',body,sign:true});
 return {domain,orderId:data.order_id||data.orderId||null,expiration:data.expiration_date||data.expiration||null};
}
// Dynadot REST v2 domain details are GET /domains/{domain}, NOT /domains/{domain}/info.
// The success payload nests domain_name and expiration_date under domain_info.
// Check the registrar's account ownership before telling the buyer the domain is active.
async function getRegisteredDomain(domain){
 if(!validDomain(domain))throw new Error('Invalid domain name.');
 const info=await restRequest('/restful/v2/domains/'+encodeURIComponent(domain),{sign:true});
 const item=info.domain_info||info.domainInfo||info;
 const name=String(item.domain_name||'').toLowerCase();
 return {registered:name===domain,domain:name,expiration:item.expiration_date??null,
  status:String(item.status||''),nameservers:Array.isArray(item.name_server_list)?item.name_server_list:[]};
}
async function verifyRegistration(domain){
 return (await getRegisteredDomain(domain)).registered;
}
module.exports={mode,configured,enabledForCheckout,enabledToSell,accountBalance,parseAccountBalance,parseRestAccountBalance,signRest,restRequest,restContact,command,restGet,parseRestSearch,parseRestTldPrices,DynadotApiError,safeRegistrarResponseReason,parseMoney,parseSearch,parseTldPrices,tldPrices,search,registrationCheck,contactData,register,getRegisteredDomain,verifyRegistration};
