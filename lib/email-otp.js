'use strict';
const crypto=require('node:crypto');
const {renderEmail,emailLogoAttachment}=require('./email-template');
function configured(env){return env.EMAIL_OTP_ENABLED==='true' && Boolean(env.RESEND_API_KEY&&env.EMAIL_FROM&&env.EMAIL_OTP_SIGNING_KEY&&env.EMAIL_OTP_SIGNING_KEY.length>=32);}
function generate(){return String(crypto.randomInt(0,1000000)).padStart(6,'0');}
function digest(code,userId,secret){if(!/^\d{6}$/.test(String(code)))throw new Error('OTP invalid');return crypto.createHmac('sha256',secret).update(String(userId)+'|'+String(code)).digest('hex');}
function check(code,userId,stored,secret){if(!/^[a-f0-9]{64}$/i.test(String(stored)))return false;const calc=Buffer.from(digest(code,userId,secret),'hex');const prev=Buffer.from(stored,'hex');return calc.length===prev.length&&crypto.timingSafeEqual(calc,prev);}
async function send({email,code,name,apiKey,from,purpose='email verification'}){
 const template=renderEmail({name,code,purpose});
 const body={from,to:[email],subject:template.subject,html:template.html,text:template.text,attachments:[emailLogoAttachment()]};
 const result=await fetch('https://api.resend.com/emails',{method:'POST',headers:{Authorization:'Bearer '+apiKey,'Content-Type':'application/json'},body:JSON.stringify(body),signal:AbortSignal.timeout(12000)});
 if(!result.ok)throw new Error('Delivery failed');
 const data=await result.json();if(!data.id)throw new Error('Delivery not accepted');return data.id;
}
module.exports={configured,generate,digest,check,send};
