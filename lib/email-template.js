'use strict';
// Shared transactional-email design: keep presentation separate from OTP security.
const fs=require('node:fs');
const path=require('node:path');
const LOGO_ID='hostnova-email-logo';
const LOGO_PATH=path.join(__dirname,'../public/assets/hostnova-email-logo.png');
const COLOR={navy:'#071832',cyan:'#26d0ee',blue:'#188fff',slate:'#5c6e86'};
const escapeHtml=(v)=>String(v==null?'':v).replace(/[&<>"']/g,(c)=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
function renderEmail({name='there',code,purpose='email verification'}={}){
 if(!/^\d{6}$/.test(String(code)))throw new Error('Expected six-digit email code');
 const reset=purpose==='password reset';
 const renewal=purpose==='secure session renewal';
 const login=purpose==='login verification';
 const first=String(name||'there').trim().slice(0,100).split(/\s+/)[0]||'there';
 const title=reset?'Reset your password':login?'Confirm your login':renewal?'Verify your sign-in':'Verify your email';
 const subject=reset?'Your HostNova password reset code':login?'Your HostNova login verification code':renewal?'Your HostNova account unlock code':'Your HostNova verification code';
 const action=reset?'password reset':login?'login verification':renewal?'session renewal':'email verification';
 const intro=reset?'We received a request to reset the password for your HostNova account. Use this one-time security code to continue.':login?'Someone entered the password for your HostNova account. Enter this one-time code on the login page to finish signing in. Every new login needs its own email code.':renewal?'Your account was locked after 20 minutes of inactivity. Enter this code in HostNova to unlock it. You can also use your password instead; no additional email code is required after password unlock.':'Welcome to HostNova. You’re one step away from securing your account. Enter the code below on the verification page.';
 const small=reset?'If you did not request a password reset, you can ignore this email. Your password will remain unchanged.':login?'If you did not try to log in, do not share this code. Consider changing your password.':renewal?'If you did not request a session renewal, do not share this code and consider signing out of other devices.':'If you did not create or verify a HostNova account, you can safely ignore this email.';
 const plain=`Hi ${first},\n\n${intro}\n\nYour HostNova ${action} code: ${code}\n\nThe code expires in 10 minutes. Never share it with anyone. HostNova support will never ask you for this code.\n\n${small}\n\nHostNova — Your ideas, hosted.\nhttps://hostnova.world`;
 const safeName=escapeHtml(first),safeCode=escapeHtml(code);
 const html=`<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${escapeHtml(subject)}</title></head>
<body style="padding:0;margin:0;background:#edf3fa;font-family:Arial,Helvetica,sans-serif;color:#14243e;">
<!-- Hidden preheader shown in inbox previews. -->
<div style="display:none!important;opacity:0;color:transparent;height:0;width:0;overflow:hidden;mso-hide:all;">Your HostNova security code is ready. It expires in 10 minutes.</div>
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="background:#edf3fa;border-collapse:collapse;"><tr><td align="center" style="padding:38px 14px;">
<table role="presentation" cellpadding="0" cellspacing="0" border="0" width="100%" style="max-width:600px;border-collapse:separate;border-spacing:0;background:#ffffff;border-radius:18px;overflow:hidden;border:1px solid #d8e5f4;">
<tr><td style="background:${COLOR.navy};padding:34px 38px 27px;">
<img src="cid:${LOGO_ID}" width="250" height="56" alt="HostNova" style="display:block;width:250px;height:auto;max-width:100%;border:0;outline:none;text-decoration:none;color:white;font-size:26px;font-weight:bold;">
<div style="font-size:11px;letter-spacing:2px;font-weight:700;color:#86dff5;padding-top:20px;">ACCOUNT SECURITY</div>
</td></tr>
<tr><td style="padding:36px 40px 14px;">
<h1 style="font-size:32px;line-height:1.16;margin:0 0 16px;color:${COLOR.navy};font-family:Arial,Helvetica,sans-serif;">${title}</h1>
<p style="margin:0 0 14px;color:#344662;font-size:16px;line-height:1.65;">Hi ${safeName},</p>
<p style="margin:0;color:#344662;font-size:16px;line-height:1.7;">${intro}</p>
</td></tr>
<tr><td align="center" style="padding:14px 40px 10px;">
<table role="presentation" cellpadding="0" cellspacing="0" width="100%" style="border-spacing:0;border-collapse:separate;border:1px solid #bcecf8;background:#effbff;border-radius:14px;"><tr><td align="center" style="padding:22px 8px 23px;">
<div style="font-size:11px;font-weight:bold;letter-spacing:2px;color:#157b96;margin-bottom:14px;">YOUR SIX-DIGIT CODE</div>
<div style="font-size:38px;line-height:1.2;font-weight:800;letter-spacing:9px;padding-left:9px;color:#0c3d69;font-family:Arial,Helvetica,sans-serif;">${safeCode}</div>
</td></tr></table>
</td></tr>
<tr><td style="padding:14px 40px 27px;">
<p style="font-size:14px;line-height:1.6;color:#40536f;margin:0 0 14px;"><strong style="color:#0a3154;">⏱ Expires in 10 minutes.</strong> Return to HostNova and enter the code on the page you already opened.</p>
<table role="presentation" width="100%" style="border-collapse:collapse;border-spacing:0;background:#f7f9fc;border-left:3px solid #1fabe0;"><tr><td style="padding:13px 16px;color:#4c5d75;font-size:13px;line-height:1.6;">🔒 Never share this code with anyone. HostNova staff will never ask you to reveal it.</td></tr></table>
<p style="font-size:13px;line-height:1.65;color:#697c95;margin:20px 0 0;">${small}</p>
</td></tr>
<tr><td style="background:#f4f8fc;border-top:1px solid #e0e9f3;padding:23px 40px;text-align:center;">
<p style="margin:0 0 5px;color:#0b2748;font-size:13px;font-weight:700;letter-spacing:0.3px;">HOSTNOVA · YOUR IDEAS, HOSTED.</p>
<p style="margin:0;color:#647791;font-size:12px;line-height:1.6;">Domains · cPanel Hosting · Account Security<br>hostnova.world</p>
</td></tr></table>
<p style="max-width:600px;margin:17px 6px 0;color:#7c8fa9;font-size:12px;line-height:1.6;">This is an automated account-security email from HostNova.</p>
</td></tr></table>
</body></html>`;
 return {subject,html,text:plain};
}
function emailLogoAttachment(){return {filename:'hostnova-logo.png',content:fs.readFileSync(LOGO_PATH).toString('base64'),content_type:'image/png',content_id:LOGO_ID};}
module.exports={renderEmail,emailLogoAttachment,escapeHtml,LOGO_ID};
