'use strict';
// Branded, security-conscious HostNova mail for cPanel and customer messages.
// A successful Resend API response means accepted for delivery, NOT inbox delivery.
const {escapeHtml}=require('./email-template');
const WEBSITE='https://hostnova.world';
function asText(v){return String(v??'').trim();}
function escape(v){return escapeHtml(asText(v));}
function url(v){
  try{const parsed=new URL(asText(v));return parsed.protocol==='https:'&&!parsed.username&&!parsed.password?parsed.toString():null;}catch{return null;}
}
function details({kind,payload={}}){
  const p=payload;
  if(kind==='cpanel_payment_confirmed'){
    const subject='HostNova: cPanel payment confirmed';
    const intro=`We have verified payment for your Bulletproof cPanel hosting order. Your service is now pending activation; we will notify you when its cPanel access is ready.`;
    return {subject,title:'Payment confirmed',intro,rows:[['Hosting plan',p.plan_name||p.plan_id||'Bulletproof cPanel'],['Website / request',p.desired_name],['Amount confirmed',`$${(Number(p.usd_cents||0)/100).toFixed(2)} USD`],['Invoice',p.invoice_reference],['Order status','Paid — pending cPanel delivery']],cta:{label:'View your hosting order',href:`${WEBSITE}/#/hosting`}};
  }
  if(kind==='cpanel_delivered'){
    return {subject:'HostNova: your cPanel access is ready',title:'Your cPanel is active',intro:'Your hosting account has been activated. Sign in to HostNova to securely reveal your one-time temporary password. For security, the password is never included in this email.',rows:[['Website / request',p.desired_name],['cPanel login',p.cpanel_url],['cPanel username',p.cpanel_username],['Invoice',p.invoice_reference],['Order status','Active']],cta:{label:'Open hosting & reveal password',href:`${WEBSITE}/#/hosting`}};
  }
  if(kind==='cpanel_access_updated'){
    return {subject:'HostNova: cPanel login details updated',title:'Your cPanel access was updated',intro:'Your HostNova administrator updated the login details for your existing cPanel service. Review the current login URL and username below. Your temporary password is not emailed. If a new password was issued, sign in to HostNova to reveal it securely.',rows:[['Website / request',p.desired_name],['cPanel login',p.cpanel_url],['cPanel username',p.cpanel_username],['Invoice',p.invoice_reference],['Order status','Active']],cta:{label:'Review your cPanel service',href:`${WEBSITE}/#/hosting`}};
  }
  if(kind==='domain_payment_confirmed'){
    return {subject:'HostNova: your domain payment has been confirmed',title:'Domain payment confirmed',
      intro:'We have received your domain payment. Registration is being processed and is not yet complete. We will notify you when your domain is active or if our team needs to resolve an issue.',
      rows:[['Domain',p.domain],['Invoice',p.reference],['Amount received',`$${(Number(p.price_cents||0)/100).toFixed(2)} USD`],['Registration','Pending confirmation']],
      cta:{label:'View your domain order',href:`${WEBSITE}/#/domains`}};
  }
  if(kind==='domain_registration_review'){
    return {subject:'HostNova: action underway on your domain order',title:'Your domain registration needs attention',
      intro:'Your payment was confirmed, but the domain registration did not complete. Your order is under review by HostNova support. Please do not send another payment or attempt to pay the same invoice again. We will contact you about registration or a refund if it cannot be fulfilled.',
      rows:[['Domain',p.domain],['Invoice',p.reference],['Payment','Received'],['Registration','Under review']],
      cta:{label:'Review your order and contact support',href:`${WEBSITE}/#/domains`}};
  }
  if(kind==='domain_registered'){
    return {subject:'HostNova: your domain is registered',title:'Your domain registration is complete',
      intro:'Dynadot confirmed that the domain was registered through HostNova. You can review your domain details in your HostNova account.',
      rows:[['Domain',p.domain],['Invoice',p.reference],['Registration','Active']],
      cta:{label:'View your domain',href:`${WEBSITE}/#/domains`}};
  }
  if(kind==='admin_message'){
    return {subject:`HostNova: ${asText(p.subject).slice(0,120)}`,title:asText(p.subject).slice(0,120),intro:asText(p.body).slice(0,4000),rows:[],cta:{label:'Open your HostNova messages',href:`${WEBSITE}/#/inbox`}};
  }
  throw new Error('Unknown HostNova email type');
}
function renderMail(kind,payload={}){
  const d=details({kind,payload});
  const name=asText(payload.name).split(/\s+/)[0]||'there';
  const rows=(d.rows||[]).filter(([,v])=>asText(v)).map(([a,b])=>`<tr><td style="padding:11px 12px;border-bottom:1px solid #dce6f3;color:#687d99">${escape(a)}</td><td style="padding:11px 12px;border-bottom:1px solid #dce6f3;color:#0c2444;font-weight:600;overflow-wrap:anywhere">${escape(b)}</td></tr>`).join('');
  const plainRows=(d.rows||[]).filter(([,v])=>asText(v)).map(([a,b])=>`${a}: ${b}`).join('\n');
  const html=`<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(d.subject)}</title></head><body style="background:#edf4fc;margin:0;padding:28px 8px;font-family:Arial,sans-serif;color:#142a49"><div style="max-width:600px;background:white;border-radius:16px;border:1px solid #dbe8f5;overflow:hidden;margin:auto"><header style="background:#06182f;padding:25px 30px;color:white;font-size:25px;font-weight:700">✦ Host<span style="color:#29cef6">Nova</span></header><div style="padding:30px"><p style="color:#58708e;margin-top:0">Hi ${escape(name)},</p><h1 style="font-size:27px;color:#092343;line-height:1.2">${escape(d.title)}</h1><p style="line-height:1.75;white-space:pre-wrap">${escape(d.intro)}</p>${rows?`<table style="border-collapse:collapse;width:100%;font-size:14px;margin:22px 0">${rows}</table>`:''}<p><a href="${escape(d.cta.href)}" style="display:inline-block;border-radius:9px;background:#1377db;color:white;text-decoration:none;padding:14px 20px;font-weight:700">${escape(d.cta.label)} →</a></p><p style="font-size:13px;color:#6c7c92;line-height:1.6">If you did not request this activity, contact HostNova support. Never share login codes, passwords or wallet recovery phrases.</p></div><footer style="background:#f6faff;color:#637790;padding:19px 30px;font-size:12px">HostNova · ${WEBSITE}</footer></div></body></html>`;
  const text=`Hi ${name},\n\n${d.title}\n\n${d.intro}\n\n${plainRows}\n\n${d.cta.label}: ${d.cta.href}\n\nHostNova · ${WEBSITE}`;
  return {subject:d.subject,html,text};
}
async function send({apiKey,from,recipient,kind,payload,idempotencyKey}){
  if(!apiKey||!from)throw new Error('RESEND_NOT_CONFIGURED');
  const body=renderMail(kind,payload);
  const response=await fetch('https://api.resend.com/emails',{method:'POST',headers:{'Authorization':`Bearer ${apiKey}`,'Content-Type':'application/json','Idempotency-Key':String(idempotencyKey).slice(0,256)},body:JSON.stringify({from,to:[recipient],...body}),signal:AbortSignal.timeout(13000)});
  if(!response.ok){const error=new Error(`Resend rejected HostNova email (HTTP ${response.status})`);error.status=response.status;throw error;}
  const data=await response.json();if(!data.id)throw new Error('Resend did not return an email ID');return data.id;
}
module.exports={details,renderMail,send,url};
