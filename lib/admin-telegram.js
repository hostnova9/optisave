'use strict';
// HostNova administrative activity alerts. Best-effort only: the DB remains authoritative.
// Reuses the SAME private token/chat as the working cPanel order alert integration.
// No credentials, payment addresses, verification codes or customer message bodies leave HostNova.
const sender = require('./cpanel-telegram');
const LABELS = Object.freeze({
  support_new:'🆘 NEW CUSTOMER SUPPORT TICKET',
  support_reply:'💬 CUSTOMER REPLIED TO SUPPORT',
  domain_enquiry:'🌐 NEW DOMAIN ENQUIRY',
  domain_invoice:'🧾 DOMAIN INVOICE GENERATED — UNPAID',
  domain_payment_confirmed:'✅ DOMAIN PAYMENT VERIFIED — REGISTRATION MAY STILL BE PENDING',
  domain_payment_review:'⚠️ DOMAIN PAYMENT NEEDS REVIEW',
  domain_registered:'🟢 DOMAIN REGISTRATION CONFIRMED',
  domain_registration_review:'⚠️ DOMAIN REGISTRATION REQUIRES ADMIN REVIEW',
  customer_verified:'👤 CUSTOMER EMAIL VERIFIED',
  test:'🔔 HOSTNOVA ADMIN ALERT TEST'
});
const CATEGORIES = Object.freeze({
  support_new:'SUPPORT',support_reply:'SUPPORT',domain_enquiry:'DOMAINS',
  domain_invoice:'DOMAINS',domain_payment_confirmed:'DOMAINS',
  domain_payment_review:'DOMAINS',domain_registered:'DOMAINS',domain_registration_review:'DOMAINS',
  customer_verified:'ACCOUNTS',test:'TEST'
});
function enabled(env=process.env){return String(env.HOSTNOVA_ADMIN_TELEGRAM_ALERTS||'true').toLowerCase()!=='false';}
function isConfigured(env=process.env){return sender.isConfigured(env);}
function enabledFor(type,env=process.env){
  if(!(type in LABELS)||!enabled(env)||!isConfigured(env))return false;
  const scope=CATEGORIES[type];
  return scope==='TEST'||String(env['HOSTNOVA_TELEGRAM_'+scope]||'true').toLowerCase()!=='false';
}
function status(env=process.env){return {configured:isConfigured(env),enabled:enabled(env),
  support:enabledFor('support_new',env),domains:enabledFor('domain_enquiry',env),accounts:enabledFor('customer_verified',env),
  cpanel:isConfigured(env),interactive_support_enabled:env.TELEGRAM_SUPPORT_ENABLED==='true'};}
function field(value,max=105){return sender.safeField(value,max);}
function buildMessage(type,data={},appUrl='https://hostnova.world'){
  if(!(type in LABELS))throw new Error('Unknown admin Telegram alert type');
  const lines=['HOSTNOVA · ADMIN ALERTS',LABELS[type]];
  if(type==='test') lines.push('Notification settings are connected. No customer order, payment, or ticket was changed.');
  else{
    if(data.ref)lines.push('Reference: '+field(data.ref,84));
    if(data.domain)lines.push('Domain: '+field(data.domain,105));
    // Do not forward user-supplied support subjects: they may contain private details.
    if(data.customer)lines.push('Customer: '+field(data.customer,90));
    if(data.plan)lines.push('Package: '+field(data.plan,90));
    if(data.status)lines.push('Status: '+field(data.status,75));
    if(Number.isSafeInteger(data.usdCents)&&data.usdCents>=0)lines.push('USD amount: $'+(data.usdCents/100).toFixed(2));
    if(type==='domain_invoice')lines.push('UNPAID invoice. Never treat it as a verified transfer.');
    if(type==='domain_payment_confirmed')lines.push('The configured payment gateway confirmed the invoice. Domain is NOT registered until Dynadot verifies registration.');
    if(type==='domain_registration_review'||type==='domain_payment_review')lines.push('Check provider details in Admin Centre; do not blindly retry a charge.');
    if(type==='support_new'||type==='support_reply')lines.push('Read and reply from Admin → Support inbox.');
  }
  const url=String(appUrl||'').replace(/\/$/,'');
  if(/^https:\/\/[^\s]+$/i.test(url))lines.push('Admin: '+url+'/admin');
  return lines.join('\n').slice(0,1900);
}
async function sendEvent(type,data={},options={}){
  const env=options.env||process.env;
  if(!enabledFor(type,env))return {ok:false,code:'DISABLED_OR_UNCONFIGURED'};
  return sender.sendText(buildMessage(type,data,options.appUrl||env.APP_URL||'https://hostnova.world'),options);
}
module.exports={LABELS,enabled,isConfigured,enabledFor,status,field,buildMessage,sendEvent};
