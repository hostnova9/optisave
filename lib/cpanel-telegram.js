'use strict';

// HostNova's direct cPanel orders are paid to merchant-owned wallets.
// Telegram is a best-effort admin alert channel, NEVER a payment verifier.
const STAGES = Object.freeze({
  created: '🧾 NEW CPANEL INVOICE — awaiting payment',
  reported: '🔎 CPANEL PAYMENT CLAIM — unverified',
  confirmed: '✅ CPANEL PAYMENT VERIFIED — delivery pending',
  delivered: '🟢 CPANEL DELIVERED — active',
  updated: '🛠 CPANEL ACCESS UPDATED — active',
  proof_rejected: '⚠️ CPANEL PAYMENT PROOF RETURNED',
  test: '🔔 HostNova cPanel Telegram test'
});

function isConfigured(env = process.env) {
  return !!(String(env.MANUAL_CPANEL_TELEGRAM_BOT_TOKEN || '').trim() &&
    String(env.MANUAL_CPANEL_TELEGRAM_CHAT_ID || '').trim());
}
function safeField(value, limit = 120) {
  return String(value == null ? '-' : value)
    .replace(/[\r\n\t\u0000-\u001f]+/g, ' ')
    .trim().slice(0, limit) || '-';
}
function buildMessage(stage, order = {}, appUrl = 'https://hostnova.world') {
  if (!(stage in STAGES)) throw new Error('Unknown cPanel alert type');
  const lines = ['HOSTNOVA · CPANEL ORDERS', STAGES[stage]];
  if (stage !== 'test') {
    lines.push(`Invoice: ${safeField(order.invoice_reference || order.id, 85)}`);
    if (order.plan_id) {
      const planName = ({bulletproof:'Bulletproof cPanel','bulletproof-ip':'Bulletproof cPanel + Extra IP'})[order.plan_id] || order.plan_id;
      lines.push(`Package: ${safeField(planName)}`);
    }
    if (Number.isSafeInteger(Number(order.usd_cents)) && Number(order.usd_cents) >= 0)
      lines.push(`Monthly amount: $${(Number(order.usd_cents) / 100).toFixed(2)}`);
    if (order.desired_name) lines.push(`Requested name: ${safeField(order.desired_name, 100)}`);
    if (order.network || order.pay_currency)
      lines.push(`Network: ${safeField(order.network || order.pay_currency, 45)}`);
    if (stage === 'reported') lines.push('Customer-submitted TX ID is NOT proof of settlement. Verify chain, amount, destination and confirmations yourself.');
    if (stage === 'created') lines.push('Invoice issued; NO confirmed payment.');
    if (stage === 'confirmed') lines.push('Payment was manually confirmed by an admin; create and deliver the cPanel account.');
  } else lines.push('Alerts are connected. This test has no effect on orders or payments.');
  const base = String(appUrl || '').replace(/\/$/, '');
  if (/^https:\/\/[^\s]+$/i.test(base)) lines.push(`Admin: ${base}/admin`);
  return lines.join('\n').slice(0, 2000);
}
async function sendText(text, options = {}) {
  const env = options.env || process.env;
  if (!isConfigured(env)) return {ok:false,code:'NOT_CONFIGURED'};
  const token = String(env.MANUAL_CPANEL_TELEGRAM_BOT_TOKEN).trim();
  const chatId = String(env.MANUAL_CPANEL_TELEGRAM_CHAT_ID).trim();
  const fetcher = options.fetchImpl || globalThis.fetch;
  try {
    const response = await fetcher(`https://api.telegram.org/bot${token}/sendMessage`, {
      method:'POST',
      headers:{'Content-Type':'application/json'},
      body:JSON.stringify({chat_id:chatId,text:String(text).slice(0,4000),disable_web_page_preview:true}),
      signal:AbortSignal.timeout(4500)
    });
    if (!response.ok) return {ok:false,code:'TELEGRAM_REJECTED'};
    // Telegram normally responds {ok:true}; enforce it when the body can be decoded.
    const body = await response.json().catch(() => null);
    return body && body.ok === true ? {ok:true} : {ok:false,code:'TELEGRAM_REJECTED'};
  } catch {
    return {ok:false,code:'TELEGRAM_NETWORK_ERROR'};
  }
}
async function sendEvent(stage, order, options = {}) {
  return sendText(buildMessage(stage, order, options.appUrl || process.env.APP_URL || 'https://hostnova.world'), options);
}
module.exports = {STAGES,isConfigured,safeField,buildMessage,sendText,sendEvent};
