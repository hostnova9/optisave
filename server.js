'use strict';
require('dotenv').config();
const express = require('express');
const helmet = require('helmet');
const rateLimit = require('express-rate-limit');
const { Pool } = require('pg');
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const path = require('node:path');
const { validDomain, emailOkay, makeUsername, koboPrice, errorMessage } = require('./lib/core');
const nowpay = require('./lib/nowpayments');
const oxapay = require('./lib/oxapay');
const domainGateway=()=>String(process.env.DOMAIN_PAYMENT_PROVIDER||'oxapay').toLowerCase()==='oxapay'?'oxapay':'nowpayments';
const domainGatewayReady=()=>domainGateway()==='oxapay'?oxapay.isReady():nowpay.isReady();
const domainGatewayCoins=()=>domainGateway()==='oxapay'?oxapay.OPTIONS:nowpay.COIN_OPTIONS;
const whm = require('./lib/whm');
const domainCatalog = require('./lib/domain-catalog');
const dynadot = require('./lib/dynadot');
const {paymentEvidence,isVerifiedRegistrantDomain}=require('./lib/domain-activation');
const manual = require('./lib/manual-cpanel');
const {walletQrSvg}=require('./lib/cpanel-payment-qr');
const cpanelInvoice = require('./lib/cpanel-invoice');
const {normalizeCpanelLoginUrl} = require('./lib/cpanel-link');
const telegramSupport = require('./lib/telegram-support');
const cpanelTelegram = require('./lib/cpanel-telegram');
const adminTelegram = require('./lib/admin-telegram');
const otp = require('./lib/email-otp');
const transactionalEmail = require('./lib/transactional-email');
const pricePolicy = require('./lib/price-policy');
const financeReport = require('./lib/finance-report');
const ownerAuth = require('./lib/owner-auth');
const {cleanSubject,cleanMessage,validSubject,validMessage,validCategory} = require('./lib/support');
const messageBroadcast=require('./lib/message-broadcast');

const scrypt = promisify(crypto.scrypt);
const app = express();
app.disable('x-powered-by');
app.set('trust proxy', 1);
// Leave HTTP destination links as entered by the administrator. Existing CSP script/style
// restrictions and HTTP Strict Transport Security for HostNova remain enforced.
app.use(helmet({contentSecurityPolicy:{directives:{defaultSrc:["'self'"],scriptSrc:["'self'",'https://maps.googleapis.com','https://maps.gstatic.com'],styleSrc:["'self'","'unsafe-inline'",'https://fonts.googleapis.com'],imgSrc:["'self'",'data:','https://maps.gstatic.com','https://maps.googleapis.com'],connectSrc:["'self'",'https://places.googleapis.com','https://maps.googleapis.com','https://maps.gstatic.com'],fontSrc:["'self'"],objectSrc:["'none'"],upgradeInsecureRequests:null}}}));
app.use(express.json({ limit: '80kb', verify:(req,res,buf)=>{if(req.path==='/api/crypto/webhook'||req.path==='/api/oxapay/webhook')req.rawBody=Buffer.from(buf);} }));
const cookieName = process.env.NODE_ENV === 'production' ? '__Host-hn_session' : 'hn_session';
// Free-tier friendly operation. This does not disable signed payment webhooks, live
// domain registration or direct, customer-triggered verification requests.
const neonEcoMode = process.env.HOSTNOVA_NEON_ECO_MODE !== 'false';
const pool = process.env.DATABASE_URL ? new Pool({connectionString:process.env.DATABASE_URL, ssl:process.env.DATABASE_SSL==='true' ? {rejectUnauthorized:true}:false, max:neonEcoMode?4:10, idleTimeoutMillis:10000}) : null;
let dbReady = false;
let schemaError = null;
const BRAND = (process.env.BRAND_NAME || 'HostNova').slice(0,55);
const COUNTRIES=require('./public/countries.json');
const COUNTRY_CODES=new Set(COUNTRIES.map(c=>c.code));
const COUNTRY_BY_CODE=Object.fromEntries(COUNTRIES.map(c=>[c.code,c.name]));
const googlePlacesEnabled=()=>Boolean(process.env.GOOGLE_MAPS_BROWSER_KEY&&process.env.GOOGLE_PLACES_SERVER_KEY);
// Google autocomplete is a *suggestion* service, not an identity/residency verification.
// Validate the selected place ID on the server so a client can't spoof place metadata.
async function verifyGooglePlace(placeId,regionCode){
 if(!googlePlacesEnabled())return null;
 if(!/^[A-Za-z0-9_:-]{5,250}$/.test(String(placeId||'')))throw bad('Choose a Google address suggestion for your location.');
 if(!COUNTRY_CODES.has(String(regionCode||'').toUpperCase()))throw bad('Choose a country from the list.');
 let response;
 try{response=await fetch('https://places.googleapis.com/v1/places/'+encodeURIComponent(placeId),{
   headers:{'X-Goog-Api-Key':process.env.GOOGLE_PLACES_SERVER_KEY,'X-Goog-FieldMask':'id,formattedAddress,addressComponents'},signal:AbortSignal.timeout(7000)});}
 catch{throw safeServiceError('Google address verification is temporarily unavailable. Retry your address selection.');}
 if(!response.ok)throw bad('The selected address could not be confirmed with Google. Search and select again.',422);
 const data=await response.json().catch(()=>null);
 const country=(data?.addressComponents||[]).find(x=>(x.types||[]).includes('country'))?.shortText?.toUpperCase();
 if(data?.id!==placeId||country!==String(regionCode).toUpperCase()||!data.formattedAddress)
   throw bad('Choose an address suggestion within your selected country.',422);
 return {id:data.id,formattedAddress:String(data.formattedAddress).slice(0,250)};
}
const INVOICE_LIFETIME_MINUTES=30;

const APP_URL = (process.env.APP_URL || 'http://localhost:3000').replace(/\/$/,'');
const SESSION_DAYS = 7;
const INACTIVITY_SECONDS = 60 * 60; // One-hour rolling inactivity timeout; active use keeps session alive.
const LOGIN_OTP_PENDING_SECONDS = 30 * 60; // Give email codes time to arrive; 10-minute OTP validity stays unchanged.
let cpanelPaymentsOn = false; // Explicitly enabled by owner. Env master switch is also required.
let domainCheckoutOn = false; // Checkout + explicit production registration flag together authorize automatic charged registrations.
const DEFAULT_DOMAIN_COINS = Object.freeze(['btc','ltc','usdttrc20']);
const CPANEL_PLANS = Object.freeze(['bulletproof','bulletproof-ip']);
const marketing = require('./lib/marketing');

async function query(sql, params=[]) { if (!pool || !dbReady) throw Object.assign(new Error('Database not connected. Set DATABASE_URL and restart.'), {status:503}); return pool.query(sql, params); }

// Durable, asynchronous email delivery so customer checkout does not wait for Resend.
async function enqueueEmail(c,{eventKey,sourceId,recipient,kind,payload}){
  if(!recipient || !emailOkay(recipient))return false;
  await c.query(`INSERT INTO outbound_emails(id,event_key,source_id,recipient_email,kind,payload)
    VALUES($1,$2,$3,$4,$5,$6::jsonb) ON CONFLICT(event_key) DO NOTHING`,
    [crypto.randomUUID(),eventKey,sourceId||null,recipient,kind,JSON.stringify(payload||{})]);
  return true;
}
let outboundRunning=false;
let outboundFlushTimer=null;
let outboundWakeRequested=false;
// Enqueue operations request a near-immediate flush. When there's no work, this
// does not ping Postgres. A slower periodic safety sweep catches queued retries.
function requestEmailFlush(){
  if(!dbReady || !pool)return;
  if(outboundRunning){outboundWakeRequested=true;return;}
  if(outboundFlushTimer)return;
  outboundFlushTimer=setTimeout(()=>{
    outboundFlushTimer=null;
    void flushOutboundEmails().catch(e=>console.warn('HostNova mail queue unavailable',e.code||'EMAIL_QUEUE_ERROR'));
  },250);
  outboundFlushTimer.unref?.();
}
async function flushOutboundEmails(){
  if(outboundRunning || !dbReady || !pool || !process.env.RESEND_API_KEY || !process.env.EMAIL_FROM)return;
  outboundRunning=true;
  let processed=0;
  try{
    for(let i=0;i<3;i++){
      const got=await query(`WITH next AS (
        SELECT id FROM outbound_emails
        WHERE ((status='pending' AND available_at<=now())
          OR (status='sending' AND claimed_at<now()-interval '3 minutes'))
        ORDER BY created_at LIMIT 1 FOR UPDATE SKIP LOCKED
      ) UPDATE outbound_emails e SET status='sending', claimed_at=now(), attempts=attempts+1, updated_at=now()
      FROM next WHERE e.id=next.id RETURNING e.*`);
      if(!got.rows.length)break;
      processed++;
      const e=got.rows[0];
      try{
        const providerId=await transactionalEmail.send({apiKey:process.env.RESEND_API_KEY,from:process.env.EMAIL_FROM,
          recipient:e.recipient_email,kind:e.kind,payload:e.payload,idempotencyKey:e.event_key});
        await query(`UPDATE outbound_emails SET status='accepted',provider_email_id=$2,accepted_at=now(),
          last_error=NULL,updated_at=now() WHERE id=$1`,[e.id,providerId]);
      }catch(err){
        const retryable=![400,401,403,404,422].includes(err.status)&&e.attempts<6;
        // Do not log sensitive recipients, bodies or credentials.
        const code=err.status?`Provider HTTP ${err.status}`:String(err.message||'Provider connection failed').slice(0,140);
        await query(`UPDATE outbound_emails SET status=$2,available_at=now()+($3::integer * interval '1 minute'),
          last_error=$4,updated_at=now() WHERE id=$1`,[e.id,retryable?'pending':'failed',Math.min(60,2**e.attempts),code]);
        if(err.status===429)break;
      }
      if(i<2)await new Promise(done=>setTimeout(done,600));
    }
  }finally{
    outboundRunning=false;
    const again=outboundWakeRequested || processed===3;
    outboundWakeRequested=false;
    // A full batch means more mail may be waiting. Complete active batches promptly;
    // do NOT poll every few seconds while the queue is empty.
    if(again)requestEmailFlush();
  }
}
// Fire-and-forget Telegram admin notifications. Never fail a paid order, registration,
// support request or account verification because Telegram is offline.
function notifyAdminTelegram(event,details={}){
  if(!adminTelegram.enabledFor(event))return;
  void adminTelegram.sendEvent(event,details,{appUrl:APP_URL}).then(result=>{
    if(!result.ok)console.warn('Admin Telegram alert was not delivered:',result.code);
  }).catch(()=>console.warn('Admin Telegram alert temporarily unavailable.'));
}
// Keep customer in-app notification and email queue atomic with the cPanel order transition.
async function queueCpanelEventNotification(c,orderId,event,adminId){
  const row=await c.query(`SELECT m.id,m.user_id,m.desired_name,m.usd_cents,m.invoice_reference,
     m.plan_id,m.cpanel_url,m.cpanel_username,u.name,u.email,p.name AS plan_name
     FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id
     LEFT JOIN plans p ON p.id=m.plan_id WHERE m.id=$1`,[orderId]);
  if(!row.rows.length)throw bad('cPanel order not found.',404);
  const o=row.rows[0];
  const title=event==='cpanel_payment_confirmed'?'Your cPanel payment is confirmed':event==='cpanel_access_updated'?'Your cPanel access details were updated':'Your cPanel hosting is active';
  const message=event==='cpanel_payment_confirmed'
    ? `HostNova verified payment for invoice ${o.invoice_reference||orderId}. Your hosting setup is pending.`
    : event==='cpanel_access_updated'
      ? `The cPanel login details for ${o.desired_name} were updated. Open My Hosting to see your current login URL and username. If your temporary password was changed, you can securely reveal the new password there.`
      : `Your cPanel ${o.desired_name} is active. Open My Hosting to view your cPanel login URL, username and one-time password.`;
  await c.query(`INSERT INTO admin_messages(id,sender_id,recipient_id,audience,subject,body)
    VALUES($1,$2,$3,'user',$4,$5)`,[crypto.randomUUID(),adminId,o.user_id,title,message]);
  await enqueueEmail(c,{eventKey:event==='cpanel_access_updated'?`${event}/${orderId}/${crypto.randomUUID()}`:`${event}/${orderId}`,sourceId:orderId,recipient:o.email,kind:event,payload:o});
}

// Durable, per-order customer notification: send once, even if several callbacks
// or the background payment sweep observe the same transition.
async function notifyDomainCustomer(orderId,kind){
 const titles={domain_payment_confirmed:'Payment received for your domain',
  domain_registration_review:'Your domain registration requires our attention',
  domain_registered:'Your domain registration is complete'};
 if(!titles[kind])return;
 const c=await pool.connect();
 try{
  await c.query('BEGIN');
  const claimed=await c.query(`INSERT INTO domain_customer_events(event_key,domain_order_id)
    VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_key`,[kind+'/'+orderId,orderId]);
  if(!claimed.rows.length){await c.query('COMMIT');return;}
  const r=await c.query(`SELECT d.domain,d.reference,d.price_cents,d.user_id,u.name,u.email,
    (SELECT id FROM users WHERE role='admin' ORDER BY created_at LIMIT 1) admin_id
    FROM domain_orders d JOIN users u ON u.id=d.user_id WHERE d.id=$1`,[orderId]);
  if(!r.rows.length)throw new Error('Domain notification source is missing');
  const o=r.rows[0];
  const messages={domain_payment_confirmed:`We received your payment for ${o.domain} (invoice ${o.reference}). Registration is not complete until Dynadot confirms it. We will update you.`,
    domain_registration_review:`We received your payment for ${o.domain} (invoice ${o.reference}), but registration did not complete. Our team is reviewing the order. Please do not pay again. We will help complete registration or arrange a refund if it cannot be fulfilled.`,
    domain_registered:`Dynadot confirmed registration of ${o.domain} (invoice ${o.reference}). Your domain is now active in HostNova.`};
  if(o.admin_id)await c.query(`INSERT INTO admin_messages(id,sender_id,recipient_id,audience,subject,body)
    VALUES($1,$2,$3,'user',$4,$5)`,[crypto.randomUUID(),o.admin_id,o.user_id,titles[kind],messages[kind]]);
  await enqueueEmail(c,{eventKey:kind+'/'+orderId,sourceId:orderId,recipient:o.email,kind,
    payload:{domain:o.domain,reference:o.reference,price_cents:o.price_cents,name:o.name}});
  await c.query('COMMIT');
  requestEmailFlush();
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}
 finally{c.release();}
}
function queueDomainCustomerNotice(orderId,kind){
 void notifyDomainCustomer(orderId,kind).catch(e=>console.warn('Domain customer notification queued for review:',kind,e?.code||'NOTIFICATION_ERROR'));
}
// Prevent new customer charges after the registrar rejects a paid registration.
// Existing paid orders and payment reconciliation remain active.
async function pauseDomainSalesOnRegistrarRejection(reason){
 const safe=String(reason||'REQUEST_REJECTED').replace(/[^A-Z0-9_]/g,'').slice(0,80);
 await query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at)
  VALUES('domain_checkout_enabled','false',now()),('domain_registrar_pause_reason',$1,now())
  ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[safe]);
 domainCheckoutOn=false;
 notifyAdminTelegram('domain_registration_review',{status:'New domain invoices paused after registrar rejection: '+safe});
}
// Do not hide production failures: give the owner a short reference which can be
// matched with Render logs, without disclosing SQL, credentials or customer data.
// PostgreSQL error codes identify the class of failure without exposing its values.
function outError(res,err,status) {
  const httpStatus=status||err.status||500;
  const ref='HN-'+crypto.randomBytes(4).toString('hex').toUpperCase();
  const isAdminMessage=Boolean(res.req?.path?.startsWith('/api/admin/messages'));
  if(httpStatus>=500){
    console.error('HostNova request failure',{
      ref,method:res.req?.method||'unknown',path:isAdminMessage?'/api/admin/messages':String(res.req?.path||'').slice(0,120),
      status:httpStatus,code:/^[0-9A-Z]{5}$/.test(String(err.code||''))?err.code:'APPLICATION_ERROR',
      type:err.name||'Error'
    });
  } else if(process.env.NODE_ENV!=='production')console.error(err);
  let description=httpStatus>=500&&!err.clientSafe
    ?'Request could not be completed. Please try again later.' :errorMessage(err);
  if(isAdminMessage&&httpStatus>=500&&!err.clientSafe){
    description=(err.code==='42P01'||err.code==='42703'||err.code==='42501')
      ?'Message Centre storage needs attention. Check Render logs and database setup.'
      :'Message Centre could not finish this request. Check Render logs for the error reference.';
  }
  if(httpStatus>=500)description+=' Reference: '+ref;
  res.status(httpStatus).json({...(err.code==='SESSION_EXPIRED'?{code:'SESSION_EXPIRED'}:{}),
    ...(httpStatus>=500?{error_ref:ref}:{}),error:description});
}
function bad(message,status=400){return Object.assign(new Error(message),{status});}
function safeServiceError(message){return Object.assign(bad(message,503),{clientSafe:true});}
const asyncRoute = fn => (req,res,next) => Promise.resolve(fn(req,res,next)).catch(next);
app.use('/api', rateLimit({windowMs:15*60*1000,limit:600,standardHeaders:'draft-7',legacyHeaders:false}));
const authLimiter = rateLimit({windowMs:15*60*1000,limit:18,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many sign-in attempts. Try again in 15 minutes.'}});
// Registration must not share the login limiter: several sign-in/OTP attempts
// from the same household or mobile carrier must not lock new customers out.
const registerLimiter = rateLimit({windowMs:15*60*1000,limit:12,standardHeaders:'draft-7',legacyHeaders:false,
  message:{error:'Too many registration attempts from this connection. Try again in 15 minutes.'}});
app.use('/api', (req,res,next)=>{
  if (!['POST','PUT','PATCH','DELETE'].includes(req.method) || req.path==='/crypto/webhook') return next();
  const origin = req.get('origin');
  if (origin) {
    const allowed = new Set([APP_URL, `${req.protocol}://${req.get('host')}`]);
    if (!allowed.has(origin)) return res.status(403).json({error:'Cross-site request blocked.'});
  }
  next();
});

async function initDb() {
  if (!pool) {schemaError = 'DATABASE_URL is not set'; console.log('Preview mode: no database configured. Storefront works, login/checkout unavailable.');return;}
  const c = await pool.connect();
  try {
    await c.query(`CREATE TABLE IF NOT EXISTS users (
      id uuid PRIMARY KEY, name text NOT NULL, email text NOT NULL UNIQUE,
      password_hash text NOT NULL, role text NOT NULL DEFAULT 'customer', created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE users ADD COLUMN IF NOT EXISTS email_verified_at timestamptz;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_source text NOT NULL DEFAULT 'database';
    ALTER TABLE users ADD COLUMN IF NOT EXISTS owner_auth_fingerprint text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS username text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS phone text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS country text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS address text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS country_code char(2);
    ALTER TABLE users ADD COLUMN IF NOT EXISTS address_place_id text;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS address_verified boolean NOT NULL DEFAULT false;
    CREATE UNIQUE INDEX IF NOT EXISTS users_username_unique_ci ON users(lower(username)) WHERE username IS NOT NULL;
    CREATE TABLE IF NOT EXISTS email_otp_codes (
      user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      digest text NOT NULL, expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS password_reset_codes (
      user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      digest text NOT NULL, expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS sessions (
      token_hash text PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      expires_at timestamptz NOT NULL, created_at timestamptz NOT NULL DEFAULT now()
    );
    -- The OLD 20-minute verification is retired. Every fresh password login
    -- starts as OTP-pending. Pre-upgrade cookies cannot bypass OTP.
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS login_verified boolean NOT NULL DEFAULT false;
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS last_activity_at timestamptz NOT NULL DEFAULT now();
    ALTER TABLE sessions ADD COLUMN IF NOT EXISTS verified_until timestamptz;
    CREATE TABLE IF NOT EXISTS session_reauth_codes (
      token_hash text PRIMARY KEY REFERENCES sessions(token_hash) ON DELETE CASCADE,
      digest text NOT NULL, expires_at timestamptz NOT NULL,
      attempts integer NOT NULL DEFAULT 0, sent_at timestamptz NOT NULL DEFAULT now()
    );
    -- Preserve existing in-flight OTPs when moving to account-scoped deduplication.
    ALTER TABLE session_reauth_codes ADD COLUMN IF NOT EXISTS digest_scope text NOT NULL DEFAULT 'session';
    CREATE TABLE IF NOT EXISTS plans (
      id text PRIMARY KEY, name text NOT NULL, subtitle text NOT NULL,
      storage text NOT NULL, websites text NOT NULL, features jsonb NOT NULL,
      price_month_kobo integer NOT NULL CHECK(price_month_kobo >= 5000),
      price_year_kobo integer NOT NULL CHECK(price_year_kobo >= 5000),
      enabled boolean NOT NULL DEFAULT true
    );
    CREATE TABLE IF NOT EXISTS orders (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), plan_id text NOT NULL REFERENCES plans(id),
      domain text NOT NULL, billing_period text NOT NULL CHECK(billing_period IN ('monthly','yearly')),
      amount_kobo integer NOT NULL, currency text NOT NULL DEFAULT 'NGN',
      status text NOT NULL DEFAULT 'pending_payment', provision_status text NOT NULL DEFAULT 'none',
      cpanel_username text, provision_error text, created_at timestamptz NOT NULL DEFAULT now(),
      paid_at timestamptz, activated_at timestamptz, expires_at timestamptz
    );
    CREATE TABLE IF NOT EXISTS payments (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES orders(id),
      reference text NOT NULL UNIQUE, amount_kobo integer NOT NULL,
      status text NOT NULL DEFAULT 'initiated', created_at timestamptz NOT NULL DEFAULT now(), paid_at timestamptz
    );
    CREATE TABLE IF NOT EXISTS user_domains (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      domain text NOT NULL, created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(user_id,domain)
    );
    CREATE TABLE IF NOT EXISTS domain_requests (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      domain text NOT NULL, note text NOT NULL DEFAULT '', status text NOT NULL DEFAULT 'new',
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS tickets (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id), order_id uuid REFERENCES orders(id),
      subject text NOT NULL, category text NOT NULL, status text NOT NULL DEFAULT 'open',
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS telegram_support_processed (
      update_id bigint PRIMARY KEY, processed_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS ticket_messages (
      id uuid PRIMARY KEY, ticket_id uuid NOT NULL REFERENCES tickets(id) ON DELETE CASCADE,
      author_id uuid NOT NULL REFERENCES users(id), body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS kind text NOT NULL DEFAULT 'purchase';
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS billing_period text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS applied_at timestamptz;
    CREATE INDEX IF NOT EXISTS tickets_by_owner ON tickets(user_id,updated_at DESC);
    CREATE INDEX IF NOT EXISTS tickets_by_status ON tickets(status,updated_at DESC);
    CREATE INDEX IF NOT EXISTS ticket_messages_by_ticket ON ticket_messages(ticket_id,created_at ASC);
    CREATE INDEX IF NOT EXISTS orders_by_user ON orders(user_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS sessions_expiration ON sessions(expires_at);
    CREATE INDEX IF NOT EXISTS payments_by_order ON payments(order_id);
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS price_month_cents integer;
    ALTER TABLE plans ADD COLUMN IF NOT EXISTS price_year_cents integer;
    ALTER TABLE orders ADD COLUMN IF NOT EXISTS amount_usd_cents integer;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS amount_usd_cents integer;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider text NOT NULL DEFAULT 'legacy';
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_payment_id text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS pay_currency text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS pay_address text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS pay_amount text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS payment_network text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS payin_extra_id text;
    ALTER TABLE payments ADD COLUMN IF NOT EXISTS provider_status text;
    CREATE UNIQUE INDEX IF NOT EXISTS one_pending_crypto_payment ON payments(order_id,kind) WHERE provider='nowpayments' AND status='initiated';
    CREATE UNIQUE INDEX IF NOT EXISTS nowpay_payment_id_unique ON payments(provider_payment_id) WHERE provider_payment_id IS NOT NULL;
    CREATE TABLE IF NOT EXISTS wallet_accounts (
      user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
      balance_cents bigint NOT NULL DEFAULT 0 CHECK(balance_cents >= 0),
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS wallet_topups (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      reference text UNIQUE NOT NULL,
      amount_usd_cents bigint NOT NULL CHECK(amount_usd_cents BETWEEN 500 AND 100000),
      status text NOT NULL DEFAULT 'initiated', provider_status text,
      provider_payment_id text UNIQUE, pay_currency text NOT NULL, payment_network text NOT NULL,
      pay_address text, pay_amount text, payin_extra_id text,
      created_at timestamptz NOT NULL DEFAULT now(), confirmed_at timestamptz
    );
    CREATE INDEX IF NOT EXISTS wallet_topups_user ON wallet_topups(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS wallet_ledger (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      kind text NOT NULL CHECK(kind IN ('topup','hosting_purchase')),
      delta_cents bigint NOT NULL CHECK(delta_cents != 0),
      topup_id uuid REFERENCES wallet_topups(id),
      order_id uuid REFERENCES orders(id),
      note text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS wallet_one_topup_credit ON wallet_ledger(topup_id) WHERE topup_id IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS wallet_one_hosting_debit ON wallet_ledger(order_id) WHERE order_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS wallet_ledger_user ON wallet_ledger(user_id,created_at DESC);
    CREATE TABLE IF NOT EXISTS manual_cpanel_wallets (
      network text PRIMARY KEY, wallet_address text NOT NULL, enabled boolean NOT NULL DEFAULT false,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS manual_cpanel_orders (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      desired_name text NOT NULL, fallback_allowed boolean NOT NULL DEFAULT true,
      proposed_name text, name_approved_at timestamptz,
      plan_id text NOT NULL REFERENCES plans(id), notes text NOT NULL DEFAULT '',
      usd_cents integer NOT NULL CHECK(usd_cents > 0),
      status text NOT NULL DEFAULT 'awaiting_quote',
      network text, wallet_address text, coin_amount text,
      tx_hash text UNIQUE, cpanel_url text, cpanel_username text,
      secret_ciphertext text, password_claimed_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
      verified_at timestamptz, delivered_at timestamptz
    );
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS invoice_reference text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS invoice_state text NOT NULL DEFAULT 'unavailable';
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS payment_provider_id text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS pay_currency text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS payin_extra_id text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS provider_status text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS paid_at timestamptz;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS payment_review_note text;
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS payment_verified_by uuid REFERENCES users(id);
    ALTER TABLE manual_cpanel_orders ADD COLUMN IF NOT EXISTS renewal_due_at timestamptz;
    CREATE TABLE IF NOT EXISTS manual_cpanel_payment_rejections (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES manual_cpanel_orders(id),
      transaction_hash text NOT NULL, reason text NOT NULL, reviewed_by uuid NOT NULL REFERENCES users(id),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE UNIQUE INDEX IF NOT EXISTS manual_cpanel_invoice_ref_idx ON manual_cpanel_orders(invoice_reference) WHERE invoice_reference IS NOT NULL;
    CREATE UNIQUE INDEX IF NOT EXISTS manual_cpanel_provider_idx ON manual_cpanel_orders(payment_provider_id) WHERE payment_provider_id IS NOT NULL;
    CREATE INDEX IF NOT EXISTS manual_cpanel_user ON manual_cpanel_orders(user_id,created_at DESC);
    CREATE INDEX IF NOT EXISTS manual_cpanel_queue ON manual_cpanel_orders(status,created_at DESC);
    CREATE INDEX IF NOT EXISTS manual_cpanel_paid_at_idx ON manual_cpanel_orders(paid_at) WHERE paid_at IS NOT NULL;
    CREATE TABLE IF NOT EXISTS domain_orders (
      id uuid PRIMARY KEY, user_id uuid NOT NULL REFERENCES users(id),
      domain text NOT NULL, registrar text NOT NULL DEFAULT 'dynadot',
      years smallint NOT NULL DEFAULT 1, supplier_cost_cents integer NOT NULL,
      price_cents integer NOT NULL, pay_currency text NOT NULL, network text NOT NULL,
      reference text UNIQUE NOT NULL, payment_id text UNIQUE,
      pay_address text, pay_amount text, payment_status text,
      status text NOT NULL DEFAULT 'awaiting_payment', registrant jsonb NOT NULL,
      registration_attempted_at timestamptz, registered_at timestamptz,
      registrar_expiration text, provider_error text,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS payment_provider text NOT NULL DEFAULT 'nowpayments';
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS payment_url text;
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS expires_at timestamptz;
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS cancelled_at timestamptz;
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS last_reconciled_at timestamptz;
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS registrant_place_id text;
    ALTER TABLE domain_orders ADD COLUMN IF NOT EXISTS registrant_address_verified boolean NOT NULL DEFAULT false;
    CREATE UNIQUE INDEX IF NOT EXISTS domain_one_unfinished_order ON domain_orders(domain)
      WHERE status IN ('awaiting_payment','paid','registering','registered','needs_review');
    -- Manual resolution of an ambiguous payment-creation attempt never erases its history.
    -- Owner accounts may be .env-backed rather than users-table rows; store display email.
    CREATE TABLE IF NOT EXISTS domain_checkout_recovery_audit (
      id uuid PRIMARY KEY, order_id uuid NOT NULL REFERENCES domain_orders(id),
      reviewed_by_email text NOT NULL, invoice_reference text NOT NULL,
      review_note text NOT NULL, outcome text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS domain_recovery_audit_by_order
      ON domain_checkout_recovery_audit(order_id, created_at DESC);
    CREATE TABLE IF NOT EXISTS hostnova_settings (
      setting_key text PRIMARY KEY, setting_value text NOT NULL,
      updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS admin_revenue_ledger (
      id uuid PRIMARY KEY, source_type text NOT NULL, source_id uuid NOT NULL,
      gross_cents integer NOT NULL, supplier_cost_cents integer NOT NULL DEFAULT 0,
      fees_cents integer NOT NULL DEFAULT 0, currency text NOT NULL DEFAULT 'USD',
      created_at timestamptz NOT NULL DEFAULT now(),
      UNIQUE(source_type,source_id)
    );
    CREATE INDEX IF NOT EXISTS admin_revenue_created_at_idx ON admin_revenue_ledger(created_at);
    -- Admin user management: suspension never deletes accounts or past invoices.
    ALTER TABLE users ADD COLUMN IF NOT EXISTS suspended_at timestamptz;
    ALTER TABLE users ADD COLUMN IF NOT EXISTS suspension_reason text;
    CREATE TABLE IF NOT EXISTS admin_user_audit (
      id uuid PRIMARY KEY, admin_id uuid NOT NULL REFERENCES users(id),
      target_id uuid NOT NULL REFERENCES users(id),
      action text NOT NULL CHECK(action IN ('suspend','restore','signout')),
      reason text NOT NULL DEFAULT '', created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS admin_user_audit_target ON admin_user_audit(target_id,created_at DESC);
    -- Global messages are limited to accounts existing when published; direct
    -- messages bind to a concrete recipient. No outbound mass emails are sent.
    CREATE TABLE IF NOT EXISTS admin_messages (
      id uuid PRIMARY KEY, sender_id uuid NOT NULL REFERENCES users(id),
      recipient_id uuid REFERENCES users(id),
      audience text NOT NULL CHECK(audience IN ('all','user')),
      subject text NOT NULL, body text NOT NULL,
      created_at timestamptz NOT NULL DEFAULT now(),
      CHECK((audience='all' AND recipient_id IS NULL) OR (audience='user' AND recipient_id IS NOT NULL))
    );
    CREATE INDEX IF NOT EXISTS admin_messages_by_date ON admin_messages(created_at DESC);
    CREATE INDEX IF NOT EXISTS admin_messages_by_recipient ON admin_messages(recipient_id,created_at DESC);
    -- Idempotency key for customer notices about financial/registrar events.
    CREATE TABLE IF NOT EXISTS domain_customer_events (
      event_key text PRIMARY KEY, domain_order_id uuid NOT NULL REFERENCES domain_orders(id),
      created_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE TABLE IF NOT EXISTS admin_message_reads (
      message_id uuid NOT NULL REFERENCES admin_messages(id) ON DELETE CASCADE,
      user_id uuid NOT NULL REFERENCES users(id) ON DELETE CASCADE,
      read_at timestamptz NOT NULL DEFAULT now(),
      PRIMARY KEY(message_id,user_id)
    );
    -- Durable notification queue. Provider acceptance is NOT inbox delivery.
    CREATE TABLE IF NOT EXISTS outbound_emails (
      id uuid PRIMARY KEY, event_key text NOT NULL UNIQUE,
      source_id uuid, recipient_email text NOT NULL,
      kind text NOT NULL, payload jsonb NOT NULL DEFAULT '{}'::jsonb,
      status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','sending','accepted','failed')),
      attempts integer NOT NULL DEFAULT 0,
      provider_email_id text, last_error text,
      available_at timestamptz NOT NULL DEFAULT now(),
      claimed_at timestamptz, accepted_at timestamptz,
      created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now()
    );
    CREATE INDEX IF NOT EXISTS outbound_emails_queue ON outbound_emails(status,available_at,created_at);
    CREATE INDEX IF NOT EXISTS outbound_emails_by_source ON outbound_emails(source_id);




    `);
    for (const p of [
      ['starter','Starter','Ideal for a personal site','5 GB SSD','1 website',['Free SSL (host-dependent)','Email accounts','cPanel control panel','Daily backups (host-dependent)'],450000,4500000],
      ['growth','Growth','For growing businesses','20 GB SSD','5 websites',['Free SSL (host-dependent)','Business email','cPanel control panel','Database and file manager'],850000,8500000],
      ['business','Business','For busy, established sites','50 GB SSD','10 websites',['Free SSL (host-dependent)','Priority support','cPanel control panel','Multiple websites and databases'],1500000,15000000]
    ]) await c.query(`INSERT INTO plans(id,name,subtitle,storage,websites,features,price_month_kobo,price_year_kobo) VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8) ON CONFLICT(id) DO NOTHING`,[...p.slice(0,5),JSON.stringify(p[5]),p[6],p[7]]);
    // Two public monthly cPanel packages. Retain legacy plans so historical orders
    // continue to resolve, but they are not offered to new customers.
    for (const p of [
      ['bulletproof','Bulletproof cPanel','Anti-red hosting with manual activation','cPanel hosting','1 hosting account',['cPanel control panel','Manual activation after verified payment','Acceptable-use policy applies'],3000,36000],
      ['bulletproof-ip','Bulletproof cPanel + Extra IP','Bulletproof hosting with an additional IP','cPanel + extra IP','1 hosting account',['cPanel control panel','Additional IP subject to assignment','Manual activation after verified payment'],4500,54000]
    ]) await c.query(`INSERT INTO plans(id,name,subtitle,storage,websites,features,price_month_kobo,price_year_kobo,price_month_cents,price_year_cents,enabled)
      VALUES($1,$2,$3,$4,$5,$6::jsonb,$7,$8,$9,$10,true) ON CONFLICT(id) DO NOTHING`,
      [...p.slice(0,5),JSON.stringify(p[5]),p[6]*100,p[7]*100,p[6],p[7]]);
    await c.query(`UPDATE plans SET enabled=false WHERE id NOT IN ('bulletproof','bulletproof-ip')`);
    await c.query(`INSERT INTO hostnova_settings(setting_key,setting_value) VALUES
      ('cpanel_payments_enabled','false') ON CONFLICT(setting_key) DO NOTHING`);
    const paymentFlag=await c.query(`SELECT setting_key,setting_value FROM hostnova_settings WHERE setting_key IN ('cpanel_payments_enabled','domain_checkout_enabled')`);
    const flags=Object.fromEntries(paymentFlag.rows.map(x=>[x.setting_key,x.setting_value]));
    cpanelPaymentsOn=flags.cpanel_payments_enabled==='true';
    domainCheckoutOn=flags.domain_checkout_enabled==='true';
    // Defaults are examples, not supplier quotes. Existing legacy NGN history is retained separately.
    await c.query(`UPDATE plans SET price_month_cents=CASE id WHEN 'starter' THEN 900 WHEN 'growth' THEN 1900 ELSE 3900 END WHERE price_month_cents IS NULL`);
    await c.query(`UPDATE plans SET price_year_cents=CASE id WHEN 'starter' THEN 9000 WHEN 'growth' THEN 19000 ELSE 39000 END WHERE price_year_cents IS NULL`);
    await c.query(`INSERT INTO hostnova_settings(setting_key,setting_value) VALUES('domain_markup_percent','25'),('support_email',$1)
      ON CONFLICT(setting_key) DO NOTHING`,[process.env.SUPPORT_EMAIL||'support@hostnova.world']);
    await syncPrimaryAdmin(c);
    dbReady = true;
    console.log('PostgreSQL ready; store, login and orders enabled.');
  } finally {c.release();}
}
async function syncPrimaryAdmin(c) {
  const owner=ownerAuth.ownerConfig(process.env);
  if (!owner) {
    console.log('Primary administrator: env credentials not configured. Existing customer authentication is unchanged.');
    return;
  }
  // The owner remains a users row only to support foreign keys, sessions, tickets and admin RBAC.
  // Their real sign-in hash lives exclusively in private environment configuration, not in users.password_hash.
  const fp=ownerAuth.fingerprint(owner);
  await c.query('BEGIN');
  try {
    const existing=await c.query('SELECT id,auth_source,owner_auth_fingerprint FROM users WHERE email=$1 FOR UPDATE',[owner.email]);
    // Disabling an old env-owner row avoids leaving former owner credentials authorised after email changes.
    await c.query(`DELETE FROM sessions WHERE user_id IN (SELECT id FROM users WHERE auth_source='env_owner' AND email<>$1)`,[owner.email]);
    await c.query(`UPDATE users SET role='disabled' WHERE auth_source='env_owner' AND email<>$1`,[owner.email]);
    if (existing.rows.length) {
      const u=existing.rows[0];
      if (u.auth_source!=='env_owner') {
        const dummy=await hashPassword(crypto.randomBytes(32).toString('base64url'));
        await c.query(`UPDATE users SET role='admin',auth_source='env_owner',owner_auth_fingerprint=$2,password_hash=$3 WHERE id=$1`,[u.id,fp,dummy]);
        await c.query('DELETE FROM sessions WHERE user_id=$1',[u.id]);
      } else if (u.owner_auth_fingerprint!==fp) {
        await c.query("UPDATE users SET role='admin',owner_auth_fingerprint=$2 WHERE id=$1",[u.id,fp]);
        await c.query('DELETE FROM sessions WHERE user_id=$1',[u.id]);
      } else {
        await c.query("UPDATE users SET role='admin' WHERE id=$1 AND role<>'admin'",[u.id]);
      }
    } else {
      const dummy=await hashPassword(crypto.randomBytes(32).toString('base64url'));
      await c.query(`INSERT INTO users(id,name,email,password_hash,role,auth_source,owner_auth_fingerprint)
        VALUES($1,$2,$3,$4,'admin','env_owner',$5)`,[crypto.randomUUID(),owner.name,owner.email,dummy,fp]);
    }
    await c.query('COMMIT');
    console.log('Primary administrator configured securely using environment-based password hash.');
  } catch(err) { await c.query('ROLLBACK');throw err; }
}
async function hashPassword(password) {const salt=crypto.randomBytes(16).toString('hex');const key=await scrypt(password,salt,64);return `${salt}:${key.toString('hex')}`;}
async function verifyPassword(password,stored){const [salt,hash]=String(stored).split(':');if(!salt||!hash)return false;const key=await scrypt(password,salt,64); const existing=Buffer.from(hash,'hex');return existing.length===key.length && crypto.timingSafeEqual(existing,key);}
function parseCookies(header=''){const result={}; for(const part of header.split(';')){const i=part.indexOf('=');if(i<1)continue;try{result[decodeURIComponent(part.slice(0,i).trim())]=decodeURIComponent(part.slice(i+1).trim());}catch{}}return result;}
async function issueSession(res,userId){
  const token=crypto.randomBytes(32).toString('base64url');
  const hash=crypto.createHash('sha256').update(token).digest('hex');
  await query(`INSERT INTO sessions(token_hash,user_id,expires_at,login_verified,last_activity_at)
    VALUES ($1,$2,now()+interval '7 days',false,now())`,[hash,userId]);
  setSessionCookie(res,token);
  return hash;
}
function setSessionCookie(res,token){
  res.cookie(cookieName,token,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/',maxAge:SESSION_DAYS*86400000});
}
function clearSession(res){res.clearCookie(cookieName,{httpOnly:true,sameSite:'lax',secure:process.env.NODE_ENV==='production',path:'/'});}
// A password retry during the same OTP challenge must NOT create another
// session or trigger another email. Still validate the password on every call.
// This is scoped to the browser's existing pending cookie AND the same user.
async function existingPendingLogin(req,userId){
  const tok=parseCookies(req.headers.cookie||'')[cookieName];
  if(!tok || tok.length>128)return null;
  const hash=crypto.createHash('sha256').update(tok).digest('hex');
  const r=await query(`SELECT s.token_hash,c.expires_at AS code_expires_at,c.sent_at AS code_sent_at
    FROM sessions s LEFT JOIN session_reauth_codes c ON c.token_hash=s.token_hash
    WHERE s.token_hash=$1 AND s.user_id=$2 AND s.login_verified=false
      AND s.expires_at>now() AND s.created_at>now()-($3::int * interval '1 second')`,
    [hash,userId,LOGIN_OTP_PENDING_SECONDS]);
  if(!r.rows.length)return null;
  const row=r.rows[0];
  const hasCode=!!row.code_expires_at && new Date(row.code_expires_at)>new Date();
  const secondsUntilResend=hasCode?Math.max(0,Math.ceil((60000-(Date.now()-new Date(row.code_sent_at).getTime()))/1000)):0;
  return {hash,hasCode,secondsUntilResend};
}
async function sessionFromCookie(req){
  const tok=parseCookies(req.headers.cookie||'')[cookieName];
  if(!tok || typeof tok!=='string' || tok.length>128)throw Object.assign(bad('Please sign in again.',401),{code:'AUTH_REQUIRED'});
  const hash=crypto.createHash('sha256').update(tok).digest('hex');
  const result=await query(`SELECT u.id,u.name,u.email,u.username,u.phone,u.country,u.country_code,u.address,
    u.role,u.email_verified_at,u.auth_source,u.owner_auth_fingerprint,u.suspended_at,
    s.login_verified,s.last_activity_at,s.created_at,s.expires_at,c.sent_at AS login_otp_sent_at
    FROM sessions s JOIN users u ON u.id=s.user_id
    LEFT JOIN session_reauth_codes c ON c.token_hash=s.token_hash
    WHERE s.token_hash=$1 AND s.expires_at>now()
      AND ((s.login_verified=true AND s.last_activity_at>now()-($2::int * interval '1 second'))
        OR (s.login_verified=false AND s.created_at>now()-($3::int * interval '1 second')))`,
    [hash,INACTIVITY_SECONDS,LOGIN_OTP_PENDING_SECONDS]);
  if(!result.rows.length)throw Object.assign(bad('Your session has expired due to inactivity. Please sign in again.',401),{code:'SESSION_EXPIRED'});
  const user=result.rows[0];
  if(user.suspended_at)throw Object.assign(bad('Your HostNova account is temporarily suspended. Contact support for assistance.',403),{code:'ACCOUNT_SUSPENDED'});
  if(user.auth_source==='env_owner'){
    const conf=ownerAuth.safeOwnerConfig(process.env);
    if(!conf || user.email!==conf.email || user.owner_auth_fingerprint!==ownerAuth.fingerprint(conf))
      throw Object.assign(bad('Administrator session expired. Sign in again.',401),{code:'SESSION_EXPIRED'});
  }
  return {user,hash};
}
const auth = asyncRoute(async(req,res,next)=>{
  const {user,hash}=await sessionFromCookie(req);
  req.user=user;req.sessionHash=hash;
  const onboarding=req.path.startsWith('/api/auth/email/') && !user.email_verified_at;
  const safeAuthRoute=req.path==='/api/auth/me' || req.path==='/api/auth/logout';
  if(!user.login_verified && !onboarding && !safeAuthRoute)
    return res.status(403).set('Cache-Control','no-store').json({code:'LOGIN_OTP_REQUIRED',error:'Confirm the emailed login code before accessing your account.'});
  if(req.path.startsWith('/api/') && !req.path.startsWith('/api/auth/') &&
     user.role!=='admin' && !user.email_verified_at)
    throw bad('Verify your email before accessing the dashboard and services.',403);
  next();
});
const admin = (req,res,next)=>req.user.role==='admin'?next():next(bad('Your account is not an administrator. Sign in with the configured owner administrator account.',403));
// Owner-only middleware must be initialized BEFORE any route registers it.
// Otherwise Render fails to start with 'Cannot access ownerOnly before initialization'.
// Staff admin accounts cannot access owner-only customer-management operations.
const ownerOnly=(req,res,next)=>req.user.role==='admin' && req.user.auth_source==='env_owner'
  ? next() : next(bad('Only the HostNova owner can manage customers and broadcast messages.',403));
function emailOtpReady(){return otp.configured(process.env);}
// Markup and public support email live in Neon, not in code or a redeployment.
// A saved admin change takes effect immediately on every new quote and checkout.
async function platformSetting(key, fallback){
  if(!dbReady)return fallback;
  const r=await query('SELECT setting_value FROM hostnova_settings WHERE setting_key=$1',[key]);
  return r.rows.length?r.rows[0].setting_value:fallback;
}
function parseDomainCoins(raw){
 let ids; try{ ids=JSON.parse(raw); }catch{ ids=DEFAULT_DOMAIN_COINS; }
 if(!Array.isArray(ids)) ids=DEFAULT_DOMAIN_COINS;
 if(domainGateway()==='oxapay')return ['oxapay'];
 return [...new Set(ids)].filter(id=>Boolean(nowpay.findCoin(id)));
}
async function currentDomainCoins(){
 return parseDomainCoins(await platformSetting('domain_payment_coins',JSON.stringify(DEFAULT_DOMAIN_COINS)));
}
// Render may route successive requests to different workers. The Neon setting,
// not a particular worker's RAM, is authoritative for accepting customer funds.
async function refreshDomainCheckoutFlag(){
  domainCheckoutOn=(await platformSetting('domain_checkout_enabled','false'))==='true';
  return domainCheckoutOn;
}
function domainCheckoutEnvironmentReady(){
 return dbReady && dynadot.enabledForCheckout() && domainGatewayReady() && emailOtpReady() &&
   process.env.NODE_ENV==='production' && APP_URL.startsWith('https://');
}
// Do not collect NEW customer money while registrar charging is explicitly disabled.
// Existing paid invoices remain eligible for reconciliation and later fulfilment.
function domainCheckoutReady(){return domainCheckoutEnvironmentReady() && dynadot.enabledToSell() && domainCheckoutOn;}
async function currentDomainMarkup(){
  const value=Number(await platformSetting('domain_markup_percent','25'));
  return Number.isFinite(value)&&value>=0&&value<=100?value:25;
}


function planForUi(row){return {id:row.id,name:row.name,subtitle:row.subtitle,storage:row.storage,websites:row.websites,features:row.features,price_month_cents:row.price_month_cents,price_year_cents:row.price_year_cents,enabled:row.enabled};}
async function currentBanners(){return marketing.parseBanners(await platformSetting('homepage_banners',''));}
app.get('/health',(req,res)=>res.status(200).json({status:'ok',database:dbReady?'connected':'not_connected'}));
const domainSearchLimiter=rateLimit({windowMs:15*60*1000,limit:25,standardHeaders:'draft-7',legacyHeaders:false});
// A public search gets account-specific TLD catalogue prices in ONE request.
// Dynadot's legacy API can restrict regular accounts to ONE domain per search
// command, so we check an exact domain only when it is selected.
app.get('/api/domains/search',domainSearchLimiter,asyncRoute(async(req,res)=>{
 const candidates=domainCatalog.suggestions(req.query.keyword||'');
 if(!candidates.length)throw bad('Enter a valid domain name or keyword.',400);
 if(!dynadot.configured())return res.json({configured:false,mode:'unconfigured',results:[],candidates,notice:'Connect your Dynadot account for supplier USD prices. No other registrar or fabricated dollar prices are used.'});
 let tlds={}, priceWarning='';
 try{tlds=await dynadot.tldPrices();}
 catch(e){
   const code=e.reason||'PROVIDER_UNAVAILABLE';
   console.warn('Dynadot catalogue:',code,'HTTP',e.httpStatus||0);
   priceWarning='Dynadot pricing is temporarily unavailable ('+code+'). Check your API connection using CHECK-DYNADOT-CONNECTION.bat. No orders can use unverified prices.';
 }
 const markup=await currentDomainMarkup();
 const results=candidates.map(domain=>{
   const extension=domainCatalog.tldOf(domain,Object.keys(tlds));
   const cost=extension?tlds[extension]:null;
   return {domain,availability:'unknown',premium:null,environment:dynadot.mode(),registrar:'Dynadot',
     price_usd_cents:cost?.register_cents?pricePolicy.sellPrice(cost.register_cents,markup):null,
     renewal_price_usd_cents:cost?.renew_cents?pricePolicy.sellPrice(cost.renew_cents,markup):null,
     price_source:cost?.register_cents?'dynadot_tld_reference':'none',
     notice:'Standard TLD estimate only; domain availability and premium price are not checked.'};
 });
 res.set('Cache-Control','no-store');
 res.json({configured:true,mode:dynadot.mode(),results,candidates,notice:priceWarning || (dynadot.mode()==='sandbox'?'TEST MODE: Sandbox prices are simulated, not actual offers.':'Dynadot account-specific standard TLD rates in USD. Select any domain to check availability and exact current price.')});
}));
const domainExactLimiter=rateLimit({windowMs:15*60*1000,limit:15,standardHeaders:'draft-7',legacyHeaders:false});
app.get('/api/domains/check',domainExactLimiter,asyncRoute(async(req,res)=>{
 const domain=String(req.query.domain||'').trim().toLowerCase();
 if(!validDomain(domain))throw bad('Choose a valid domain.');
 if(!dynadot.configured())throw bad('Dynadot is not connected.',503);
 let result;
 try{result=(await dynadot.search([domain]))[0];}
 catch(e){throw bad('Dynadot lookup unavailable ('+(e.reason||'PROVIDER_UNAVAILABLE')+'). Please check the API connection.',503);}
 const markup=await currentDomainMarkup();
 await refreshDomainCheckoutFlag();
 let purchaseAvailable=Boolean(result?.availability==='available' && result?.cost_cents && !result?.premium && domainCheckoutReady());
 let purchaseNotice=purchaseAvailable?'Domain can proceed to checkout subject to final registrar confirmation.':'HostNova is not accepting payment for this domain at present.';
 if(purchaseAvailable){
  try{const credit=await dynadot.accountBalance();if(credit.available_cents<result.cost_cents){purchaseAvailable=false;purchaseNotice='HostNova has temporarily paused payment for this domain while registrar credit is replenished.';}}
  catch{purchaseAvailable=false;purchaseNotice='HostNova cannot verify registrar readiness right now. No invoice can be generated.';}
 }
 res.set('Cache-Control','no-store').json({domain,purchase_available:purchaseAvailable,purchase_notice:purchaseNotice,availability:result?.availability||'unknown',premium:!!result?.premium,
  price_usd_cents:result?.cost_cents&&!result?.premium?pricePolicy.sellPrice(result.cost_cents,markup):null,
  renewal_price_usd_cents:result?.renewal_cents?pricePolicy.sellPrice(result.renewal_cents,markup):null, environment:dynadot.mode(),registrar:'Dynadot',price_source:result?.cost_cents?'dynadot_exact_name':'none',
  notice:dynadot.mode()==='sandbox'?'Simulated availability and price; not for real registration.':'Exact live availability checked; this quote is not a reservation and will be rechecked at checkout.'});
}));
app.get('/api/public',asyncRoute(async(req,res)=>{
  // Read independent public settings in parallel instead of one DB trip at a time.
  const [plans,banners,supportEmail,markup,acceptedCoins,checkoutEnabled]=await Promise.all([
    dbReady?query("SELECT * FROM plans WHERE enabled=true AND id IN ('bulletproof','bulletproof-ip') ORDER BY price_month_cents").then(p=>p.rows.map(planForUi)):Promise.resolve(marketing.PUBLIC_PLANS),
    currentBanners(),
    platformSetting('support_email',process.env.SUPPORT_EMAIL||'support@hostnova.world'),
    currentDomainMarkup(),
    currentDomainCoins(),
    refreshDomainCheckoutFlag()
  ]);
  res.set('Cache-Control','no-store').json({banners,brand:BRAND,countries:COUNTRIES,google_places_key:googlePlacesEnabled()?process.env.GOOGLE_MAPS_BROWSER_KEY:null,support_email:supportEmail,plans,domain_markup_percent:markup,setup:{database:dbReady,payments:nowpay.isReady(),domain_gateway:domainGateway(),domain_gateway_ready:domainGatewayReady(),whm:whm.whmReady(),domains:dynadot.configured(),domain_mode:dynadot.configured()?dynadot.mode():'unconfigured',domain_orders_enabled:domainCheckoutReady() && acceptedCoins.length>0,email_verification:emailOtpReady(),cpanel_direct_enabled:cpanelInvoicesEnabled()},payment_methods:nowpay.COIN_OPTIONS,domain_payment_methods:domainGatewayCoins().filter(x=>acceptedCoins.includes(x.id)),wallet_topups_enabled:walletFundingReady(),nameservers:[process.env.NAMESERVER_1||'',process.env.NAMESERVER_2||''].filter(Boolean),server_ip:process.env.SERVER_IP||'',note:'Monthly cPanel prices are owner-controlled. Payments require an enabled direct crypto wallet and independent chain verification.'});
}));
const loginOtpLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false,
  message:{error:'Too many email code attempts. Try again later.'}});
// Keep one login message per account during a short burst of repeated requests.
// When a browser retries (or two requests overlap), both password-authenticated
// sessions can use the SAME fresh email code. A new login after the first is
// verified still receives a fresh OTP. The lock also works across Render workers.
async function sendLoginCode(user,hash,{forceNew=false}={}){
  if(!emailOtpReady())throw bad('Email OTP is not configured. Contact HostNova support.',503);
  const c=await pool.connect();let opened=false;
  try{
    await c.query('BEGIN');opened=true;
    // Serialize sends for this account, not just this session. This prevents
    // two simultaneous successful password requests sending two different codes.
    await c.query('SELECT pg_advisory_xact_lock(hashtext($1),hashtext($2))',
      ['hostnova-login-code',user.id]);
    const own=await c.query('SELECT sent_at FROM session_reauth_codes WHERE token_hash=$1',[hash]);
    if(own.rows.length && Date.now()-new Date(own.rows[0].sent_at).getTime()<60_000)
      throw bad('Check your inbox for your existing code. Request another after 60 seconds.',429);
    if(!forceNew){
      // The digest is deliberately bound to user.id, allowing a second login
      // request within 60s to reuse the FIRST emailed code without sending again.
      const existing=await c.query(`SELECT c.digest,c.expires_at,c.sent_at FROM session_reauth_codes c
        JOIN sessions s ON s.token_hash=c.token_hash
        WHERE s.user_id=$1 AND s.login_verified=false AND s.expires_at>now()
          AND c.expires_at>now() AND c.sent_at>now()-interval '60 seconds'
          AND c.digest_scope='user'
        ORDER BY c.sent_at DESC LIMIT 1`,[user.id]);
      if(existing.rows.length){
        const old=existing.rows[0];
        await c.query(`INSERT INTO session_reauth_codes
            (token_hash,digest,expires_at,attempts,sent_at,digest_scope)
          VALUES ($1,$2,$3,0,$4,'user') ON CONFLICT(token_hash)
          DO UPDATE SET digest=$2,expires_at=$3,attempts=0,sent_at=$4,digest_scope='user'`,
          [hash,old.digest,old.expires_at,old.sent_at]);
        await c.query('COMMIT');opened=false;
        return {sent:false,reused:true};
      }
    }
    const code=otp.generate();
    const digest=otp.digest(code,user.id,process.env.EMAIL_OTP_SIGNING_KEY);
    await c.query(`INSERT INTO session_reauth_codes
        (token_hash,digest,expires_at,attempts,sent_at,digest_scope)
      VALUES ($1,$2,now()+interval '10 minutes',0,now(),'user')
      ON CONFLICT(token_hash) DO UPDATE SET digest=$2,
        expires_at=now()+interval '10 minutes',attempts=0,sent_at=now(),digest_scope='user'`,
      [hash,digest]);
    // Hold the account's short-lived lock until delivery has been accepted by
    // Resend, so a simultaneous request never reuses an undelivered challenge.
    try{await otp.send({email:user.email,name:user.name,code,apiKey:process.env.RESEND_API_KEY,
      from:process.env.EMAIL_FROM,purpose:'login verification'});}
    catch(e){throw bad('Could not send the login code. Please try again.',503);}
    await c.query('COMMIT');opened=false;
    return {sent:true,reused:false};
  }catch(e){if(opened)await c.query('ROLLBACK').catch(()=>{});throw e;}
  finally{c.release();}
}
app.post('/api/auth/register',registerLimiter,asyncRoute(async(req,res)=>{
  const name=String(req.body?.name||'').trim();
  const username=String(req.body?.username||'').trim().toLowerCase();
  const email=String(req.body?.email||'').trim().toLowerCase();
  const phone=String(req.body?.phone||'').trim();
  const countryCode=String(req.body?.country||'').trim().toUpperCase();
  const country=COUNTRY_BY_CODE[countryCode]||'';
  const address=String(req.body?.address||'').trim();
  const placeId=String(req.body?.address_place_id||'').trim();
  const password=req.body?.password;
  // Detailed field messages match the browser wizard instead of presenting a
  // single unhelpful red "registration failed" banner.
  if(name.length<2||name.length>120)throw bad('Full name must contain 2–120 characters.');
  if(!/^[a-z][a-z0-9._-]{2,29}$/.test(username))
    throw bad('Username must be 3–30 characters, beginning with a letter. Use letters, numbers, dots, underscores or hyphens.');
  if(!emailOkay(email))throw bad('Enter a valid email address.');
  if(!/^[+0-9 ()-]{7,22}$/.test(phone))throw bad('Enter a phone number using digits, spaces, + or hyphens (7–22 characters).');
  if(!country)throw bad('Choose your country of residence from the dropdown.');
  if(address.length<5||address.length>250)throw bad('Enter your complete residential address (5–250 characters).');
  if(typeof password!=='string'||password.length<12||password.length>128)
    throw bad('Choose a password of at least 12 characters (maximum 128).');
  // Validate selected Google places when provided. Manual entries remain possible and explicitly UNVERIFIED
  // so a Places API outage can never prevent new customer registration.
  const place=googlePlacesEnabled()&&placeId?await verifyGooglePlace(placeId,countryCode):null;
  if(place && place.formattedAddress.length>250)throw bad('The selected address is too long.');
  if(!emailOtpReady())throw safeServiceError('Email verification is unavailable. Please contact HostNova support.');
  if(!dbReady||!pool)throw safeServiceError('Account registration is temporarily unavailable. Please contact HostNova support.');
  const id=crypto.randomUUID(),token=crypto.randomBytes(32).toString('base64url');
  const sessionHash=crypto.createHash('sha256').update(token).digest('hex');
  const hashed=await hashPassword(password);
  const c=await pool.connect();let transactionOpen=false;
  try {
    // Create account and its first verification session atomically. Previously,
    // a failure between the two inserts left an account that appeared to have
    // failed registration but could not be registered again (duplicate email).
    await c.query('BEGIN');transactionOpen=true;
    await c.query(`INSERT INTO users(id,name,username,email,phone,country,address,country_code,address_place_id,address_verified,password_hash)
      VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      [id,name,username,email,phone,country,place?.formattedAddress||address,countryCode,place?.id||null,!!place,hashed]);
    await c.query(`INSERT INTO sessions(token_hash,user_id,expires_at,login_verified,last_activity_at)
      VALUES($1,$2,now()+interval '7 days',false,now())`,[sessionHash,id]);
    await c.query('COMMIT');transactionOpen=false;
  }catch(e){
    if(transactionOpen)await c.query('ROLLBACK').catch(()=>{});
    if(e.code==='23505')throw bad('This email or username is already registered. Sign in to that account and verify its email, or choose another username.',409);
    console.warn('HostNova registration storage error:',e.code||'DATABASE_ERROR');
    throw safeServiceError('We could not finish creating the account. Please retry once. If it persists, contact support.');
  }finally{c.release();}
  setSessionCookie(res,token);
  res.status(201).set('Cache-Control','no-store').json({user:{id,name,username,email,role:'customer',email_verified_at:null},needs_email_confirmation:true});
}));
app.post('/api/auth/login',authLimiter,asyncRoute(async(req,res)=>{
  const login=String(req.body?.email||req.body?.login||'').trim().toLowerCase();
  const password=req.body?.password;
  if(!login||typeof password!=='string')throw bad('Invalid credentials.',401);
  if(!emailOtpReady())throw bad('Email OTP is temporarily unavailable. Please try again later.',503);
  const r=await query('SELECT * FROM users WHERE email=$1 OR lower(username)=$1 LIMIT 1',[login]);
  if(!r.rows.length)throw bad('Invalid credentials.',401);
  const user=r.rows[0];
  if(user?.suspended_at)throw bad('This account is temporarily suspended. Contact HostNova support.',403);
  const allowed=user.auth_source==='env_owner'
    ? !!(ownerAuth.safeOwnerConfig(process.env)?.email===user.email &&
      await ownerAuth.verifyHash(password,process.env.ADMIN_PASSWORD_HASH))
    : await verifyPassword(password,user.password_hash);
  if(!allowed)throw bad('Invalid credentials.',401);
  // Repeated taps, back/forward navigation or a password retry must reuse the
  // SAME still-pending challenge. Each genuinely new session still requires OTP.
  const needsOtp=!!user.email_verified_at || user.auth_source==='env_owner';
  const existing=needsOtp?await existingPendingLogin(req,user.id):null;
  const hash=existing?.hash || await issueSession(res,user.id);
  let codeReused=!!existing?.hasCode;
  let resendAfterSeconds=existing?.secondsUntilResend||0;
  if(needsOtp && !codeReused){
    try{
      const delivery=await sendLoginCode(user,hash);
      codeReused=!!delivery.reused;
      resendAfterSeconds=60;
    }catch(e){
      if(!existing){await query('DELETE FROM sessions WHERE token_hash=$1',[hash]);clearSession(res);}
      throw e;
    }
  }
  res.set('Cache-Control','no-store').json({user:{id:user.id,name:user.name,email:user.email,role:user.role,
    auth_source:user.auth_source,country_code:user.country_code||null,email_verified_at:user.email_verified_at||null},login_otp_required:needsOtp,
    login_otp_reused:codeReused,login_otp_resend_after_seconds:resendAfterSeconds});
}));
app.post('/api/auth/logout',asyncRoute(async(req,res)=>{
  const tok=parseCookies(req.headers.cookie||'')[cookieName];
  if(tok){const hash=crypto.createHash('sha256').update(tok).digest('hex');
    await query('DELETE FROM sessions WHERE token_hash=$1',[hash]);}
  clearSession(res);res.set('Cache-Control','no-store').json({ok:true});
}));
app.get('/api/auth/me',auth,(req,res)=>res.set('Cache-Control','no-store').json({
  user:{id:req.user.id,name:req.user.name,email:req.user.email,username:req.user.username,
    role:req.user.role,auth_source:req.user.auth_source,country_code:req.user.country_code||null,email_verified_at:req.user.email_verified_at},
  login_otp_required:!req.user.login_verified && (!!req.user.email_verified_at || req.user.auth_source==='env_owner'),
  login_otp_resend_after_seconds:req.user.login_verified||!req.user.login_otp_sent_at?0:
    Math.max(0,Math.ceil((60000-(Date.now()-new Date(req.user.login_otp_sent_at).getTime()))/1000)),
  last_activity_at:req.user.last_activity_at
}));
// Only real foreground activity renews the rolling one-hour idle deadline.
app.post('/api/auth/activity',auth,asyncRoute(async(req,res)=>{
  const updated=await query(`UPDATE sessions SET last_activity_at=now() WHERE token_hash=$1
    AND login_verified=true AND last_activity_at>now()-($2::int * interval '1 second') RETURNING last_activity_at`,
    [req.sessionHash,INACTIVITY_SECONDS]);
  if(!updated.rows.length)return res.status(401).json({code:'SESSION_EXPIRED',error:'Your session has ended. Please sign in again.'});
  res.set('Cache-Control','no-store').json({ok:true,last_activity_at:updated.rows[0].last_activity_at});
}));
// A password is NEVER a substitute for the one-time code on a fresh login.
app.post('/api/auth/login/send',loginOtpLimiter,asyncRoute(async(req,res)=>{
  const {user,hash}=await sessionFromCookie(req);
  if(!user.email_verified_at && user.auth_source!=='env_owner')throw bad('Please verify your account email.',403);
  if(user.login_verified)throw bad('This login is already verified. Sign out before signing in again.',409);
  await sendLoginCode(user,hash,{forceNew:true});
  res.set('Cache-Control','no-store').json({ok:true,resend_after_seconds:60,message:'A new login code has been emailed. It expires in 10 minutes.'});
}));
app.post('/api/auth/login/verify',loginOtpLimiter,asyncRoute(async(req,res)=>{
  const {user,hash}=await sessionFromCookie(req);
  if(!user.email_verified_at && user.auth_source!=='env_owner')throw bad('Please confirm your email first.',403);
  if(user.login_verified)return res.set('Cache-Control','no-store').json({ok:true});
  const code=String(req.body?.code||'').trim();
  if(!/^\d{6}$/.test(code))throw bad('Enter a six-digit email code.');
  const c=await pool.connect();let ok=false;
  try {await c.query('BEGIN');
    const r=await c.query('SELECT digest,digest_scope,expires_at,attempts FROM session_reauth_codes WHERE token_hash=$1 FOR UPDATE',[hash]);
    const item=r.rows[0];
    if(item && item.attempts<5 && new Date(item.expires_at)>new Date()){
      ok=otp.check(code,item.digest_scope==='user'?user.id:hash,item.digest,process.env.EMAIL_OTP_SIGNING_KEY);
      if(ok){const verified=await c.query(`UPDATE sessions SET login_verified=true,last_activity_at=now()
          WHERE token_hash=$1 AND expires_at>now() AND created_at>now()-($2::int * interval '1 second') RETURNING token_hash`,
          [hash,LOGIN_OTP_PENDING_SECONDS]);
        if(!verified.rows.length)ok=false;
        else await c.query('DELETE FROM session_reauth_codes WHERE token_hash=$1',[hash]);}
      else await c.query('UPDATE session_reauth_codes SET attempts=attempts+1 WHERE token_hash=$1',[hash]);
    }
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(!ok)throw bad('Invalid or expired login code. Request a new code if needed.',400);
  res.set('Cache-Control','no-store').json({ok:true,message:'Login verified.'});
}));
const passwordChangeLimiter=rateLimit({windowMs:15*60*1000,limit:6,standardHeaders:'draft-7',legacyHeaders:false,message:{error:'Too many account changes. Try again later.'}});
// Password reset: same public login, Resend six-digit code, no user enumeration.
// The environment-backed owner is reset using the offline owner setup script only.
app.post('/api/auth/forgot-password',authLimiter,asyncRoute(async(req,res)=>{
 const email=String(req.body?.email||'').trim().toLowerCase();
 if(!emailOkay(email))throw bad('Enter a valid email.');
 const response={ok:true,message:'If a customer account exists and email delivery is configured, a reset code will be sent.'};
 if(!emailOtpReady())throw bad('Email delivery has not yet been activated. Contact support.',503);
 const match=await query("SELECT id,name,email FROM users WHERE email=$1 AND auth_source<>'env_owner'",[email]);
 if(!match.rows.length)return res.json(response);
 const u=match.rows[0];
 const recent=await query('SELECT sent_at FROM password_reset_codes WHERE user_id=$1',[u.id]);
 if(recent.rows.length&&Date.now()-new Date(recent.rows[0].sent_at).getTime()<60000)return res.json(response);
 const code=otp.generate(),digest=otp.digest(code,u.id,process.env.EMAIL_OTP_SIGNING_KEY);
 await query(`INSERT INTO password_reset_codes(user_id,digest,expires_at,attempts,sent_at)
   VALUES($1,$2,now()+interval '10 minutes',0,now()) ON CONFLICT(user_id)
   DO UPDATE SET digest=$2,expires_at=now()+interval '10 minutes',attempts=0,sent_at=now()`,[u.id,digest]);
 try{await otp.send({email:u.email,name:u.name,code,apiKey:process.env.RESEND_API_KEY,from:process.env.EMAIL_FROM,subject:'HostNova password reset',purpose:'password reset'});}
 catch{await query('DELETE FROM password_reset_codes WHERE user_id=$1 AND digest=$2',[u.id,digest]);}
 res.json(response);
}));
app.post('/api/auth/reset-password',authLimiter,asyncRoute(async(req,res)=>{
 if(!emailOtpReady())throw bad('Email delivery is not configured.',503);
 const email=String(req.body?.email||'').trim().toLowerCase(),code=String(req.body?.code||'').trim(),password=req.body?.password;
 if(!emailOkay(email)||!/^[0-9]{6}$/.test(code)||typeof password!=='string'||password.length<12||password.length>128)
   throw bad('Enter your email, six-digit code and a new password of at least 12 characters.');
 const match=await query("SELECT id FROM users WHERE email=$1 AND auth_source<>'env_owner'",[email]);
 if(!match.rows.length)throw bad('Invalid or expired reset code.',400);
 const id=match.rows[0].id;const hash=await hashPassword(password);
 const c=await pool.connect();let ok=false;
 try{await c.query('BEGIN');
   const q=await c.query('SELECT digest,expires_at,attempts FROM password_reset_codes WHERE user_id=$1 FOR UPDATE',[id]);
   const item=q.rows[0];
   if(item&&item.attempts<5&&new Date(item.expires_at).getTime()>Date.now()){
     ok=otp.check(code,id,item.digest,process.env.EMAIL_OTP_SIGNING_KEY);
     if(ok){await c.query('UPDATE users SET password_hash=$2 WHERE id=$1',[id,hash]);
       await c.query('DELETE FROM password_reset_codes WHERE user_id=$1',[id]);
       await c.query('DELETE FROM sessions WHERE user_id=$1',[id]);}
     else await c.query('UPDATE password_reset_codes SET attempts=attempts+1 WHERE user_id=$1',[id]);
   }
   await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 if(!ok)throw bad('Invalid or expired reset code.',400);
 res.json({ok:true,message:'Password updated. Sign in with your new password.'});
}));
app.post('/api/auth/change-password',auth,passwordChangeLimiter,asyncRoute(async(req,res)=>{
  const current=String(req.body?.current_password||'');
  const updated=req.body?.new_password;
  if(typeof updated!=='string'||updated.length<14||updated.length>128||updated===current)
    throw bad('Choose a different password of at least 14 characters.');
  if(req.user.auth_source==='env_owner')throw bad('Owner administrator credentials are managed through private server settings. Generate a new hash, update ADMIN_PASSWORD_HASH and restart HostNova.',409);
  const r=await query('SELECT password_hash FROM users WHERE id=$1',[req.user.id]);
  if(!r.rows.length||!(await verifyPassword(current,r.rows[0].password_hash)))throw bad('Current password is incorrect.',401);
  const hash=await hashPassword(updated);
  const client=await pool.connect();
  try{await client.query('BEGIN');
    await client.query('UPDATE users SET password_hash=$2 WHERE id=$1',[req.user.id,hash]);
    await client.query('DELETE FROM sessions WHERE user_id=$1 AND token_hash<>$2',[req.user.id,req.sessionHash]);
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  res.json({ok:true,message:'Password changed. Other sessions have been signed out.'});
}));
app.post('/api/auth/change-email',auth,passwordChangeLimiter,asyncRoute(async(req,res)=>{
  const mail=String(req.body?.email||'').trim().toLowerCase();
  const password=String(req.body?.current_password||'');
  if(!emailOkay(mail)||mail.length>254)throw bad('Enter a valid email.');
  if(req.user.auth_source==='env_owner')throw bad('Owner administrator email is managed with ADMIN_EMAIL in private server settings.',409);
  const r=await query('SELECT password_hash,email FROM users WHERE id=$1',[req.user.id]);
  if(!r.rows.length||!(await verifyPassword(password,r.rows[0].password_hash)))throw bad('Current password is incorrect.',401);
  if(mail===r.rows[0].email)return res.json({ok:true,message:'Email unchanged.'});
  try{await query('UPDATE users SET email=$2,email_verified_at=NULL WHERE id=$1',[req.user.id,mail]);}
  catch(e){if(e.code==='23505')throw bad('This email is already in use.',409);throw e;}
  await query('DELETE FROM email_otp_codes WHERE user_id=$1',[req.user.id]);
  res.json({ok:true,message:'Email updated. Verify your new email before purchasing domains.'});
}));
app.get('/api/auth/email/status',auth,(req,res)=>res.json({
  configured:emailOtpReady(),verified:!!req.user.email_verified_at,
  delivery:'Resend verification email',message:emailOtpReady()?'Verification email is available.':'Email verification is not configured yet.'
}));
const otpLimiter=rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false});
app.post('/api/auth/email/send',auth,otpLimiter,asyncRoute(async(req,res)=>{
  if(!emailOtpReady())throw bad('Email verification is not yet configured.',503);
  if(req.user.email_verified_at)return res.json({ok:true,message:'Your email is already verified.'});
  const recent=await query('SELECT sent_at FROM email_otp_codes WHERE user_id=$1',[req.user.id]);
  if(recent.rows.length && Date.now()-new Date(recent.rows[0].sent_at).getTime()<60_000)throw bad('Please wait at least 60 seconds before requesting another code.',429);
  const code=otp.generate();const digest=otp.digest(code,req.user.id,process.env.EMAIL_OTP_SIGNING_KEY);
  await query(`INSERT INTO email_otp_codes(user_id,digest,expires_at,attempts,sent_at) VALUES($1,$2,now()+interval '10 minutes',0,now())
    ON CONFLICT(user_id) DO UPDATE SET digest=$2,expires_at=now()+interval '10 minutes',attempts=0,sent_at=now()`,[req.user.id,digest]);
  try{await otp.send({email:req.user.email,code,name:req.user.name,apiKey:process.env.RESEND_API_KEY,from:process.env.EMAIL_FROM});}
  catch(e){await query('DELETE FROM email_otp_codes WHERE user_id=$1 AND digest=$2',[req.user.id,digest]);console.warn('Email verification provider delivery failed');throw bad('Unable to deliver verification email. Check the email provider configuration.',503);}
  res.set('Cache-Control','no-store').json({ok:true,message:'Verification code sent. It expires in 10 minutes.'});
}));
app.post('/api/auth/email/verify',auth,otpLimiter,asyncRoute(async(req,res)=>{
  if(!emailOtpReady())throw bad('Email verification is not configured.',503);
  const code=String(req.body?.code||'').trim();
  if(!/^\d{6}$/.test(code))throw bad('Enter the six-digit email code.');
  const c=await pool.connect();let ok=false;
  try{await c.query('BEGIN');
    const q=await c.query('SELECT digest,expires_at,attempts FROM email_otp_codes WHERE user_id=$1 FOR UPDATE',[req.user.id]);
    const item=q.rows[0];
    if(item && item.attempts<5 && new Date(item.expires_at).getTime()>Date.now()){
      ok=otp.check(code,req.user.id,item.digest,process.env.EMAIL_OTP_SIGNING_KEY);
      if(ok){await c.query('UPDATE users SET email_verified_at=COALESCE(email_verified_at,now()) WHERE id=$1',[req.user.id]);await c.query('DELETE FROM email_otp_codes WHERE user_id=$1',[req.user.id]);await c.query("UPDATE sessions SET login_verified=true,last_activity_at=now() WHERE token_hash=$1",[req.sessionHash]);}
      else await c.query('UPDATE email_otp_codes SET attempts=attempts+1 WHERE user_id=$1',[req.user.id]);
    }
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(!ok)throw bad('Invalid or expired verification code. After five attempts, request a new code.',400);
  notifyAdminTelegram('customer_verified',{ref:req.user.id,customer:req.user.name});
  res.set('Cache-Control','no-store').json({ok:true,message:'Email verified successfully.'});
}));
app.get('/api/orders',auth,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT o.*,p.name AS plan_name,(SELECT reference FROM payments py WHERE py.order_id=o.id AND py.status='initiated' AND py.provider='nowpayments' ORDER BY created_at DESC LIMIT 1) payment_reference FROM orders o JOIN plans p ON p.id=o.plan_id WHERE o.user_id=$1 ORDER BY o.created_at DESC`,[req.user.id]);res.json({orders:r.rows});
}));
app.post('/api/orders',auth,asyncRoute(async(req,res)=>{
  if(process.env.ENABLE_LEGACY_HOSTING_CHECKOUT!=='true')throw bad('Use the cPanel Hosting page for monthly service invoices.',409);
  const domain=String(req.body?.domain||'').trim().toLowerCase();const planId=String(req.body?.plan_id||'');const billing=String(req.body?.billing_period||'');
  if(!validDomain(domain))throw bad('Enter a registered domain you own or will own, e.g. yourbusiness.com.');
  if(!['monthly','yearly'].includes(billing))throw bad('Select monthly or yearly billing.');
  const p=await query('SELECT * FROM plans WHERE id=$1 AND enabled=true',[planId]);if(!p.rows.length)throw bad('The selected package is unavailable.');
  const exists=await query(`SELECT id FROM orders WHERE domain=$1 AND status IN ('paid','active') LIMIT 1`,[domain]);if(exists.rows.length)throw bad('This domain already has an active or paid hosting order. Contact support if you own it.',409);
  const id=crypto.randomUUID();const amount=koboPrice(p.rows[0].price_month_cents,p.rows[0].price_year_cents,billing);
  await query('INSERT INTO orders(id,user_id,plan_id,domain,billing_period,amount_kobo,amount_usd_cents,currency) VALUES($1,$2,$3,$4,$5,0,$6,\'USD\')',[id,req.user.id,planId,domain,billing,amount]);
  res.status(201).json({order:{id,domain,plan_name:p.rows[0].name,amount_usd_cents:amount,currency:'USD',status:'pending_payment'}});
}));
// Stored-value credit for HostNova services only. Not a cryptocurrency holding account.
const walletTopupLimiter=rateLimit({windowMs:15*60*1000,limit:6,standardHeaders:'draft-7',legacyHeaders:false});
function walletFundingReady(){
  // NOWPayments is dedicated to domain orders. Disable customer prepaid
  // credit funding until an independent, compliant funding route is built.
  return false;
}
function showTopup(p){return {reference:p.reference,amount_usd_cents:Number(p.amount_usd_cents),status:p.status,provider_status:p.provider_status,
  pay_currency:p.pay_currency,payment_network:p.payment_network,pay_address:p.pay_address,pay_amount:p.pay_amount,
  payin_extra_id:p.payin_extra_id,created_at:p.created_at,confirmed_at:p.confirmed_at};}
app.get('/api/wallet',auth,asyncRoute(async(req,res)=>{
  const bal=await query('SELECT balance_cents FROM wallet_accounts WHERE user_id=$1',[req.user.id]);
  const history=await query('SELECT kind,delta_cents,note,created_at FROM wallet_ledger WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100',[req.user.id]);
  const topups=await query('SELECT * FROM wallet_topups WHERE user_id=$1 ORDER BY created_at DESC LIMIT 30',[req.user.id]);
  res.set('Cache-Control','no-store');
  res.json({currency:'USD',balance_cents:Number(bal.rows[0]?.balance_cents||0),
    topups:topups.rows.map(showTopup),history:history.rows.map(x=>({...x,delta_cents:Number(x.delta_cents)})),
    deposits_enabled:walletFundingReady(),restrictions:'HostNova service credit only. No wallet withdrawals or peer-to-peer transfers; eligible refunds are handled through support.'});
}));
app.post('/api/wallet/topups',auth,walletTopupLimiter,asyncRoute(async(req,res)=>{
  if(!walletFundingReady())throw bad('Wallet top-ups are not enabled. Please do not send cryptocurrency to HostNova.',503);
  const amount=String(req.body?.amount_usd||'');
  if(!/^(?:[1-9]\d{0,3})(?:\.\d{1,2})?$/.test(amount))throw bad('Enter a valid USD amount (5 to 1,000).');
  const cents=Math.round(Number(amount)*100);
  if(cents<500||cents>100000)throw bad('Top-ups must be between $5 and $1,000.');
  if(req.body?.accept_terms!==true)throw bad('Please accept the non-transferable service-credit terms.');
  const coin=nowpay.findCoin(req.body?.coin);
  if(!coin)throw bad('Select a supported coin and exact network.');
  const id=crypto.randomUUID(),ref='HNW-'+crypto.randomBytes(14).toString('hex');
  await query(`INSERT INTO wallet_topups(id,user_id,reference,amount_usd_cents,pay_currency,payment_network)
    VALUES($1,$2,$3,$4,$5,$6)`,[id,req.user.id,ref,cents,coin.id,coin.network]);
  try {
    const p=await nowpay.api('/payment',{method:'POST',body:{
      price_amount:cents/100,price_currency:'usd',pay_currency:coin.id,
      ipn_callback_url:APP_URL+'/api/crypto/webhook',order_id:ref,
      order_description:'HostNova USD service credit (non-withdrawable)',is_fixed_rate:true
    }});
    if(!p.payment_id||!p.pay_address||!p.pay_amount||String(p.pay_currency).toLowerCase()!==coin.id)
      throw bad('Payment provider response needs support review.',502);
    await query(`UPDATE wallet_topups SET provider_payment_id=$2,pay_address=$3,pay_amount=$4,payin_extra_id=$5,provider_status=$6 WHERE id=$1`,
      [id,String(p.payment_id),String(p.pay_address),String(p.pay_amount),p.payin_extra_id==null?null:String(p.payin_extra_id),String(p.payment_status||'waiting')]);
    const result=await query('SELECT * FROM wallet_topups WHERE id=$1',[id]);
    res.status(201).json({topup:showTopup(result.rows[0])});
  } catch(e) {
    // Payment creation can succeed remotely even if the response times out. No blind retry.
    await query("UPDATE wallet_topups SET status='needs_review',provider_status='creation_uncertain' WHERE id=$1",[id]);
    throw e;
  }
}));
async function settleWalletTopup(ref){
  if(!/^HNW-[a-f0-9]{28}$/.test(ref))throw bad('Invalid wallet payment reference.');
  const r=await query('SELECT * FROM wallet_topups WHERE reference=$1',[ref]);
  if(!r.rows.length)throw bad('Top-up not found.',404);
  const topup=r.rows[0];
  if(topup.status==='confirmed')return {status:'confirmed',already_credited:true};
  if(!topup.provider_payment_id)throw bad('Top-up needs manual review.',409);
  const remote=await nowpay.api('/payment/'+encodeURIComponent(topup.provider_payment_id));
  if(String(remote.payment_id)!==topup.provider_payment_id || remote.order_id!==ref ||
      String(remote.pay_currency).toLowerCase()!==topup.pay_currency ||
      String(remote.price_currency).toLowerCase()!=='usd' ||
      Math.round(Number(remote.price_amount)*100)!==Number(topup.amount_usd_cents))
    throw bad('Payment verification mismatch. Contact support.',409);
  const status=String(remote.payment_status||'unknown').toLowerCase();
  if(status!=='finished'){
    await query(`UPDATE wallet_topups SET provider_status=$2,
      status=CASE WHEN $2 IN ('expired','failed','refunded') THEN 'needs_review' ELSE status END
      WHERE id=$1 AND status<>'confirmed'`,[topup.id,status]);
    return {status};
  }
  const c=await pool.connect();
  try {
    await c.query('BEGIN');
    const locked=await c.query('SELECT * FROM wallet_topups WHERE id=$1 FOR UPDATE',[topup.id]);
    if(locked.rows[0].status!=='confirmed'){
      const v=locked.rows[0];
      await c.query(`INSERT INTO wallet_accounts(user_id,balance_cents) VALUES($1,$2)
        ON CONFLICT(user_id) DO UPDATE SET balance_cents=wallet_accounts.balance_cents+$2,updated_at=now()`,[v.user_id,v.amount_usd_cents]);
      await c.query(`INSERT INTO wallet_ledger(id,user_id,kind,delta_cents,topup_id,note)
        VALUES($1,$2,'topup',$3,$4,$5)`,[crypto.randomUUID(),v.user_id,v.amount_usd_cents,v.id,'Confirmed crypto top-up '+ref]);
      await c.query("UPDATE wallet_topups SET status='confirmed',provider_status='finished',confirmed_at=now() WHERE id=$1",[v.id]);
    }
    await c.query('COMMIT');
    return {status:'confirmed'};
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}
app.post('/api/wallet/topups/:reference/verify',auth,asyncRoute(async(req,res)=>{
  const r=await query('SELECT user_id FROM wallet_topups WHERE reference=$1',[req.params.reference]);
  if(!r.rows.length || r.rows[0].user_id!==req.user.id)throw bad('Top-up not found.',404);
  res.json(await settleWalletTopup(req.params.reference));
}));
app.post('/api/wallet/pay-hosting',auth,asyncRoute(async(req,res)=>{
  const orderId=String(req.body?.order_id||'');
  if(!/^[0-9a-f-]{36}$/i.test(orderId))throw bad('Select a valid hosting order.');
  if(req.body?.confirm!==true)throw bad('Please confirm the wallet payment.');
  const c=await pool.connect();let success=false;
  try {
    await c.query('BEGIN');
    const r=await c.query('SELECT * FROM orders WHERE id=$1 AND user_id=$2 FOR UPDATE',[orderId,req.user.id]);
    if(!r.rows.length)throw bad('Hosting order not found.',404);
    const o=r.rows[0];
    if(o.status!=='pending_payment')throw bad('Order is not awaiting payment.',409);
    if(!Number.isSafeInteger(o.amount_usd_cents)||o.amount_usd_cents<100)throw bad('Invalid order amount.',409);
    if(!whm.whmReady()||!whm.packageName(o.plan_id))throw bad('The hosting supplier is not ready to activate this order.',503);
    // Prevent simultaneous or late crypto invoices from double-paying the same order.
    const invoices=await c.query('SELECT id FROM payments WHERE order_id=$1 AND provider=$2 LIMIT 1',[o.id,'nowpayments']);
    if(invoices.rows.length)throw bad('A crypto invoice exists for this order. Contact support before using your balance.',409);
    const balance=await c.query(`UPDATE wallet_accounts SET balance_cents=balance_cents-$2,updated_at=now()
      WHERE user_id=$1 AND balance_cents >= $2 RETURNING balance_cents`,[req.user.id,o.amount_usd_cents]);
    if(!balance.rows.length)throw bad('Insufficient HostNova balance. Add funds first.',409);
    await c.query(`INSERT INTO wallet_ledger(id,user_id,kind,delta_cents,order_id,note)
      VALUES($1,$2,'hosting_purchase',$3,$4,$5)`,[crypto.randomUUID(),req.user.id,-o.amount_usd_cents,o.id,'Hosting '+o.domain]);
    await c.query("UPDATE orders SET status='paid',provision_status='pending',paid_at=now() WHERE id=$1",[o.id]);
    await c.query('COMMIT');success=true;
    res.json({status:'paid',balance_cents:Number(balance.rows[0].balance_cents),order_id:o.id});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(success && whm.whmReady())void attemptProvision(orderId).catch(e=>console.error('Wallet-funded provisioning:',errorMessage(e)));
}));

function showPayment(p) {
  return {reference:p.reference, status:p.status, provider_status:p.provider_status,
    amount_usd_cents:p.amount_usd_cents, pay_currency:p.pay_currency,
    pay_amount:p.pay_amount, pay_address:p.pay_address, payment_network:p.payment_network,
    payin_extra_id:p.payin_extra_id, kind:p.kind, created_at:p.created_at};
}
async function createCryptoOrderPayment(o, kind, period) {
  if(!nowpay.isReady())throw bad('Cryptocurrency checkout is not configured.',503);
  if(!Number.isSafeInteger(Number(o.amount_usd_cents)) || Number(o.amount_usd_cents)<100)throw bad('Invalid USD order amount.',409);
  if(!whm.whmReady() || !whm.packageName(o.plan_id))throw bad('Hosting provider is not configured for paid orders.',503);
  const coin=nowpay.findCoin(o.pay_currency);
  if(!coin)throw bad('Select a supported cryptocurrency and network.');
  // Reserve a payment invoice under the same order row lock used by wallet spending.
  // This prevents a crypto invoice being created after the same order is paid by credit.
  const c=await pool.connect();
  let existingInvoice=null;
  let reference=null, id=null;
  try {
    await c.query('BEGIN');
    const orderLock=await c.query('SELECT status FROM orders WHERE id=$1 FOR UPDATE',[o.id]);
    if(!orderLock.rows.length || (kind==='purchase' && orderLock.rows[0].status!=='pending_payment') ||
       (kind==='renewal' && orderLock.rows[0].status!=='active'))
      throw bad('The order is already paid or no longer eligible for this invoice.',409);
    const prior=await c.query(`SELECT * FROM payments WHERE order_id=$1 AND kind=$2 AND status='initiated' AND provider='nowpayments'
      ORDER BY created_at DESC LIMIT 1`,[o.id,kind]);
    if(prior.rows.length){
      existingInvoice=prior.rows[0];
      if(!existingInvoice.provider_payment_id)throw bad('A payment is being prepared. Refresh in a moment.',409);
    } else {
      reference='HN-'+crypto.randomBytes(14).toString('hex');
      id=crypto.randomUUID();
      await c.query(`INSERT INTO payments(id,order_id,reference,amount_kobo,amount_usd_cents,kind,billing_period,provider,pay_currency,payment_network)
        VALUES($1,$2,$3,0,$4,$5,$6,'nowpayments',$7,$8)`,[id,o.id,reference,o.amount_usd_cents,kind,period,coin.id,coin.network]);
    }
    await c.query('COMMIT');
  } catch(e) {
    await c.query('ROLLBACK').catch(()=>{});
    if(e.code==='23505')throw bad('Payment is already being prepared.',409);
    throw e;
  } finally {c.release();}
  if(existingInvoice)return showPayment(existingInvoice);
  try {
    const payment=await nowpay.api('/payment',{method:'POST',body:{
      price_amount: o.amount_usd_cents/100, price_currency:'usd', pay_currency:coin.id,
      ipn_callback_url:`${APP_URL}/api/crypto/webhook`,order_id:reference,
      order_description:`HostNova ${kind==='renewal'?'renewal':'hosting'} ${o.domain}`,
      is_fixed_rate:true
    }});
    if(!payment.payment_id || !payment.pay_address || !payment.pay_amount || String(payment.pay_currency).toLowerCase()!==coin.id)
      throw bad('Provider did not return valid payment details. Contact support.',502);
    await query(`UPDATE payments SET provider_payment_id=$2,pay_address=$3,pay_amount=$4,provider_status=$5,payin_extra_id=$6
      WHERE id=$1`,[id,String(payment.payment_id),String(payment.pay_address),String(payment.pay_amount),String(payment.payment_status||'waiting'),payment.payin_extra_id==null?null:String(payment.payin_extra_id)]);
    const out=await query('SELECT * FROM payments WHERE id=$1',[id]);return showPayment(out.rows[0]);
  } catch(e){
    // A timed-out provider request might have created a payment. Do not retry automatically.
    await query("UPDATE payments SET status='needs_review',provider_status='creation_uncertain' WHERE id=$1",[id]);
    throw e;
  }
}
app.post('/api/orders/:id/pay',auth,asyncRoute(async(req,res)=>{
  if(process.env.ENABLE_LEGACY_HOSTING_CHECKOUT!=='true')throw bad('Use the cPanel Hosting page for monthly service invoices.',409);
  const r=await query('SELECT o.* FROM orders o WHERE o.id=$1 AND o.user_id=$2', [req.params.id,req.user.id]);
  if(!r.rows.length)throw bad('Order not found.',404);const o=r.rows[0];
  if(o.status!=='pending_payment')throw bad('Order is already paid or being handled.',409);
  res.json(await createCryptoOrderPayment({...o,pay_currency:req.body?.coin},'purchase',o.billing_period));
}));
app.post('/api/orders/:id/renew',auth,asyncRoute(async(req,res)=>{
  if(process.env.ENABLE_LEGACY_HOSTING_CHECKOUT!=='true')throw bad('Use the cPanel Hosting page for monthly service invoices.',409);
  const result=await query(`SELECT o.id,o.domain,o.plan_id,o.billing_period,o.status,o.expires_at,
    p.price_month_cents,p.price_year_cents FROM orders o JOIN plans p ON p.id=o.plan_id
    WHERE o.id=$1 AND o.user_id=$2`,[req.params.id,req.user.id]);
  if(!result.rows.length)throw bad('Service not found.',404);const o=result.rows[0];
  if(o.status!=='active'||!o.expires_at)throw bad('This service cannot be renewed yet.',409);
  const cents=koboPrice(o.price_month_cents,o.price_year_cents,o.billing_period);
  res.json(await createCryptoOrderPayment({...o,amount_usd_cents:cents,pay_currency:req.body?.coin},'renewal',o.billing_period));
}));
app.get('/api/payments/:reference',auth,asyncRoute(async(req,res)=>{
  const rows=await query(`SELECT p.*,o.user_id FROM payments p JOIN orders o ON o.id=p.order_id
    WHERE p.reference=$1 AND p.provider='nowpayments'`,[req.params.reference]);
  if(!rows.rows.length||rows.rows[0].user_id!==req.user.id)throw bad('Payment not found.',404);
  res.json({payment:showPayment(rows.rows[0])});
}));
app.get('/api/billing/payments',auth,asyncRoute(async(req,res)=>{
  const rows=await query(`SELECT py.id,py.order_id,py.reference,py.kind,py.billing_period,py.status,py.amount_usd_cents,py.pay_currency,py.pay_amount,py.payment_network,
    py.paid_at,py.applied_at,o.domain,p.name plan_name FROM payments py JOIN orders o ON o.id=py.order_id
    JOIN plans p ON o.plan_id=p.id WHERE o.user_id=$1 AND py.provider='nowpayments' ORDER BY py.created_at DESC LIMIT 100`,[req.user.id]);
  res.json({payments:rows.rows});
}));
function safeHtml(text){return String(text??'').replace(/[&<>"']/g,x=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[x]));}
app.get('/receipts/:id',auth,asyncRoute(async(req,res)=>{
  const result=await query(`SELECT py.*,o.domain,o.billing_period order_period,u.name,u.email,p.name plan_name
    FROM payments py JOIN orders o ON o.id=py.order_id JOIN users u ON u.id=o.user_id
    JOIN plans p ON p.id=o.plan_id WHERE py.id=$1 AND o.user_id=$2 AND py.status='success' AND py.provider='nowpayments'`,[req.params.id,req.user.id]);
  if(!result.rows.length)throw bad('Paid receipt not found.',404);
  const r=result.rows[0];const amount=(r.amount_usd_cents/100).toLocaleString('en-US',{minimumFractionDigits:2});
  res.type('html').send(`<!doctype html><html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HostNova receipt</title><style>body{font:16px system-ui,sans-serif;background:#f4f7fb;color:#172a42;padding:26px}main{max-width:650px;margin:auto;padding:38px;background:white;border:1px solid #dde5ef;border-radius:16px}h1{color:#206cde;margin-bottom:4px}dl div{display:flex;justify-content:space-between;gap:25px;border-bottom:1px solid #e6edf4;padding:15px 0}dt{color:#53657b}dd{margin:0;text-align:right;overflow-wrap:anywhere}button{margin-top:26px;background:#1858bf;color:white;border:0;border-radius:8px;padding:13px 20px;cursor:pointer}@media print{body{padding:0;background:white}main{border:0}button{display:none}}</style></head><body><main><h1>✦ HostNova</h1><p>Hosting payment receipt — ${r.kind==='renewal'?'Renewal':'New hosting'}</p><hr><dl><div><dt>Customer</dt><dd>${safeHtml(r.name)}</dd></div><div><dt>Email</dt><dd>${safeHtml(r.email)}</dd></div><div><dt>Domain</dt><dd>${safeHtml(r.domain)}</dd></div><div><dt>Plan</dt><dd>${safeHtml(r.plan_name)}</dd></div><div><dt>Billing cycle</dt><dd>${safeHtml(r.billing_period||r.order_period)}</dd></div><div><dt>Payment date</dt><dd>${safeHtml(new Date(r.paid_at).toLocaleDateString('en-NG',{year:'numeric',month:'long',day:'numeric'}))}</dd></div><div><dt>Payment reference</dt><dd>${safeHtml(r.reference)}</dd></div><div><dt>Status</dt><dd>Verified payment${r.kind==='renewal'&&!r.applied_at?' — contact support about service update':''}</dd></div><div><dt>Total received</dt><dd><strong>$${amount} USD</strong></dd></div></dl><p>This confirms cryptocurrency payment received using ${safeHtml(r.pay_currency||'crypto')} (${safeHtml(r.pay_amount||'')} coins). It does not by itself confirm hosting activation or domain registration.</p><p><strong>Save or print:</strong> use your browser’s Print command (Ctrl+P, or the Print menu on mobile).</p></main></body></html>`);
}));

async function settlePayment(reference) {
  if(!/^HN-[a-f0-9]{28}$/.test(reference))throw bad('Invalid payment reference.');
  const rows=await query(`SELECT * FROM payments WHERE reference=$1 AND provider='nowpayments'`,[reference]);
  if(!rows.rows.length)throw bad('Payment not found.',404);
  const p=rows.rows[0];
  if(p.status==='success')return {status:'success',already_verified:true,kind:p.kind,applied:!!p.applied_at||p.kind==='purchase'};
  if(p.status==='needs_review'||p.status==='failed')return {status:'needs_review',kind:p.kind,applied:false};
  if(!p.provider_payment_id)throw bad('Payment needs manual review.',409);
  const remote=await nowpay.api('/payment/'+encodeURIComponent(p.provider_payment_id));
  if(String(remote.payment_id)!==p.provider_payment_id || remote.order_id!==p.reference ||
     String(remote.pay_currency).toLowerCase()!==p.pay_currency || String(remote.price_currency).toLowerCase()!=='usd' ||
     Math.round(Number(remote.price_amount)*100)!==Number(p.amount_usd_cents)) {
    throw bad('Payment reference, currency or amount failed verification. Contact support.',409);
  }
  const remoteStatus=String(remote.payment_status||'unknown').toLowerCase();
  if(remoteStatus!=='finished'){
    await query(`UPDATE payments SET provider_status=$2,status=CASE WHEN $2 IN ('expired','failed','refunded') THEN 'needs_review' ELSE status END WHERE id=$1 AND status<>'success'`,[p.id,remoteStatus]);
    return {status:remoteStatus,kind:p.kind,applied:false};
  }
  let newlyPaid=false,applied=false;
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const locked=await c.query('SELECT * FROM payments WHERE id=$1 FOR UPDATE',[p.id]);
    const payment=locked.rows[0];
    if(payment.status==='success'){applied=!!payment.applied_at || payment.kind==='purchase';}
    else {
      const orders=await c.query('SELECT * FROM orders WHERE id=$1 FOR UPDATE',[payment.order_id]);
      const order=orders.rows[0];
      if(!order)throw bad('Order not found.',409);
      if(payment.kind==='renewal'){
        if(order.status==='active'){
          const r=await c.query(`UPDATE orders SET expires_at=GREATEST(COALESCE(expires_at,now()),now())+
            CASE WHEN $2='yearly' THEN interval '1 year' ELSE interval '1 month' END
            WHERE id=$1 AND status='active' RETURNING id`,[order.id,payment.billing_period]);
          applied=r.rows.length>0;
        }
      }else if(order.status==='pending_payment'){
        await c.query("UPDATE orders SET status='paid',provision_status='pending',paid_at=now() WHERE id=$1",[order.id]);
        newlyPaid=true;applied=true;
      }else applied=true;
      await c.query("UPDATE payments SET status='success',provider_status='finished',paid_at=now(),applied_at=CASE WHEN $2 THEN now() ELSE NULL END WHERE id=$1",[payment.id,applied]);
    }
    await c.query('COMMIT');
  } catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(newlyPaid && whm.whmReady())void attemptProvision(p.order_id).catch(e=>console.error('Provision failed:',errorMessage(e)));
  return {status:'success',kind:p.kind,applied,newly_paid:newlyPaid};
}
app.post('/api/payments/:reference/verify',auth,asyncRoute(async(req,res)=>{
  const found=await query(`SELECT o.user_id FROM payments p JOIN orders o ON o.id=p.order_id
    WHERE p.reference=$1 AND p.provider='nowpayments'`,[req.params.reference]);
  if(!found.rows.length||found.rows[0].user_id!==req.user.id)throw bad('Payment not found.',404);
  res.json(await settlePayment(req.params.reference));
}));
// OxaPay signs the RAW webhook JSON with HMAC-SHA512 using the Merchant API Key.
// Signed callbacks are only hints: reconciliation independently queries OxaPay.
app.post('/api/oxapay/webhook',asyncRoute(async(req,res)=>{
 if(!oxapay.checkSignature(req.rawBody,req.get('hmac')))return res.status(401).send('Invalid OxaPay signature');
 if(String(req.body?.type||'').toLowerCase()!=='invoice')return res.status(200).send('ok');
 const reference=String(req.body?.order_id||'');
 res.status(200).send('ok');
 if(!/^HND-[a-f0-9]{28}$/.test(reference))return;
 setImmediate(()=>void (async()=>{
   const r=await query('SELECT id,status,payment_provider,payment_status,domain FROM domain_orders WHERE reference=$1',[reference]);
   if(!r.rows.length||r.rows[0].payment_provider!=='oxapay')return;
   if(r.rows[0].status==='failed'&&r.rows[0].payment_status==='admin_review_no_provider_record'){
     await query(`UPDATE domain_orders SET status='late_payment_review',payment_status='late_provider_event_review',
       provider_error='OxaPay callback after manual invoice release; investigate possible funds',updated_at=now() WHERE id=$1`,[r.rows[0].id]);
     notifyAdminTelegram('domain_payment_review',{ref:reference,domain:r.rows[0].domain,status:'OxaPay event after release'});
     return;
   }
   await reconcileDomainOrder(reference);
 })().catch(()=>console.warn('OxaPay domain reconciliation requires retry')));
}));
app.post('/api/crypto/webhook',asyncRoute(async(req,res)=>{
  if(!nowpay.checkSignature(req.body,req.get('x-nowpayments-sig')||''))return res.status(401).send('Invalid signature');
  const reference=String(req.body?.order_id||'');
  // The signed event is only a hint. Payment details are retrieved directly from the provider.
  res.status(200).send('ok');
  if(/^HN-[a-f0-9]{28}$/.test(reference))void settlePayment(reference).catch(e=>console.error('Crypto webhook reconciliation:',errorMessage(e)));
  else if(/^HNW-[a-f0-9]{28}$/.test(reference))void settleWalletTopup(reference).catch(e=>console.error('Wallet topup webhook reconciliation:',errorMessage(e)));
  else if(/^HND-[a-f0-9]{28}$/.test(reference))void (async()=>{
    const released=await query(`UPDATE domain_orders SET status='late_payment_review',payment_status='late_provider_event_review',
      provider_error='A signed provider event arrived after an admin reviewed the missing-payment-ID attempt; independently investigate NOWPayments and potential refunds',updated_at=now()
      WHERE reference=$1 AND status='failed' AND payment_status='admin_review_no_provider_record' RETURNING domain`,[reference]);
    if(released.rows.length){
      notifyAdminTelegram('domain_payment_review',{ref:reference,domain:released.rows[0].domain,status:'Provider event after manual invoice release — investigate'});
      return;
    }
    await reconcileDomainOrder(reference);
  })().catch(e=>console.error('Domain webhook:',errorMessage(e)));
  // cPanel is direct-wallet/manual-verification only: NOWPayments webhooks cannot settle these invoices.
}));

async function attemptProvision(orderId){
  if(!whm.whmReady())return {message:'WHM is not configured; order remains paid and pending setup.'};
  const c=await pool.connect();let order;
  try{
    await c.query('BEGIN');
    const r=await c.query('SELECT o.*,u.email FROM orders o JOIN users u ON u.id=o.user_id WHERE o.id=$1 FOR UPDATE',[orderId]);
    if(!r.rows.length)throw bad('Order not found.',404);
    order=r.rows[0];
    if(order.status!=='paid' || order.provision_status!=='pending') {await c.query('COMMIT');return {message:'Provisioning unavailable in current state.'};}
    if(!whm.packageName(order.plan_id)) {await c.query('COMMIT');return {message:'WHM package mapping missing; add it in environment settings.'};}
    const username=order.cpanel_username || makeUsername(order.domain,order.id);
    await c.query("UPDATE orders SET provision_status='processing', cpanel_username=$2, provision_error=NULL WHERE id=$1",[orderId,username]);
    order.cpanel_username=username;
    await c.query('COMMIT');
  } catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;} finally{c.release();}
  try {
    await whm.createAccount({username:order.cpanel_username,domain:order.domain,email:order.email,planSlug:order.plan_id});
    await query("UPDATE orders SET status='active',provision_status='active',activated_at=now(),expires_at=CASE WHEN billing_period='yearly' THEN now()+interval '1 year' ELSE now()+interval '1 month' END WHERE id=$1 AND provision_status='processing'",[orderId]);
    return {message:'Account successfully provisioned.'};
  }catch(e){
    // An interrupted/failed call MAY have created the remote account. Do not silently retry.
    await query("UPDATE orders SET provision_status='needs_review',provision_error=$2 WHERE id=$1 AND provision_status='processing'",[orderId,errorMessage(e)]);
    return {message:'Requires admin review. Check WHM before retrying.'};
  }
}
app.post('/api/orders/:id/cpanel',auth,asyncRoute(async(req,res)=>{
  const r=await query("SELECT * FROM orders WHERE id=$1 AND user_id=$2 AND status='active' AND provision_status='active'",[req.params.id,req.user.id]);
  if(!r.rows.length)throw bad('cPanel access becomes available after activation.',409);
  if(!whm.whmReady())throw bad('cPanel single sign-on is not configured. Contact support.',503);
  const url=await whm.createCpanelSession(r.rows[0].cpanel_username);
  res.json({url});
}));
// User-saved domains are self-reported; no DNS or ownership validation is implied.
app.get('/api/domains/owned',auth,asyncRoute(async(req,res)=>{
  const r=await query('SELECT id,domain,created_at FROM user_domains WHERE user_id=$1 ORDER BY created_at DESC',[req.user.id]);res.json({domains:r.rows});
}));
app.post('/api/domains/owned',auth,asyncRoute(async(req,res)=>{
  const domain=String(req.body?.domain||'').trim().toLowerCase();
  if(!validDomain(domain))throw bad('Enter a valid domain name.');
  const id=crypto.randomUUID();
  try{await query('INSERT INTO user_domains(id,user_id,domain) VALUES($1,$2,$3)',[id,req.user.id,domain]);}
  catch(e){if(e.code==='23505')throw bad('You already saved this domain.',409);throw e;}
  res.status(201).json({domain:{id,domain,ownership_verified:false}});
}));
app.delete('/api/domains/owned/:id',auth,asyncRoute(async(req,res)=>{
  const r=await query('DELETE FROM user_domains WHERE id=$1 AND user_id=$2 RETURNING id',[req.params.id,req.user.id]);
  if(!r.rows.length)throw bad('Saved domain not found.',404);
  res.json({ok:true});
}));
app.get('/api/domains/requests',auth,asyncRoute(async(req,res)=>{
  const r=await query('SELECT * FROM domain_requests WHERE user_id=$1 ORDER BY created_at DESC',[req.user.id]);res.json({requests:r.rows});
}));
app.post('/api/domains/requests',auth,asyncRoute(async(req,res)=>{
  const domain=String(req.body?.domain||'').trim().toLowerCase();const note=String(req.body?.note||'').trim().slice(0,500);
  if(!validDomain(domain))throw bad('Enter a valid domain, e.g. mybrand.ng.');
  const id=crypto.randomUUID();await query('INSERT INTO domain_requests(id,user_id,domain,note) VALUES($1,$2,$3,$4)',[id,req.user.id,domain,note]);
  notifyAdminTelegram('domain_enquiry',{ref:id,domain,customer:req.user.name});
  res.status(201).json({request:{id,domain,status:'new'}});
}));
// Customer support tickets and admin inbox. All reads check ownership or admin role.
app.get('/api/tickets',auth,asyncRoute(async(req,res)=>{
  const adminUser=req.user.role==='admin';
  const r=await query(`SELECT t.*,u.name customer_name,u.email customer_email,o.domain order_domain
    FROM tickets t JOIN users u ON u.id=t.user_id LEFT JOIN orders o ON o.id=t.order_id
    ${adminUser?'':'WHERE t.user_id=$1'} ORDER BY t.updated_at DESC LIMIT 100`,adminUser?[]:[req.user.id]);
  res.json({tickets:r.rows});
}));
app.post('/api/tickets',auth,asyncRoute(async(req,res)=>{
  const subject=cleanSubject(req.body?.subject),body=cleanMessage(req.body?.body);
  const category=req.body?.category;const orderId=req.body?.order_id||null;
  if(!validSubject(subject)||!validMessage(body)||!validCategory(category))throw bad('Enter a subject (5–120 characters), a message (10–4000 characters) and a category.');
  if(orderId){const owned=await query('SELECT id FROM orders WHERE id=$1 AND user_id=$2',[orderId,req.user.id]);if(!owned.rows.length)throw bad('Hosting service not found.',404);}
  const id=crypto.randomUUID(),mid=crypto.randomUUID();const c=await pool.connect();
  try{await c.query('BEGIN');await c.query('INSERT INTO tickets(id,user_id,order_id,subject,category) VALUES($1,$2,$3,$4,$5)',[id,req.user.id,orderId,subject,category]);await c.query('INSERT INTO ticket_messages(id,ticket_id,author_id,body) VALUES($1,$2,$3,$4)',[mid,id,req.user.id,body]);await c.query('COMMIT');}
  catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  telegramSupport.notifyTicket(id,subject,'new');
  notifyAdminTelegram('support_new',{ref:id,customer:req.user.name});
  res.status(201).json({ticket:{id,status:'open'}});
}));
app.get('/api/tickets/:id',auth,asyncRoute(async(req,res)=>{
  const r=await query('SELECT * FROM tickets WHERE id=$1',[req.params.id]);
  if(!r.rows.length||(r.rows[0].user_id!==req.user.id&&req.user.role!=='admin'))throw bad('Ticket not found.',404);
  const messages=await query('SELECT m.id,m.body,m.created_at,u.name author_name,u.role author_role FROM ticket_messages m JOIN users u ON u.id=m.author_id WHERE m.ticket_id=$1 ORDER BY m.created_at ASC',[req.params.id]);
  res.json({ticket:r.rows[0],messages:messages.rows});
}));
app.post('/api/tickets/:id/reply',auth,asyncRoute(async(req,res)=>{
  const body=cleanMessage(req.body?.body);if(!validMessage(body))throw bad('Write a message between 10 and 4000 characters.');
  const c=await pool.connect();
  try{
    await c.query('BEGIN');const r=await c.query('SELECT * FROM tickets WHERE id=$1 FOR UPDATE',[req.params.id]);
    if(!r.rows.length||(r.rows[0].user_id!==req.user.id&&req.user.role!=='admin'))throw bad('Ticket not found.',404);
    if(r.rows[0].status==='closed')throw bad('This ticket is closed. Please open a new ticket.',409);
    await c.query('INSERT INTO ticket_messages(id,ticket_id,author_id,body) VALUES($1,$2,$3,$4)',[crypto.randomUUID(),req.params.id,req.user.id,body]);
    await c.query('UPDATE tickets SET status=$2,updated_at=now() WHERE id=$1',[req.params.id,req.user.role==='admin'?'waiting_for_customer':'open']);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(req.user.role!=='admin'){const ref=await query('SELECT subject FROM tickets WHERE id=$1',[req.params.id]);if(ref.rows.length){telegramSupport.notifyTicket(req.params.id,ref.rows[0].subject,'customer_reply');notifyAdminTelegram('support_reply',{ref:req.params.id,customer:req.user.name});}}
  res.status(201).json({ok:true});
}));
app.patch('/api/admin/tickets/:id',auth,admin,asyncRoute(async(req,res)=>{
  if(!['open','waiting_for_customer','resolved','closed'].includes(req.body?.status))throw bad('Invalid ticket status.');
  const r=await query('UPDATE tickets SET status=$2,updated_at=now() WHERE id=$1 RETURNING id',[req.params.id,req.body.status]);
  if(!r.rows.length)throw bad('Ticket not found.',404);res.json({ok:true});
}));
// Dynadot domain sales: separate from direct-pay cPanel invoices.
const domainOrderLimit = rateLimit({windowMs:15*60*1000,limit:8,standardHeaders:'draft-7',legacyHeaders:false});
function publicDomainOrder(r){const x={...r};delete x.registrant;delete x.supplier_cost_cents;delete x.provider_error;delete x.registrant_place_id;delete x.registrant_address_verified;return x;}
const domainInvoiceExpired=(o)=>o.expires_at&&new Date(o.expires_at).getTime()<=Date.now();
function safeProviderBalanceError(error){
 const status=Number(error?.httpStatus||error?.status||0);
 const reason=String(error?.reason||'');
 // Readable categories only. Never send a URL, secret, raw provider message,
 // API query string or stack trace to the administrator's browser.
 if(error?.name==='DynadotApiError'){
   if(status===401)return 'Dynadot rejected the API key (HTTP 401). Check the production key and API permissions. [API_KEY_REJECTED]';
   if(status===403||reason==='LEGACY_IP_NOT_AUTHORIZED')return 'Dynadot denied the signed REST v2 account information request (HTTP 403). Check account API permissions. [REST_ACCESS_RESTRICTED]';
   if(status===429||reason==='RATE_LIMITED')return 'Dynadot is rate-limiting the API. [RATE_LIMITED]';
   if(reason==='API_KEY_REJECTED')return 'Dynadot rejected the account information API credentials. [API_KEY_REJECTED]';
   if(reason==='ACCOUNT_PERMISSION_DENIED')return 'Dynadot account permissions or locks blocked the balance check. [ACCOUNT_PERMISSION_DENIED]';
   if(reason==='SECRET_KEY_NOT_CONFIGURED')return 'Dynadot REST v2 account info requires DYNADOT_SECRET_KEY in Render. [REST_SIGNATURE_KEY_MISSING]';
   if(reason==='USD_BALANCE_NOT_RETURNED')return 'Dynadot REST account information did not contain a verifiable USD balance. [USD_BALANCE_NOT_RETURNED]';
   if(reason==='INVALID_BALANCE_RESPONSE'||reason==='INVALID_RESPONSE'||reason==='INVALID_JSON')return 'Dynadot returned an unexpected balance response format. [INVALID_BALANCE_RESPONSE]';
   if(reason==='CONNECTION_TIMEOUT'||reason==='NETWORK_FAILURE'||status>=500)return 'HostNova could not complete the Dynadot request because of a connection or provider error. [NETWORK_OR_PROVIDER_ERROR]';
   return 'Dynadot did not complete the signed REST v2 balance request. Check API permissions and Render logs. [REST_BALANCE_ERROR]';
 }
 if(status===401||status===403)return 'API credentials or permissions do not allow balance retrieval.';
 if(status===429)return 'Provider rate limit reached. Try refreshing later.';
 return 'Balance unavailable. Check provider configuration or dashboard.';
}
const balanceLimiter=rateLimit({windowMs:60000,limit:12,standardHeaders:'draft-7',legacyHeaders:false});
app.get('/api/admin/provider-balances',auth,admin,balanceLimiter,asyncRoute(async(req,res)=>{
 const [d,n]=await Promise.allSettled([
   dynadot.configured()?dynadot.accountBalance():Promise.reject(new Error('Not configured')),
   nowpay.isReady()?nowpay.merchantBalance():Promise.reject(new Error('Not configured'))
 ]);
 const limitRaw=Number(await platformSetting('dynadot_low_balance_usd','50'));
 const limit=Number.isFinite(limitRaw)&&limitRaw>=0&&limitRaw<=100000?limitRaw:50;
 res.set('Cache-Control','no-store').json({checked_at:new Date().toISOString(),
   dynadot:d.status==='fulfilled'?{available:true,...d.value,low:d.value.available_cents < Math.round(limit*100)}:{available:false,error:safeProviderBalanceError(d.reason)},
   nowpayments:n.status==='fulfilled'?{available:true,custody_balances:n.value}:{available:false,error:safeProviderBalanceError(n.reason)},
   low_balance_usd:limit,
   note:'Dynadot shows real USD account credit. NOWPayments shows only merchant custody balances if the feature is available; it does NOT show payments already forwarded to your external crypto wallets. No automatic transfer between providers.'});
}));
app.patch('/api/admin/provider-balance-settings',auth,admin,asyncRoute(async(req,res)=>{
 const limit=Number(req.body?.low_balance_usd);
 if(!Number.isFinite(limit)||limit<0||limit>100000||Math.round(limit*100)!==limit*100)throw bad('Enter a valid alert threshold in USD (0 to 100,000).');
 await query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES('dynadot_low_balance_usd',$1,now())
   ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[String(limit)]);
 res.json({ok:true,low_balance_usd:limit});
}));
// Owner-only read-only launch diagnostic. It never creates provider invoices,
// moves cryptocurrency or submits a registrar registration charge. Do not send
// provider API keys or raw request URLs to the customer/browser.
app.get('/api/admin/domain-setup/preflight',auth,admin,balanceLimiter,asyncRoute(async(req,res)=>{
  await refreshDomainCheckoutFlag();
  const config={
    published_https:APP_URL.startsWith('https://'),
    production:process.env.NODE_ENV==='production',
    database:dbReady,
    dynadot_live:dynadot.mode()==='live',
    dynadot_key:dynadot.configured(),
    dynadot_secret:!!process.env.DYNADOT_SECRET_KEY,
    domain_payment_provider:domainGateway(),
    domain_gateway_key:domainGatewayReady(),
    nowpayments_key:!!process.env.NOWPAYMENTS_API_KEY,
    nowpayments_ipn_secret:!!process.env.NOWPAYMENTS_IPN_SECRET,
    verified_email_config:emailOtpReady(),
    domain_orders_flag:process.env.ENABLE_DOMAIN_ORDERS==='true',
    domain_registration_flag:process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true',
    checkout_admin_switch:domainCheckoutOn
  };
  let credit={ok:false,reason:'Dynadot API key or live mode is missing.'};
  if(config.dynadot_live && config.dynadot_key){
    try{credit={ok:true,...await dynadot.accountBalance()};}
    catch(e){console.warn('HostNova Dynadot balance check:',{reason:e?.reason||'UNCLASSIFIED',httpStatus:e?.httpStatus||0});credit={ok:false,reason:safeProviderBalanceError(e)};}
  }
  const configReady=['published_https','production','database','dynadot_live','dynadot_key',
    'dynadot_secret','domain_gateway_key','verified_email_config',
    'domain_orders_flag','domain_registration_flag'].every(k=>config[k]);
  res.set('Cache-Control','private, no-store').json({
    checked_at:new Date().toISOString(), config,credit,
    ready_to_take_new_orders:configReady&&credit.ok&&credit.available_cents>0&&domainCheckoutOn,
    notes:[
      'The Dynadot balance check is live and read-only. A zero balance is different from an API error.',
      'Payment gateway key check shows configuration presence only, not proof of a real settled invoice. OxaPay Merchant API Key is server-side only.',
      'This test does not generate invoices or register domains. The first real test will charge actual cryptocurrency and registrar account credit.',
      'Verify accepted coins and settlement destination in your selected gateway account before selling domains.'
    ]
  });
}));
app.get('/api/admin/dynadot/diagnostics',auth,admin,domainOrderLimit,asyncRoute(async(req,res)=>{
  if(!dynadot.configured())return res.status(503).json({error:'Dynadot API key not configured. Go to Dynadot Tools → API.'});
  const domain=String(req.query.domain||'hostnovasample.com').trim().toLowerCase();
  if(!validDomain(domain))throw bad('Enter a standard domain name.');
  const result=await dynadot.search([domain]);
  res.set('Cache-Control','no-store').json({mode:dynadot.mode(),result:result[0],live_sales_enabled:dynadot.enabledToSell(),notice:'Sandbox quotes are not purchasable. Do not disclose your API key.'});
}));
// Printable customer invoice / receipt. Never expose another customer's payment details.
app.get('/domain-receipts/:id',auth,asyncRoute(async(req,res)=>{
 const match=await query(`SELECT domain,price_cents,status,reference,payment_provider,payment_url,pay_currency,network,pay_amount,pay_address,payment_status,created_at,registered_at,expires_at FROM domain_orders WHERE id=$1 AND user_id=$2`,[req.params.id,req.user.id]);
 if(!match.rows.length)throw bad('Invoice not found.',404);
 const x=match.rows[0];const escape=value=>String(value??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
 const paid=['paid','registering','registered','needs_review'].includes(x.status)&&x.payment_status==='finished';const payable=x.status==='awaiting_payment'&&!['expired','failed','refunded'].includes(x.payment_status)&&(!x.expires_at||new Date(x.expires_at)>new Date());
 const html=`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>HostNova Invoice</title><style>body{font:16px system-ui;margin:6vw;max-width:780px;color:#14213c}header{display:flex;justify-content:space-between}h1{font-size:25px}section{border:1px solid #dae1eb;padding:22px;border-radius:12px;margin-top:25px}dt{color:#63718b;margin-top:13px}dd{margin:2px 0;font-weight:600;overflow-wrap:anywhere}button{padding:10px 16px;border:0;background:#176ae5;color:white;border-radius:8px}@media print{button{display:none}}</style></head><body><header><strong>HOSTNOVA · hostnova.world</strong><button onclick="print()">Print / Save PDF</button></header><h1>${paid?'Domain payment receipt':'Domain registration invoice'}</h1><section><dl><dt>Invoice reference</dt><dd>${escape(x.reference)}</dd><dt>Customer</dt><dd>${escape(req.user.email)}</dd><dt>Domain</dt><dd>${escape(x.domain)}</dd><dt>USD total</dt><dd>$${(x.price_cents/100).toFixed(2)}</dd><dt>Payment status</dt><dd>${escape(x.payment_status||'Awaiting payment')}</dd><dt>Registration status</dt><dd>${escape(x.status)}</dd><dt>Issued</dt><dd>${escape(new Date(x.created_at).toISOString().slice(0,10))}</dd><dt>Coin and network</dt><dd>${escape(x.pay_currency)} · ${escape(x.network)}</dd>${payable?`<dt>Pay amount</dt><dd>${escape(x.pay_amount)}</dd>${x.payment_provider==='oxapay'?`<dt>Payment gateway</dt><dd>OxaPay secure checkout</dd><dt>Pay online</dt><dd><a href=\"${escape(x.payment_url||'')}\" rel=\"noopener noreferrer\">Open OxaPay payment page</a></dd>`:`<dt>Deposit address</dt><dd>${escape(x.pay_address)}</dd>`}`:'<dt>Payment instructions</dt><dd>Expired or closed. Do not pay this invoice. If you sent funds, contact HostNova support.</dd>'}</dl></section><p>Payment confirmation is not proof of successful domain registration. Domain status is confirmed separately by Dynadot.</p></body></html>`;
 res.set('Cache-Control','private, no-store').type('html').send(html);
}));
// The QR is created locally, not by a third-party QR service.
// Legacy NOWPayments invoices use wallet QR; OxaPay uses its secure hosted payment URL.
app.get('/api/domain-orders/:id/qr.svg',auth,asyncRoute(async(req,res)=>{
 const r=await query(`SELECT pay_address FROM domain_orders WHERE id=$1 AND user_id=$2
   AND payment_provider='nowpayments' AND payment_id IS NOT NULL AND pay_address IS NOT NULL AND status='awaiting_payment'
   AND (expires_at IS NULL OR expires_at>now()) AND COALESCE(payment_status,'waiting') NOT IN ('expired','failed','refunded')`,[req.params.id,req.user.id]);
 if(!r.rows.length)throw bad('Domain invoice payment QR is unavailable.',404);
 let svg;try{svg=walletQrSvg(r.rows[0].pay_address);}catch{throw bad('Unable to generate wallet QR. Use the text address instead.',422);}
 res.set({'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'}).type('image/svg+xml').send(svg);
}));
// Cancel an unpaid invoice locally; the original provider record stays in history.
// This only withdraws the *HostNova checkout offer*. It is not a reversal or cancellation of a blockchain transfer.
app.post('/api/domain-orders/:id/cancel',auth,domainOrderLimit,asyncRoute(async(req,res)=>{
 const r=await query('SELECT * FROM domain_orders WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);
 const o=r.rows[0];if(!o)throw bad('Invoice not found.',404);
 if(o.status!=='awaiting_payment')throw bad('Only an unpaid invoice can be cancelled. If payment was sent, contact support.',409);
 if(!o.payment_id)throw bad('The payment provider invoice requires support review.',409);
 const isOxa=o.payment_provider==='oxapay';
 const remote=isOxa?await oxapay.paymentInformation(o.payment_id):await nowpay.api('/payment/'+encodeURIComponent(o.payment_id));
 const proof=isOxa?oxapay.paymentEvidence(remote,o):paymentEvidence(remote,o);
 if(proof.safe||proof.reason==='invoice_mismatch'||proof.reason==='missing_settlement_evidence'||proof.reason==='underpaid_review'||
     !['waiting','new','expired','failed','refunded','cancelled'].includes(String(isOxa?remote.status:remote.payment_status||'').toLowerCase()))
   throw bad('Payment may be underway. The invoice cannot be cancelled automatically. Contact support.',409);
 const changed=await query(`UPDATE domain_orders SET status='cancelled',cancelled_at=now(),updated_at=now(),payment_status='cancelled_by_customer'
   WHERE id=$1 AND user_id=$2 AND status='awaiting_payment' RETURNING id`,[o.id,req.user.id]);
 if(!changed.rows.length)throw bad('This invoice was already updated. Refresh before retrying.',409);
 res.json({ok:true,message:'Invoice removed from your active cart. Its payment record remains in History. Never send funds to this address.'});
}));
// Resolve abandoned 30-minute reservations without dropping an incoming payment.
// A stale browser cart is not proof of non-payment: check the original provider
// invoice server-side before releasing the domain's unique active-order slot.
async function releaseVerifiedUnpaidExpiredDomainInvoice(order){
  if(order.status!=='awaiting_payment'||!domainInvoiceExpired(order))return false;
  // Without a confirmed payment_id, the provider may have created an invoice
  // even if HostNova lost the response. Keep the hold for manual investigation.
  if(!order.payment_id)return false;
  let remote;
  try{remote=order.payment_provider==='oxapay'?await oxapay.paymentInformation(order.payment_id):await nowpay.api('/payment/'+encodeURIComponent(order.payment_id));}
  catch{throw bad('HostNova cannot verify this earlier payment with its original provider right now. No new invoice was created. Please retry later or contact support.',503);}
  const proof=order.payment_provider==='oxapay'?oxapay.paymentEvidence(remote,order):paymentEvidence(remote,order);
  if(proof.reason==='invoice_mismatch'){
    await query(`UPDATE domain_orders SET status='needs_review',payment_status='invoice_mismatch',
      provider_error='Expired invoice did not match provider record; do not issue another invoice before support review',updated_at=now()
      WHERE id=$1 AND status='awaiting_payment'`,[order.id]);
    return false;
  }
  // Underpayment, an in-flight transfer, or a completed transfer must NEVER
  // free the domain for another customer or trigger a duplicate registration.
  // Reconcile finished invoices through the normal signed-provider path.
  if(['finished','underpaid_review','missing_settlement_evidence'].includes(proof.reason)){
    await reconcileDomainOrder(order.reference);
    return false;
  }
  if(order.payment_provider==='oxapay'){
    // Release only when OxaPay itself reports the invoice finished without payment.
    if(!['expired','failed','cancelled'].includes(proof.reason))return false;
  } else if(!['waiting','expired','failed','refunded','cancelled','payment_expired'].includes(proof.reason))return false;
  const expired=await query(`UPDATE domain_orders SET status='expired',payment_status='expired',updated_at=now()
    WHERE id=$1 AND status='awaiting_payment' AND payment_id=$2 AND expires_at IS NOT NULL AND expires_at<=now()
    RETURNING id`,[order.id,order.payment_id]);
  // The provider can report a late payment afterward; retained records are
  // still reconciled to needs_review and never automatically register a stale quote.
  return expired.rows.length>0;
}
// Admin may safely recheck another account's expired order. This does NOT
// release paid orders, unknown provider invoices, or transfers in progress.
app.post('/api/admin/domain-orders/:id/release-expired',auth,admin,domainOrderLimit,asyncRoute(async(req,res)=>{
  const r=await query('SELECT * FROM domain_orders WHERE id=$1',[req.params.id]);
  if(!r.rows.length)throw bad('Domain order not found.',404);
  const o=r.rows[0];
  if(o.status!=='awaiting_payment'||!domainInvoiceExpired(o))
    throw bad('Only an expired, still-unpaid domain invoice can be rechecked for release.',409);
  const released=await releaseVerifiedUnpaidExpiredDomainInvoice(o);
  res.set('Cache-Control','no-store').json({released,
    message:released?'Provider confirms no payment started. Expired domain reservation released; its history is retained.':
      'Invoice was NOT released. A payment may be in progress, or the invoice needs support review. Check the original payment provider and the domain order history.'});
}));
// Payment requests may time out after a provider creates an invoice.
// A missing payment ID is not proof of non-creation. The administrator MUST
// independently check the ORIGINAL provider dashboard for this EXACT
// internal order reference before authorising an audited recovery.
// No payment is marked paid; no Dynadot request is made by this endpoint.
app.post('/api/admin/domain-orders/:id/review-uncertain',auth,ownerOnly,domainOrderLimit,asyncRoute(async(req,res)=>{
  const confirmation=String(req.body?.reference||'').trim();
  const reason=String(req.body?.review_note||'').trim();
  if(req.body?.confirmed_provider_absence!==true || reason.length<25 || reason.length>700)
    throw bad('Confirm the original payment gateway dashboard check and provide a review note of 25–700 characters.',422);
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const result=await c.query('SELECT * FROM domain_orders WHERE id=$1 FOR UPDATE',[req.params.id]);
    const o=result.rows[0];
    if(!o)throw bad('Domain order not found.',404);
    if(confirmation!==o.reference)throw bad('The invoice reference did not match. No changes were made.',422);
    if(o.status!=='needs_review' || o.payment_status!=='creation_uncertain' || o.payment_id || o.pay_address || o.pay_amount || o.registration_attempted_at ||
      !o.expires_at || new Date(o.expires_at).getTime()>Date.now())
      throw bad('Only an expired, unconfirmed creation attempt with no saved provider payment details can be reviewed using this action. Never release a paid or registered domain.',409);
    const changed=await c.query(`UPDATE domain_orders
      SET status='failed',payment_status='admin_review_no_provider_record',
      provider_error='Manual review: merchant dashboard confirmed no payment record; see recovery audit',updated_at=now()
      WHERE id=$1 AND status='needs_review' AND payment_status='creation_uncertain'
        AND payment_id IS NULL AND pay_address IS NULL AND pay_amount IS NULL
        AND registration_attempted_at IS NULL AND expires_at<=now() RETURNING id`,[o.id]);
    if(!changed.rows.length)throw bad('The order changed during review. Refresh and check its current status.',409);
    await c.query(`INSERT INTO domain_checkout_recovery_audit
      (id,order_id,reviewed_by_email,invoice_reference,review_note,outcome)
      VALUES($1,$2,$3,$4,$5,'reviewed_absent_no_provider_payment')`,
      [crypto.randomUUID(),o.id,String(req.user?.email||'owner-admin'),o.reference,reason]);
    await c.query('COMMIT');
    res.set('Cache-Control','no-store').json({ok:true,message:'Unconfirmed checkout released after your documented merchant-dashboard review. The attempt is preserved in history. You may retry the domain; never send money to the old invoice.'});
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
}));
app.get('/api/domain-orders',auth,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT * FROM domain_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 60`,[req.user.id]);
  res.set('Cache-Control','no-store').json({orders:r.rows.map(publicDomainOrder)});
}));
app.post('/api/domain-orders',auth,domainOrderLimit,asyncRoute(async(req,res)=>{
  await refreshDomainCheckoutFlag();
  if(!domainCheckoutReady())throw bad('Domain crypto checkout is paused. Confirm Dynadot and the configured payment gateway in Admin Centre.',503);
  if(process.env.NODE_ENV!=='production'||!APP_URL.startsWith('https://'))throw bad('Domain payments require the published HTTPS production website.',503);
  const domain=String(req.body?.domain||'').trim().toLowerCase();
  const coin=domainGateway()==='oxapay'?oxapay.OPTIONS.find(c=>c.id===req.body?.coin):nowpay.findCoin(req.body?.coin);
  if(!validDomain(domain)||!coin||!(await currentDomainCoins()).includes(coin.id))throw bad('Select an accepted domain payment cryptocurrency and network.');
  if(req.body?.agree!==true)throw bad('Confirm the registration and renewal terms.');
  const verified=await query('SELECT email_verified_at FROM users WHERE id=$1',[req.user.id]);
  if(!verified.rows[0]?.email_verified_at)throw bad('Verify your email address before purchasing a domain. Open Verify Email in your account.',403);
  // Duplicate clicks, session restarts and back-button navigation must reopen
  // the SAME payable invoice. Never create a second provider payment address.
  // Checkout must self-heal older unpaid reservations even if the 90-second
  // background sweeper has not completed or the customer has logged out.
  let previous=await query(`SELECT * FROM domain_orders WHERE domain=$1
    AND status IN ('awaiting_payment','paid','registering','registered','needs_review')
    ORDER BY created_at DESC LIMIT 1`,[domain]);
  if(previous.rows.length && previous.rows[0].status==='awaiting_payment' && domainInvoiceExpired(previous.rows[0])){
    const released=await releaseVerifiedUnpaidExpiredDomainInvoice(previous.rows[0]);
    if(released)previous=await query(`SELECT * FROM domain_orders WHERE domain=$1
      AND status IN ('awaiting_payment','paid','registering','registered','needs_review')
      ORDER BY created_at DESC LIMIT 1`,[domain]);
  }
  if(previous.rows.length){
    const existing=previous.rows[0];
    if(existing.user_id===req.user.id && existing.status==='awaiting_payment' && existing.payment_id && !domainInvoiceExpired(existing))
      return res.set('Cache-Control','no-store').json({order:publicDomainOrder(existing),reused:true});
    throw bad(existing.user_id===req.user.id
      ? 'A previous invoice or registration for this domain still needs attention. Open Domain Centre to review payment status or cancel an unpaid invoice before checking out again. No new payment was created.'
      : 'This domain has an existing payment or registration record on HostNova. An unpaid 30-minute reservation is released only after the provider confirms no transfer started. Contact support to review this name; no new invoice was created.',409);
  }
  let registrant;try{registrant=dynadot.contactData(req.body?.registrant);}catch(e){throw bad(e.message);}
  // Use the same contact serialization as the actual registrar POST, before
  // creating any crypto invoice. A malformed contact must not become a paid order.
  try{dynadot.restContact(registrant);}catch(e){throw bad(e.message,422);}
  if(!COUNTRY_CODES.has(registrant.country.toUpperCase()))throw bad('Choose a country from the dropdown.');
  const registrantPlace=googlePlacesEnabled()&&req.body?.registrant?.address_place_id?await verifyGooglePlace(req.body.registrant.address_place_id,registrant.country):null;
  if(registrantPlace && registrantPlace.formattedAddress.length<=120)registrant.address1=registrantPlace.formattedAddress;
  if(registrant.email.toLowerCase()!==req.user.email.toLowerCase())throw bad('Use your verified HostNova email as the registrant email.');
  let quote;
  try{quote=await dynadot.registrationCheck(domain);}
  catch(e){throw bad('Dynadot could not confirm that this exact domain is available at a standard live registration price. Run the live quote check and try again.',422);}
  // live availability + cost; never client-side prices
  // Before presenting a payable invoice, verify that Dynadot can currently
  // cover the wholesale cost. This is a snapshot, NOT a credit reservation;
  // the registrar balance is rechecked under the global lock on settlement.
  let registrarCredit;
  try{registrarCredit=await dynadot.accountBalance();}
  catch{throw bad('Dynadot account credit could not be verified. Domain checkout is temporarily unavailable; please try again later.',503);}
  if(registrarCredit.available_cents < quote.cost_cents)
    throw bad('Domain registrations are temporarily unavailable while HostNova replenishes Dynadot credit. No invoice was created.',503);
  const markup=await currentDomainMarkup();
  const price=pricePolicy.sellPrice(quote.cost_cents,markup);
  if(price<100||price>500000)throw bad('This domain needs a custom quote.');
  // NOWPayments enforces live minimums (often greater than a promotional
  // $2.50 domain). Preflight without creating an invoice or charging anyone.
  // Payout coin is configured in merchant settings. BTC is HostNova's current
  // payout destination; keep env aligned if merchant payout wallets change.
  const payoutCoin=String(process.env.NOWPAYMENTS_PAYOUT_COIN||'btc').toLowerCase();
  if(domainGateway()==='nowpayments')try{
    const minimum=await nowpay.minimumAmount({payCurrency:coin.id,payoutCurrency:payoutCoin,fixedRate:true});
    if(minimum && minimum.fiatUsd!==null && price/100+0.000001<minimum.fiatUsd)
      throw bad(`NOWPayments currently requires approximately $${minimum.fiatUsd.toFixed(2)} minimum for ${coin.id.toUpperCase()} paid out as ${payoutCoin.toUpperCase()}. This domain costs $${(price/100).toFixed(2)}. Choose another supported coin or a higher-priced domain. No invoice or payment was created.`,422);
  }catch(e){
    if(e.status===422)throw e;
    console.warn('NOWPayments minimum preflight not available:',e?.providerStatus||'UNAVAILABLE');
    // Provider can enforce its limit during invoice creation; do not claim
    // this quote is already payable.
  }
  const id=crypto.randomUUID(),reference='HND-'+crypto.randomBytes(14).toString('hex');
  try{await query(`INSERT INTO domain_orders(id,user_id,domain,supplier_cost_cents,price_cents,pay_currency,network,reference,registrant,expires_at,registrant_place_id,registrant_address_verified,payment_provider)
    VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9::jsonb,now()+interval '30 minutes',$10,$11,$12)`,
    [id,req.user.id,domain,quote.cost_cents,price,coin.id,coin.network,reference,JSON.stringify(registrant),registrantPlace?.id||null,!!registrantPlace,domainGateway()]);
  }catch(e){if(e.code==='23505')throw bad('A registration invoice already exists for this domain. Contact support if needed.',409);throw e;}
  try{
    if(domainGateway()==='oxapay'){
      const invoice=await oxapay.createInvoice({amountUsd:price/100,orderId:reference,description:`HostNova domain registration ${domain}`,email:req.user.email,
        callbackUrl:`${APP_URL}/api/oxapay/webhook`,returnUrl:`${APP_URL}/#/domains`});
      await query(`UPDATE domain_orders SET payment_id=$2,payment_url=$3,payment_status='waiting' WHERE id=$1`,[id,invoice.trackId,invoice.paymentUrl]);
    }else{
      const invoice=await nowpay.api('/payment',{method:'POST',body:{price_amount:price/100,price_currency:'usd',pay_currency:coin.id,
        ipn_callback_url:`${APP_URL}/api/crypto/webhook`,order_id:reference,order_description:`HostNova domain registration ${domain}`,is_fixed_rate:true}});
      if(!invoice.payment_id||!invoice.pay_address||!invoice.pay_amount||String(invoice.pay_currency).toLowerCase()!==coin.id)throw new Error('Incomplete provider payment invoice');
      await query('UPDATE domain_orders SET payment_id=$2,pay_address=$3,pay_amount=$4,payment_status=$5 WHERE id=$1',
        [id,String(invoice.payment_id),String(invoice.pay_address),String(invoice.pay_amount),String(invoice.payment_status||'waiting')]);
    }
  }catch(e){
    // A definitive HTTP 400/422 rejection means NO provider invoice exists.
    // Release the domain from the unfinished-order uniqueness constraint;
    // otherwise the customer would be locked out indefinitely.
    if(e.providerRejected){
      await query("UPDATE domain_orders SET status='failed',payment_status='provider_rejected',provider_error=$2,updated_at=now() WHERE id=$1",[id,String(e.providerCode||'PAYMENT_PROVIDER_DECLINED').slice(0,80)]);
      const hint=domainGateway()==='oxapay' ? 'OxaPay declined the invoice. Please check your Merchant API Key, supported payment methods, and the minimum for the selected amount.' : e.providerMinimum
        ? 'NOWPayments declined this small crypto invoice because of a minimum-amount or network requirement. Try a different supported payment coin or a domain with a higher registration price.'
        : [401,403].includes(e.providerStatus)
          ? 'HostNova cannot generate a crypto payment address because NOWPayments rejected its merchant credentials or permissions. Please contact HostNova support; no payment was created.'
          : 'NOWPayments declined to create the payment address. Please review payout wallet configuration, supported coin and merchant restrictions.';
      throw bad(hint+' No payment was created.',422);
    }
    const failureCode=e?.message==='Incomplete provider payment invoice'?'PROVIDER_RESPONSE_INCOMPLETE'
      :e?.name==='TimeoutError'||e?.name==='AbortError'?'PROVIDER_REQUEST_TIMEOUT'
      :e?.providerStatus>=500?'PROVIDER_HTTP_5XX':'PROVIDER_RESPONSE_UNCONFIRMED';
    console.warn('Domain invoice creation uncertain:',{orderReference:reference,reason:failureCode});
    await query("UPDATE domain_orders SET status='needs_review',payment_status='creation_uncertain',provider_error=$2,updated_at=now() WHERE id=$1",
      [id,failureCode]);
    throw bad('The payment provider did not confirm invoice creation. Do not pay or retry this domain until HostNova support reconciles the original reference.',503);
  }
  const record=await query('SELECT * FROM domain_orders WHERE id=$1',[id]);
  notifyAdminTelegram('domain_invoice',{ref:reference,domain,customer:req.user.name,usdCents:price,status:'Awaiting payment'});
  res.status(201).json({order:publicDomainOrder(record.rows[0])});
}));
// Global advisory mutex serializes balance checks + paid-order registrations across
// all Render instances sharing Neon; prevents simultaneous orders overspending the same credit.
// Returns false if another registrar operation is running; sweeper picks up the order later.
async function withRegistrarLock(operation){
 const conn=await pool.connect();let locked=false;
 try{
   const r=await conn.query('SELECT pg_try_advisory_lock(52520, 1) AS acquired');
   locked=r.rows[0]?.acquired===true;
   if(!locked)return {busy:true};
   return await operation();
 }finally{
   if(locked)await conn.query('SELECT pg_advisory_unlock(52520, 1)').catch(()=>{});
   conn.release();
 }
}
async function automaticallyRegisterPaidDomain(id){
 if(process.env.ENABLE_DOMAIN_LIVE_REGISTRATION!=='true'||!dynadot.enabledToSell())
   return {status:'disabled'};
 return withRegistrarLock(async()=>{
   const r=await query("SELECT id,domain,supplier_cost_cents,status,payment_status,registration_attempted_at FROM domain_orders WHERE id=$1",[id]);
   const o=r.rows[0];
   if(!o||o.status!=='paid'||o.payment_status!=='finished'||o.registration_attempted_at)return {status:'skipped'};
   let balance;
   try{balance=await dynadot.accountBalance();}
   catch{return {status:'balance_unavailable'};}
   if(balance.available_cents < Number(o.supplier_cost_cents)){
     // DO NOT set registration_attempted_at: this order is safe to fulfil when credit is replenished.
     await query("UPDATE domain_orders SET provider_error='Awaiting sufficient Dynadot USD credit; no registration attempt made',updated_at=now() WHERE id=$1 AND status='paid' AND registration_attempted_at IS NULL",[id]);
     return {status:'insufficient_credit',balance_cents:balance.available_cents};
   }
   await fulfillDomainOrder(id); // atomic claim; never blindly resubmit an uncertain registration
   const done=await query('SELECT status FROM domain_orders WHERE id=$1',[id]);
   return {status:done.rows[0]?.status||'needs_review'};
 });
}
function queueAutomaticDomainRegistration(id){
 if(process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true'&&dynadot.enabledToSell()){
   setImmediate(()=>void automaticallyRegisterPaidDomain(id).catch(()=>console.warn('Automatic domain fulfilment needs admin review')));
 }
}
async function fulfillDomainOrder(id){
  const claimed=await query(`UPDATE domain_orders SET status='registering',registration_attempted_at=now(),updated_at=now()
    WHERE id=$1 AND status='paid' AND registration_attempted_at IS NULL RETURNING *`,[id]);
  if(!claimed.rows.length)return;
  const o=claimed.rows[0];
  try{
    // Recheck cost and name: if either changed, stop and return the paid order to admin review.
    const v=await dynadot.registrationCheck(o.domain);
    if(v.cost_cents>o.supplier_cost_cents)throw new Error('Supplier price changed after payment');
    const result=await dynadot.register(o.domain,o.registrant);
    const verified=await dynadot.getRegisteredDomain(o.domain);
    if(!isVerifiedRegistrantDomain(verified,o.domain))throw new Error('Registrar registration requires reconciliation');
    const c=await pool.connect();
    try{await c.query('BEGIN');
      const updated=await c.query(`UPDATE domain_orders SET status='registered',registered_at=now(),registrar_expiration=$2,updated_at=now()
        WHERE id=$1 AND status='registering' RETURNING *`,[id,verified.expiration||result.expiration||null]);
      if(updated.rows.length)await c.query(`INSERT INTO admin_revenue_ledger(id,source_type,source_id,gross_cents,supplier_cost_cents)
        VALUES($1,'domain',$2,$3,$4) ON CONFLICT(source_type,source_id) DO NOTHING`,[crypto.randomUUID(),id,o.price_cents,o.supplier_cost_cents]);
      await c.query('COMMIT');
      if(updated.rows.length){
        notifyAdminTelegram('domain_registered',{ref:o.reference,domain:o.domain,status:'Registered'});
        queueDomainCustomerNotice(id,'domain_registered');
      }
    }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  }catch(e){await query(`UPDATE domain_orders SET status='needs_review',provider_error=$2,updated_at=now() WHERE id=$1 AND status='registering'`,
      [id,String(e.message||'Unknown registrar error').slice(0,250)]);
    notifyAdminTelegram('domain_registration_review',{ref:o.reference,domain:o.domain,status:'Paid; registrar rejected or requires review'});
    queueDomainCustomerNotice(id,'domain_registration_review');
    if(e instanceof dynadot.DynadotApiError && e.httpStatus===400){
      try{
        await query(`INSERT INTO domain_customer_events(event_key,domain_order_id)
          VALUES($1,$2) ON CONFLICT DO NOTHING`,['registrar_safety_pause/'+id,id]);
        await pauseDomainSalesOnRegistrarRejection(e.reason);
      }catch(err){
       console.error('Registrar rejection: failed to pause new checkout',err?.code||'DATABASE_ERROR');
      }
    }
    console.warn('Domain requires registrar review:',o.id,e?.reason||'UNCERTAIN_REGISTRATION'); // no blind retries after uncertain registrations
  }
}
async function reconcileDomainOrder(reference){
  if(!/^HND-[a-f0-9]{28}$/.test(reference))throw bad('Invalid domain invoice.');
  const r=await query('SELECT * FROM domain_orders WHERE reference=$1',[reference]);if(!r.rows.length)throw bad('Invoice not found.',404);
  const o=r.rows[0];
  if(!['awaiting_payment','expired','cancelled'].includes(o.status))return {status:o.status};
  if(!o.payment_id)return {status:'needs_review'};
  const isOxa=o.payment_provider==='oxapay';
  const remote=isOxa?await oxapay.paymentInformation(o.payment_id):await nowpay.api('/payment/'+encodeURIComponent(o.payment_id));
  await query('UPDATE domain_orders SET last_reconciled_at=now() WHERE id=$1',[o.id]);
  const proof=isOxa?oxapay.paymentEvidence(remote,o):paymentEvidence(remote,o);
  if(proof.reason==='invoice_mismatch')throw bad('Provider invoice reconciliation did not match.',409);
  if(proof.reason==='missing_settlement_evidence'||proof.reason==='underpaid_review'){
    // Stop automated registration. Only a manual settlement investigation can release it.
    await query("UPDATE domain_orders SET status='needs_review',payment_status=$2,provider_error=$3,updated_at=now() WHERE id=$1 AND status='awaiting_payment'",
      [o.id,proof.reason,'Payment evidence is incomplete. Investigate the original provider settlement manually.']);
    notifyAdminTelegram('domain_payment_review',{ref:o.reference,domain:o.domain,status:'Needs payment review'});
    return {status:'needs_review'};
  }
  // A settled payment after the 30-minute cutoff or after explicit cancellation
  // needs manual review/refund: do not register a domain using an expired quote.
  if(proof.safe && (o.status!=='awaiting_payment'||domainInvoiceExpired(o))){
    // A new unpaid reservation may now exist for the same domain. Keep the
    // late settled transfer in a NON-reserving review state to avoid a unique
    // index collision with the replacement order. Never register it.
    await query(`UPDATE domain_orders SET status='late_payment_review',payment_status='late_settlement_review',
      provider_error='Payment received after invoice expiry/cancellation; investigate refund or manual re-quote',updated_at=now()
      WHERE id=$1 AND status IN ('awaiting_payment','expired','cancelled')`,[o.id]);
    notifyAdminTelegram('domain_payment_review',{ref:o.reference,domain:o.domain,status:'Late payment requires manual review'});
    return {status:'late_payment_review'};
  }
  if(!proof.safe){
    if(o.status==='awaiting_payment')await query('UPDATE domain_orders SET payment_status=$2,updated_at=now() WHERE id=$1',[o.id,proof.reason]);
    return {status:o.status==='awaiting_payment'?proof.reason:o.status};
  }
  const updated=await query("UPDATE domain_orders SET status='paid',payment_status='finished',updated_at=now() WHERE id=$1 AND status='awaiting_payment' AND (expires_at IS NULL OR expires_at>now()) RETURNING id",[o.id]);
  // Option A: the owner pre-funds Dynadot. After *verified* settlement, initiate
  // automatic single-shot registrar registration only if the live flags are on.
  if(updated.rows.length){notifyAdminTelegram('domain_payment_confirmed',{ref:o.reference,domain:o.domain,usdCents:o.price_cents,status:'Paid; registration pending'});
    queueDomainCustomerNotice(o.id,'domain_payment_confirmed');
    queueAutomaticDomainRegistration(o.id);
  }
  const final=await query('SELECT status FROM domain_orders WHERE id=$1',[o.id]);
  return {status:final.rows[0].status};
}
// Repair missed provider webhooks without trusting a browser or attempting duplicate registration.
// Only previously created invoices are checked. Domain-registration attempts are single-use
// and ambiguous registrar results stay needs_review until independently reconciled.
let reconcileRunning=false;
async function sweepDomainPayments(){
 if(reconcileRunning||!dbReady||(!nowpay.isReady()&&!oxapay.isReady()))return; // Existing invoices reconcile even if new checkout is paused.
 reconcileRunning=true;
 try {
  const waiting=await query(`SELECT reference FROM domain_orders
    WHERE ((payment_provider='oxapay' AND $1::boolean) OR (payment_provider='nowpayments' AND $2::boolean)) AND payment_id IS NOT NULL AND created_at>now()-interval '14 days'
      AND ((status='awaiting_payment' AND (last_reconciled_at IS NULL OR last_reconciled_at<now()-interval '75 seconds'))
        OR (status IN ('expired','cancelled') AND (last_reconciled_at IS NULL OR last_reconciled_at<now()-interval '15 minutes')))
    ORDER BY COALESCE(last_reconciled_at,created_at) ASC LIMIT 12`,[oxapay.isReady(),nowpay.isReady()]);
  for(const item of waiting.rows){
    try{await reconcileDomainOrder(item.reference);}catch(e){console.warn('Domain payment reconciliation pending:',e?.status||'PROVIDER_ERROR');}
  }
  // When a transfer started but has not settled in time, keep a visible support review record.
  await query(`UPDATE domain_orders SET status='needs_review',provider_error='Payment started but not fully settled before invoice cutoff',updated_at=now()
    WHERE status='awaiting_payment' AND expires_at IS NOT NULL AND expires_at<=now()
      AND payment_status IN ('confirming','confirmed','partially_paid','sending','paying')`);
  // Expire new fixed-window invoices after 30 minutes if still unpaid.
  // No money is discarded and late provider callbacks still trigger manual review.
  await query(`UPDATE domain_orders SET status='expired',payment_status='expired',updated_at=now()
    WHERE status='awaiting_payment' AND expires_at IS NOT NULL AND expires_at<=now()
      AND payment_status IN ('waiting','new','expired','failed','cancelled','payment_expired')`);
  // Backfill customer notifications for historic settled-but-failed registrations.
  // This does NOT resubmit or charge Dynadot. The idempotency table prevents duplicates.
  const failedPaid=await query(`SELECT id,provider_error FROM domain_orders WHERE payment_status='finished'
     AND status='needs_review' AND registration_attempted_at IS NOT NULL
     AND created_at>now()-interval '30 days' ORDER BY updated_at DESC LIMIT 20`);
  for(const item of failedPaid.rows){
    queueDomainCustomerNotice(item.id,'domain_registration_review');
    if(/^Dynadot 400\b/.test(String(item.provider_error||''))){
      // One-time safety pause for paid failures that predate this release.
      // After the owner resolves the issue, an old error must not keep re-pausing sales.
      const claimed=await query(`INSERT INTO domain_customer_events(event_key,domain_order_id)
       VALUES($1,$2) ON CONFLICT DO NOTHING RETURNING event_key`,['registrar_safety_pause/'+item.id,item.id]);
      if(claimed.rows.length)await pauseDomainSalesOnRegistrarRejection('PREEXISTING_PAID_DYNADOT_400');
    }
  }
  // Retry ONLY paid orders with no prior registrar attempt. A low balance leaves
  // them in paid status; unknown supplier outcomes stay in needs_review forever
  // until separately reconciled by an administrator.
  if(process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true' && dynadot.enabledToSell()){
   const paid=await query(`SELECT id FROM domain_orders WHERE status='paid' AND payment_status='finished'
      AND registration_attempted_at IS NULL ORDER BY created_at ASC LIMIT 2`);
   for(const item of paid.rows){
     const result=await automaticallyRegisterPaidDomain(item.id);
     if(result?.busy||result?.status==='insufficient_credit'||result?.status==='balance_unavailable')break;
   }
  }
 }finally{reconcileRunning=false;}
}
app.post('/api/domain-orders/:id/check-payment',auth,domainOrderLimit,asyncRoute(async(req,res)=>{
  const r=await query('SELECT reference FROM domain_orders WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);
  if(!r.rows.length)throw bad('Domain invoice not found.',404);
  res.json(await reconcileDomainOrder(r.rows[0].reference));
}));
app.get('/api/admin/launch-readiness',auth,admin,asyncRoute(async(req,res)=>{
 await refreshDomainCheckoutFlag();
 const live=process.env.NODE_ENV==='production';
 const checks={database:dbReady,admin_role:req.user.role==='admin',public_https:APP_URL.startsWith('https://'),
   email_otp:emailOtpReady(),domain_supplier:dynadot.mode()==='live'&&dynadot.configured(),
   nowpayments_credentials:nowpay.isReady(),domain_gateway_credentials:domainGatewayReady(),domain_payment_provider:domainGateway(),domain_checkout_environment:domainCheckoutEnvironmentReady(),domain_checkout_admin_enabled:domainCheckoutOn,explicit_domain_selling_flags:dynadot.enabledToSell(),
   production_mode:live,domain_orders_flag:process.env.ENABLE_DOMAIN_ORDERS==='true',domain_registration_flag:process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true',cpanel_direct_invoice_enabled:cpanelInvoicesEnabled()};
  res.set('Cache-Control','no-store').json({checks,domain_checkout_pause_reason:await platformSetting('domain_registrar_pause_reason',''),domain_markup_percent:await currentDomainMarkup(),
   message:'Flags indicate configuration, not successful live delivery. Complete end-to-end tests before going live.',
   notes:['Prepaid Dynadot (Option A): fund registrar USD credit in advance.','After verified payment-provider settlement, HostNova registers automatically only when live registration is enabled and sufficient registrar credit is available. Pausing new checkout does not abandon paid invoices.','Low credit holds a settled order in Paid — Pending Registration without charging Dynadot.','Unknown supplier outcomes are never retried automatically; confirm registration with Dynadot.','NOWPayments custody balances refer only to legacy NOWPayments funds, not OxaPay balances.']});
}));
app.get('/api/admin/domain-orders',auth,admin,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT d.id,d.domain,d.price_cents,d.supplier_cost_cents,d.status,d.payment_status,d.created_at,d.provider_error,
     d.reference,d.payment_id,d.payment_provider,d.pay_currency,d.network,d.pay_amount,d.registered_at,d.expires_at,d.updated_at,u.email customer_email
     FROM domain_orders d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 100`);
  res.json({orders:r.rows});
}));
// Printable administrator domain payment history — no customer password / registrant JSON exposed.
app.get('/admin/domain-receipts/:id',auth,admin,asyncRoute(async(req,res)=>{
 const r=await query(`SELECT d.domain,d.reference,d.price_cents,d.supplier_cost_cents,d.payment_status,d.status,d.pay_currency,d.network,d.payment_id,d.created_at,d.registered_at,u.email customer_email
    FROM domain_orders d JOIN users u ON u.id=d.user_id WHERE d.id=$1`,[req.params.id]);
 if(!r.rows.length)throw bad('Receipt not found.',404);
 const x=r.rows[0],escH=z=>String(z??'').replace(/[&<>\"']/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','\"':'&quot;',"'":'&#39;'}[k]));
 const paid=x.payment_status==='finished';
 const rows=[['Payment gateway',x.payment_provider],['Customer',x.customer_email],['Domain',x.domain],['Invoice',x.reference],['Provider payment ID',x.payment_id],['Original price (USD)',(x.price_cents/100).toFixed(2)],['Dynadot wholesale due (USD)',(x.supplier_cost_cents/100).toFixed(2)],['Payment status',x.payment_status],['Registration status',x.status],['Payment coin/network',String(x.pay_currency||'')+' / '+String(x.network||'')],['Created at',x.created_at],['Registered at',x.registered_at]];
 const inner=rows.map(([k,v])=>'<dt>'+escH(k)+'</dt><dd>'+escH(v instanceof Date?v.toISOString():(v||'—'))+'</dd>').join('');
 res.set('Cache-Control','private, no-store').type('html').send(`<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>HostNova registrar order</title><style>body{font:16px system-ui;color:#13243d;margin:5vw auto;max-width:750px;padding:10px}dt{color:#617188;margin-top:14px}dd{font-weight:600;overflow-wrap:anywhere;margin-left:0}section{padding:25px;border:1px solid #dce5f0;border-radius:14px}button{padding:12px;border:0;border-radius:8px;background:#2172e6;color:white}@media print{button{display:none}}</style></head><body><header><strong>HOSTNOVA · ADMINISTRATION</strong><button onclick="print()">Print / Save PDF</button></header><h1>${paid?'Domain payment record':x.payment_id?'Domain order invoice':'Domain checkout attempt — payment address not created'}</h1><section><dl>${inner}</dl></section><p>${paid?'Payment provider confirmed the invoice.':x.payment_id?'This order has not been confirmed paid.':'HostNova has no confirmed payment-provider invoice for this attempt. This is NOT a payable invoice.'} Dynadot registration uses pre-funded registrar account credit. Registration is active only after verified ownership at Dynadot.</p></body></html>`);
}));
// PAYMENT-FIRST fulfillment: submit to registrar only after the admin has separately
// funded Dynadot from already settled customer proceeds. Provider APIs do not automatically
// pay Dynadot or split transfers between Dynadot and merchant payout wallets.
app.post('/api/admin/domain-orders/:id/register',auth,admin,domainOrderLimit,asyncRoute(async(req,res)=>{
  if(process.env.ENABLE_DOMAIN_LIVE_REGISTRATION!=='true'||!dynadot.enabledToSell())
    throw bad('Live domain registration is disabled. Complete provider checks before attempting a real purchase.',503);
  if(req.body?.registrar_order_confirmed_absent!==true)
    throw bad('Confirm in Dynadot that this domain was not already registered.',400);
  const r=await query(`SELECT id,domain,status,payment_status,registration_attempted_at,supplier_cost_cents
    FROM domain_orders WHERE id=$1`,[req.params.id]);
  if(!r.rows.length)throw bad('Domain order not found.',404);
  const o=r.rows[0];
  if(o.status!=='paid'||o.payment_status!=='finished'||o.registration_attempted_at)
    throw bad('Only paid orders with no prior registration attempt can be submitted. Check registrar ownership before any further action.',409);
  const attempted=await automaticallyRegisterPaidDomain(o.id); // credit check, global lock, one-shot claim
  if(attempted?.busy)throw bad('Another domain is being registered. Try again after it completes.',409);
  if(attempted?.status==='insufficient_credit')throw bad('Dynadot balance is insufficient. Top up the account credit before registering.',409);
  if(attempted?.status==='balance_unavailable')throw bad('Unable to verify Dynadot available credit. Check registrar API before retrying.',503);
  const latest=await query('SELECT status,provider_error FROM domain_orders WHERE id=$1',[o.id]);
  const result=latest.rows[0];
  res.json({ok:result.status==='registered',status:result.status,
    message:result.status==='registered'?'Dynadot ownership verified. Customer domain is active.':
      'Registrar operation needs review. Check Dynadot orders and account balance; never blindly retry a potentially charged order.'});
}));
app.post('/api/admin/domain-orders/:id/reconcile',auth,admin,domainOrderLimit,asyncRoute(async(req,res)=>{
  const id=req.params.id;
  const r=await query("SELECT * FROM domain_orders WHERE id=$1 AND status IN ('needs_review','paid','registering') AND payment_status='finished'",[id]);
  if(!r.rows.length)throw bad('Only verified, paid registration orders can be reconciled.',409);
  const o=r.rows[0];
  const verified=await dynadot.getRegisteredDomain(o.domain);
  if(!isVerifiedRegistrantDomain(verified,o.domain))throw bad('The registrar has not verified this domain in HostNova’s Dynadot account. Do not resubmit registration.',409);
  const c=await pool.connect();
  try{await c.query('BEGIN');
    const done=await c.query("UPDATE domain_orders SET status='registered',registered_at=COALESCE(registered_at,now()),updated_at=now() WHERE id=$1 AND status IN ('needs_review','paid','registering') RETURNING id",[id]);
    if(done.rows.length)await c.query(`INSERT INTO admin_revenue_ledger(id,source_type,source_id,gross_cents,supplier_cost_cents)
      VALUES($1,'domain',$2,$3,$4) ON CONFLICT(source_type,source_id) DO NOTHING`,
      [crypto.randomUUID(),id,o.price_cents,o.supplier_cost_cents]);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  queueDomainCustomerNotice(id,'domain_registered');
  res.json({ok:true,status:'registered',message:'Domain confirmed in the registrar account and activated in HostNova.'});
}));
app.get('/api/admin/revenue',auth,admin,asyncRoute(async(req,res)=>{
  const [all,hosting,wallet]=await Promise.all([
   query('SELECT COALESCE(SUM(gross_cents),0)::bigint gross,COALESCE(SUM(supplier_cost_cents),0)::bigint costs FROM admin_revenue_ledger'),
   query("SELECT COALESCE(SUM(usd_cents),0)::bigint gross FROM manual_cpanel_orders WHERE status IN ('pending','active') AND paid_at IS NOT NULL"),
   query('SELECT COALESCE(SUM(balance_cents),0)::bigint liabilities FROM wallet_accounts')]);
  const [pending,review]=await Promise.all([
   query("SELECT COALESCE(SUM(price_cents),0)::bigint gross, COALESCE(SUM(supplier_cost_cents),0)::bigint costs, COUNT(*)::int orders FROM domain_orders WHERE payment_status='finished' AND status='paid'"),
   query("SELECT COUNT(*)::int orders FROM domain_orders WHERE payment_status='finished' AND status='needs_review'")]);
  res.json({domain_gross_cents:Number(all.rows[0].gross),domain_supplier_cost_cents:Number(all.rows[0].costs),
    domain_pending_gross_cents:Number(pending.rows[0].gross),domain_pending_supplier_cost_cents:Number(pending.rows[0].costs),domain_pending_orders:Number(pending.rows[0].orders),
    domain_pending_estimated_markup_cents:Number(pending.rows[0].gross)-Number(pending.rows[0].costs),
    domain_registration_review_count:Number(review.rows[0].orders),
    cpanel_confirmed_gross_cents:Number(hosting.rows[0].gross),customer_credit_liability_cents:Number(wallet.rows[0].liabilities),
    notice:'Domain wholesale costs are charged against your prepaid Dynadot credit after settlement. Estimated markup is NOT a payout balance; actual profits exclude processing fees, taxes and refunds.'});
}));
// Owner-only finance: one source per confirmed sale; no unpaid invoices counted.
// Domain revenue is posted when registration is verified in the revenue ledger.
// Paid-but-unregistered domains and stored customer credit are shown as separate
// obligations, never as profit. All amounts are USD cents and fees are unknown.
const financeActivitySql = `
 SELECT * FROM (
   SELECT m.paid_at AS recorded_at,'cpanel_payment'::text AS entry_type,
     COALESCE(m.invoice_reference,m.id::text) AS reference,m.desired_name AS description,
     u.email AS customer_email,m.usd_cents::bigint AS gross_cents,0::bigint AS supplier_cost_cents,
     m.status::text AS status
   FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id
   WHERE m.paid_at IS NOT NULL AND m.status IN ('pending','active')
   UNION ALL
   SELECT l.created_at,'domain_registration',d.reference,d.domain,u.email,
     l.gross_cents::bigint,l.supplier_cost_cents::bigint,d.status
   FROM admin_revenue_ledger l
     JOIN domain_orders d ON d.id=l.source_id JOIN users u ON u.id=d.user_id
   WHERE l.source_type='domain'
   UNION ALL
   SELECT d.updated_at,'domain_paid_pending',d.reference,d.domain,u.email,
     d.price_cents::bigint,d.supplier_cost_cents::bigint,d.status
   FROM domain_orders d JOIN users u ON u.id=d.user_id
   WHERE d.payment_status='finished' AND d.status IN ('paid','registering','needs_review')
   UNION ALL
   SELECT t.confirmed_at,'customer_credit_topup',t.reference,'HostNova customer service credit',u.email,
     t.amount_usd_cents::bigint,0::bigint,t.status
   FROM wallet_topups t JOIN users u ON u.id=t.user_id
   WHERE t.status='confirmed' AND t.confirmed_at IS NOT NULL
 ) activity
 WHERE ($1::timestamptz IS NULL OR recorded_at >= $1::timestamptz)
   AND recorded_at < $2::timestamptz
 ORDER BY recorded_at DESC,reference DESC
 LIMIT 50001`;
async function financeActivity(period){
 const range=financeReport.periodRange(period);
 const result=await query(financeActivitySql,[range.start,range.end]);
 if(result.rows.length>50000)throw bad('This period exceeds 50,000 records. Contact support for a database-level export.',413);
 return {rows:result.rows,range,totals:financeReport.sumMoney(result.rows)};
}
app.get('/api/admin/finance/summary',auth,ownerOnly,asyncRoute(async(req,res)=>{
 const [week,month]=await Promise.all([financeActivity('week'),financeActivity('month')]);
 res.set('Cache-Control','no-store').json({week:week.totals,month:month.totals,
   week_start:week.range.start,month_start:month.range.start,timezone:'Africa/Lagos',
   note:'Confirmed cPanel receipts and fulfilled/registered domain sales. Paid, unregistered domains and customer top-ups are separate; processing fees, taxes and refunds are not included.'});
}));
app.get('/api/admin/finance/statement',auth,ownerOnly,asyncRoute(async(req,res)=>{
 const period=String(req.query.period||'month');
 const format=String(req.query.format||'csv');
 if(!['csv','pdf'].includes(format))throw bad('Choose CSV or PDF export.',400);
 const activity=await financeActivity(period);
 const filename=`HostNova-financial-statement-${period}-${new Date().toISOString().slice(0,10)}.${format}`;
 res.set('Cache-Control','private, no-store');
 res.set('Content-Disposition',`attachment; filename="${filename}"`);
 if(format==='pdf')return res.type('application/pdf').send(financeReport.financePDF(activity.rows,{period}));
 return res.type('text/csv; charset=utf-8').send(financeReport.statementCSV(activity.rows,{...activity.range,period}));
}));
// Customer-facing cPanel subscription: fixed monthly billing, invoice on submission,
// independently verified cryptocurrency payments, and fulfilment from the admin dashboard.
const manualLimiter=rateLimit({windowMs:15*60*1000,limit:18,standardHeaders:'draft-7',legacyHeaders:false});
const manualEnabled=()=>process.env.ENABLE_MANUAL_CPANEL_DEPOSITS==='true'; // Legacy requests only.
const cpanelInvoicesEnabled=()=>process.env.ENABLE_DIRECT_CPANEL_PAYMENTS==='true' && cpanelPaymentsOn && (process.env.NODE_ENV!=='production'||APP_URL.startsWith('https://'));
const deliveryKey=()=>manual.keyFromEnv(process.env.MANUAL_CPANEL_SECRET_KEY);
const manualSelect='id,user_id,desired_name,fallback_allowed,proposed_name,name_approved_at,plan_id,notes,usd_cents,status,network,wallet_address,coin_amount,tx_hash,cpanel_url,cpanel_username,password_claimed_at,created_at,updated_at,verified_at,delivered_at,invoice_reference,invoice_state,payment_provider_id,pay_currency,payin_extra_id,provider_status,paid_at,renewal_due_at,payment_review_note';
function notifyCpanel(stage, details = {}) {
  // Best-effort, off the critical path: order data in PostgreSQL is authoritative.
  void (async () => {
    let data = details;
    if (details.id && !details.invoice_reference) {
      try {
        const r=await query(`SELECT id,invoice_reference,plan_id,usd_cents,desired_name,network,pay_currency
          FROM manual_cpanel_orders WHERE id=$1`,[details.id]);
        if (r.rows.length) data=r.rows[0];
      } catch { /* An alert must never interrupt a purchase or reveal database details. */ }
    }
    const result=await cpanelTelegram.sendEvent(stage,data,{appUrl:APP_URL});
    if (!result.ok && result.code !== 'NOT_CONFIGURED')
      console.warn('cPanel Telegram alert could not be delivered:', result.code);
  })().catch(()=>console.warn('cPanel Telegram alert could not be delivered.'));
}

function cpanelOrderPublic(row){
  const x={...row};delete x.tx_hash; // Legacy proof is never needed in the new invoice flow.
  return x;
}
async function issueCpanelPayment(id,userId){
  if(!cpanelInvoicesEnabled())return {ready:false,reason:'Payment service is not available yet. Your USD invoice has been saved.'};
  const order=await query('SELECT * FROM manual_cpanel_orders WHERE id=$1 AND user_id=$2',[id,userId]);
  if(!order.rows.length)return {ready:false};
  const walletCode={btc:'BTC',eth:'ETH',ltc:'LTC',usdttrc20:'USDT_TRC20',usdterc20:'USDT_ERC20'}[order.rows[0].pay_currency];
  if(!walletCode)return {ready:false,reason:'Selected payment network is not available.'};
  const wallet=await query('SELECT * FROM manual_cpanel_wallets WHERE network=$1 AND enabled=true',[walletCode]);
  if(!wallet.rows.length)return {ready:false,reason:'A wallet has not been configured for this network.'};
  const saved=await query(`UPDATE manual_cpanel_orders SET wallet_address=$3,network=$4,invoice_state='ready',provider_status='awaiting_direct_payment',updated_at=now()
     WHERE id=$1 AND user_id=$2 AND status='awaiting_payment' AND invoice_state='unavailable' RETURNING id`,
     [id,userId,wallet.rows[0].wallet_address,walletCode]);
  return {ready:!!saved.rows.length};


}
// Direct cPanel wallet invoices are NEVER settled through NOWPayments.
// This reports our internal ledger status only; a human owner verifies the chain.
async function cpanelPaymentStatus(reference){
  if(!/^HNC-[a-f0-9]{28}$/.test(reference))throw bad('Invalid cPanel invoice.',400);
  const r=await query('SELECT status,invoice_state,provider_status FROM manual_cpanel_orders WHERE invoice_reference=$1',[reference]);
  if(!r.rows.length)throw bad('Invoice not found.',404);
  const o=r.rows[0];
  if(['pending','active','ready'].includes(o.status)&&o.invoice_state==='paid')
    return {status:o.status,payment:'confirmed',message:'Payment verified by HostNova.'};
  if(o.provider_status==='customer_reported_payment')
    return {status:o.status,payment:'under_review',message:'Your transaction ID was submitted. The HostNova administrator must verify it independently on-chain.'};
  return {status:o.status,payment:'awaiting_manual_verification',message:'This direct-wallet invoice does not support automatic NOWPayments confirmation.'};
}
app.get('/api/manual-cpanel/config',auth,asyncRoute(async(req,res)=>{
  const plans=await query("SELECT id,name,price_month_cents FROM plans WHERE enabled=true AND id IN ('bulletproof','bulletproof-ip') ORDER BY price_month_cents");
  const wallets=await query('SELECT network FROM manual_cpanel_wallets WHERE enabled=true');
  const map={BTC:'btc',ETH:'eth',LTC:'ltc',USDT_TRC20:'usdttrc20',USDT_ERC20:'usdterc20'};
  const enabledIds=new Set(wallets.rows.map(w=>map[w.network]).filter(Boolean));
  const supportedCoins=nowpay.COIN_OPTIONS.filter(c=>['btc','eth','ltc','usdttrc20','usdterc20'].includes(c.id));
  res.set('Cache-Control','no-store').json({plans:plans.rows,coins:supportedCoins.filter(c=>enabledIds.has(c.id)),
    payment_enabled:cpanelInvoicesEnabled(),security_ready:!!deliveryKey(),billing_cycle:'monthly',
    notice:'Your preferred name is a request, not an included domain registration. cPanel wallet payments are confirmed by the owner, not automatically by NOWPayments.'});
}));
app.get('/api/manual-cpanel/orders',auth,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT ${manualSelect} FROM manual_cpanel_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 100`,[req.user.id]);
  res.set('Cache-Control','no-store').json({orders:r.rows.map(cpanelOrderPublic)});
}));
app.post('/api/manual-cpanel/orders',auth,manualLimiter,asyncRoute(async(req,res)=>{
  if(!cpanelInvoicesEnabled())throw bad('cPanel checkout is paused. The administrator must enable direct payments and a receiving wallet before you can generate a payable invoice.',503);
  const name=manual.cleanDesiredName(req.body?.desired_name),plan=String(req.body?.plan_id||''),coin=nowpay.findCoin(req.body?.coin);
  const notes=String(req.body?.notes||'').trim().slice(0,400);const fallback=req.body?.fallback_allowed!==false;
  if(!name)throw bad('Enter a valid preferred domain or website name (3–100 characters).');
  if(!CPANEL_PLANS.includes(plan))throw bad('Choose one of the two available cPanel packages.');
  if(req.body?.period && req.body.period!=='monthly')throw bad('cPanel subscriptions are billed monthly.');
  if(!coin)throw bad('Choose a supported cryptocurrency and network.');
  const p=await query('SELECT * FROM plans WHERE id=$1 AND enabled=true',[plan]);if(!p.rows.length)throw bad('Select a valid cPanel plan.');
  const price=p.rows[0].price_month_cents;
  if(!Number.isInteger(price)||price<100)throw bad('The selected monthly plan has no valid USD price.');
  // A customer returning after timeout may submit the same plan again.
  // Return the existing unpaid invoice rather than generating a second address/ref.
  // Ownership is established with the authenticated user ID, not a client cart key.
  const existing=await query(`SELECT ${manualSelect} FROM manual_cpanel_orders
    WHERE user_id=$1 AND desired_name=$2 AND plan_id=$3 AND status='awaiting_payment'
    AND invoice_state IN ('ready','unavailable') ORDER BY created_at DESC LIMIT 1`,
    [req.user.id,name,plan]);
  if(existing.rows.length){
    const saved=existing.rows[0];
    return res.set('Cache-Control','no-store').json({order:cpanelOrderPublic(saved),
      reused:true,payment_ready:saved.invoice_state==='ready'&&!!saved.wallet_address,
      message:'Your existing unpaid cPanel invoice was restored. Resume its payment from your cart.'});
  }
  const id=crypto.randomUUID(),reference='HNC-'+crypto.randomBytes(14).toString('hex');
  await query(`INSERT INTO manual_cpanel_orders
    (id,user_id,desired_name,fallback_allowed,plan_id,notes,usd_cents,status,invoice_reference,pay_currency,invoice_state)
    VALUES($1,$2,$3,$4,$5,$6,$7,'awaiting_payment',$8,$9,'unavailable')`,
    [id,req.user.id,name,fallback,plan,notes,price,reference,coin.id]);
  const result=await issueCpanelPayment(id,req.user.id);
  notifyCpanel('created',{id,invoice_reference:reference,plan_id:plan,usd_cents:price,desired_name:name,pay_currency:coin.id});
  const saved=await query(`SELECT ${manualSelect} FROM manual_cpanel_orders WHERE id=$1 AND user_id=$2`,[id,req.user.id]);
  res.status(201).set('Cache-Control','no-store').json({order:cpanelOrderPublic(saved.rows[0]),payment_ready:result.ready});
}));
// QR codes are rendered on our own server, only for an authenticated customer
// viewing their own invoice. The QR encodes the exact address, not a USD amount.
app.get('/api/manual-cpanel/orders/:id/qr.svg',auth,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT wallet_address,invoice_state FROM manual_cpanel_orders
    WHERE id=$1 AND user_id=$2 AND wallet_address IS NOT NULL`,[req.params.id,req.user.id]);
  if(!r.rows.length||!['ready','paid'].includes(r.rows[0].invoice_state))throw bad('Payment QR is unavailable for this invoice.',404);
  let svg;
  try{svg=walletQrSvg(r.rows[0].wallet_address);}catch{throw bad('Receiving wallet QR could not be generated.',422);}
  res.set({'Cache-Control':'no-store','X-Content-Type-Options':'nosniff'}).type('image/svg+xml').send(svg);
}));
app.post('/api/manual-cpanel/orders/:id/invoice',auth,manualLimiter,asyncRoute(async(req,res)=>{
  const r=await query('SELECT id FROM manual_cpanel_orders WHERE id=$1 AND user_id=$2 AND invoice_state=$3 AND status=$4',
    [req.params.id,req.user.id,'unavailable','awaiting_payment']);
  if(!r.rows.length)throw bad('Invoice is not eligible for payment setup.',409);
  const result=await issueCpanelPayment(req.params.id,req.user.id);
  res.json({payment_ready:result.ready,message:result.reason||'Payment instructions ready.'});
}));
// A customer can remove an unpaid direct-wallet cPanel invoice from the
// active cart. This never cancels, reverses or refunds a blockchain transfer.
app.post('/api/manual-cpanel/orders/:id/cancel',auth,manualLimiter,asyncRoute(async(req,res)=>{
 if(req.body?.no_payment_sent!==true)throw bad('Confirm that you have not sent any cryptocurrency before cancelling.',400);
 const r=await query(`UPDATE manual_cpanel_orders SET status='cancelled',updated_at=now()
   WHERE id=$1 AND user_id=$2 AND status='awaiting_payment'
     AND tx_hash IS NULL AND paid_at IS NULL AND verified_at IS NULL
     AND (provider_status IS NULL OR provider_status NOT IN ('customer_reported_payment','finished','confirmed','partially_paid'))
   RETURNING id`,[req.params.id,req.user.id]);
 if(!r.rows.length)throw bad('This invoice cannot be cancelled automatically. If you sent funds or reported payment, contact support before proceeding.',409);
 res.set('Cache-Control','no-store').json({ok:true,message:'Unpaid cPanel invoice removed from your active cart. Its historical record is kept. Do not send funds to the old address.'});
}));
app.post('/api/manual-cpanel/orders/:id/check-payment',auth,manualLimiter,asyncRoute(async(req,res)=>{
  const r=await query('SELECT invoice_reference FROM manual_cpanel_orders WHERE id=$1 AND user_id=$2',[req.params.id,req.user.id]);
  if(!r.rows.length||!r.rows[0].invoice_reference)throw bad('Invoice not found.',404);
  res.set('Cache-Control','no-store').json(await cpanelPaymentStatus(r.rows[0].invoice_reference));
}));
app.post('/api/manual-cpanel/orders/:id/approve-name',auth,manualLimiter,asyncRoute(async(req,res)=>{
  if(req.body?.approved!==true)throw bad('Customer name approval required.');
  const r=await query(`UPDATE manual_cpanel_orders SET status='awaiting_payment',name_approved_at=now(),updated_at=now()
    WHERE id=$1 AND user_id=$2 AND status='awaiting_name_approval' AND fallback_allowed=true RETURNING id`,
    [req.params.id,req.user.id]);
  if(!r.rows.length)throw bad('No alternative name awaiting approval.',409);
  res.json({ok:true,message:'Alternative approved. Review the exact coin invoice and network before sending funds.'});
}));
app.post('/api/manual-cpanel/orders/:id/submit-payment',auth,manualLimiter,asyncRoute(async(req,res)=>{
  if(!manualEnabled())throw bad('Manual crypto deposits are not enabled. Do not send funds.',503);
  const tx=String(req.body?.tx_hash||'').trim();if(!manual.validTxHash(tx))throw bad('Enter a valid on-chain transaction hash (32–120 characters).');
  const r=await query(`UPDATE manual_cpanel_orders SET tx_hash=$3,status='payment_review',updated_at=now()
    WHERE id=$1 AND user_id=$2 AND status='awaiting_payment' AND invoice_reference IS NULL RETURNING id`,[req.params.id,req.user.id,tx]);
  if(!r.rows.length)throw bad('No quoted invoice awaiting payment, or proof already submitted.',409);
  notifyCpanel('reported',{id:req.params.id});
  res.json({ok:true,status:'payment_review',message:'Payment evidence received. Staff will verify it on-chain before activation is queued.'});
}));
app.post('/api/manual-cpanel/orders/:id/payment-sent',auth,manualLimiter,asyncRoute(async(req,res)=>{
  const tx=String(req.body?.tx_hash||'').trim();
  if(!manual.validTxHash(tx))throw bad('Enter your genuine blockchain transaction hash (32–120 characters).');
  // The proof is customer-provided, not payment confirmation. Only admins can mark paid.
  let r;
  try{
    r=await query(`UPDATE manual_cpanel_orders SET tx_hash=$3,provider_status='customer_reported_payment',payment_review_note=NULL,updated_at=now()
      WHERE id=$1 AND user_id=$2 AND status='awaiting_payment' AND invoice_state='ready' AND tx_hash IS NULL
      RETURNING id`,[req.params.id,req.user.id,tx]);
  }catch(e){if(e.code==='23505')throw bad('This transaction ID has already been submitted for a cPanel invoice.',409);throw e;}
  if(!r.rows.length)throw bad('Invoice is not ready or payment proof was already submitted.',409);
  notifyCpanel('reported',{id:req.params.id});
  res.set('Cache-Control','no-store').json({ok:true,status:'pending_review',message:'Transaction submitted successfully. Your cPanel order is pending payment verification. This is not a payment confirmation.'});
}));
app.post('/api/admin/manual-cpanel/orders/:id/confirm-direct-payment',auth,admin,asyncRoute(async(req,res)=>{
  if(req.body?.verified_on_chain!==true)throw bad('Independently verify the correct chain, destination address, USD-equivalent amount, and confirmations.');
  const transaction=String(req.body?.transaction_reference||'').trim();
  if(!manual.validTxHash(transaction))throw bad('Enter the genuine blockchain transaction ID you verified.');
  const c=await pool.connect();
  try{
    await c.query('BEGIN');
    const r=await c.query(`UPDATE manual_cpanel_orders SET status='pending',invoice_state='paid',tx_hash=$2,
      verified_at=now(),paid_at=now(),payment_verified_by=$3,
      provider_status='confirmed_direct',payment_review_note=NULL,updated_at=now()
      WHERE id=$1 AND status='awaiting_payment' AND invoice_state='ready' AND wallet_address IS NOT NULL
        AND (tx_hash IS NULL OR tx_hash=$2)
      RETURNING id`,[req.params.id,transaction,req.user.id]);
    if(!r.rows.length)throw bad('Invoice cannot be confirmed, or its submitted transaction ID does not match. Review the customer proof first.',409);
    await queueCpanelEventNotification(c,req.params.id,'cpanel_payment_confirmed',req.user.id);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  notifyCpanel('confirmed',{id:req.params.id});
  requestEmailFlush();
  res.set('Cache-Control','no-store').json({ok:true,message:'Payment confirmed on-chain; account is Pending activation. Customer has an inbox notice and a confirmation email queued.'});
}));
// When a customer mistypes a TX ID, staff can request a corrected proof;
// rejected hashes remain in a durable audit table rather than disappearing.
app.post('/api/admin/manual-cpanel/orders/:id/reject-payment-proof',auth,admin,asyncRoute(async(req,res)=>{
  const reason=String(req.body?.reason||'').trim();
  if(reason.length<12||reason.length>300)throw bad('Explain the required correction in 12–300 characters.');
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const row=await client.query(`SELECT tx_hash FROM manual_cpanel_orders
      WHERE id=$1 AND status='awaiting_payment' AND invoice_state='ready'
        AND provider_status='customer_reported_payment' AND tx_hash IS NOT NULL FOR UPDATE`,[req.params.id]);
    if(!row.rows.length)throw bad('Only reported payments awaiting review can be returned for correction.',409);
    await client.query(`INSERT INTO manual_cpanel_payment_rejections(id,order_id,transaction_hash,reason,reviewed_by)
      VALUES($1,$2,$3,$4,$5)`,[crypto.randomUUID(),req.params.id,row.rows[0].tx_hash,reason,req.user.id]);
    await client.query(`UPDATE manual_cpanel_orders SET tx_hash=NULL,provider_status='proof_rejected',payment_review_note=$2,updated_at=now()
      WHERE id=$1`,[req.params.id,reason]);
    await client.query('COMMIT');
  }catch(err){await client.query('ROLLBACK');throw err;}finally{client.release();}
  notifyCpanel('proof_rejected',{id:req.params.id});
  res.set('Cache-Control','no-store').json({ok:true,message:'Customer can now submit a corrected blockchain transaction ID.'});
}));
app.post('/api/manual-cpanel/orders/:id/reveal-password',auth,manualLimiter,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT secret_ciphertext FROM manual_cpanel_orders WHERE id=$1 AND user_id=$2 AND status IN ('ready','active')`,[req.params.id,req.user.id]);
  if(!r.rows.length||!r.rows[0].secret_ciphertext)throw bad('Password already viewed or not yet issued. Request a reset from support.',409);
  const password=manual.decryptPass(r.rows[0].secret_ciphertext,deliveryKey());
  const result=await query(`UPDATE manual_cpanel_orders SET secret_ciphertext=NULL,password_claimed_at=now(),updated_at=now()
    WHERE id=$1 AND user_id=$2 AND secret_ciphertext=$3 RETURNING id`,[req.params.id,req.user.id,r.rows[0].secret_ciphertext]);
  if(!result.rows.length)throw bad('Password already claimed.',409);
  res.set('Cache-Control','no-store').json({password,notice:'Copy your temporary password now. It will not be shown again. Change it immediately in cPanel.'});
}));
app.get('/api/admin/manual-cpanel/overview',auth,admin,asyncRoute(async(req,res)=>{
  // Lifetime figures must aggregate ALL invoice records, not just the 150 recent
  // orders displayed in the activation queue. Only verified payments are counted.
  const [orders,wallets,lifetime]=await Promise.all([
    query(`SELECT m.${manualSelect.split(',').join(',m.')},u.name customer_name,u.email customer_email
      FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id ORDER BY m.created_at DESC LIMIT 150`),
    query('SELECT network,wallet_address,enabled,updated_at FROM manual_cpanel_wallets ORDER BY network'),
    query(`SELECT COUNT(*)::int AS total_orders,
       COUNT(*) FILTER (WHERE paid_at IS NOT NULL AND invoice_state='paid' AND status IN ('pending','active'))::int AS confirmed_payments,
       COALESCE(SUM(usd_cents) FILTER (WHERE paid_at IS NOT NULL AND invoice_state='paid' AND status IN ('pending','active')),0)::bigint AS confirmed_gross_cents
      FROM manual_cpanel_orders`)]);
  const totals=lifetime.rows[0];
  res.set('Cache-Control','no-store').json({orders:orders.rows,wallets:wallets.rows,
    lifetime:{total_orders:Number(totals.total_orders),confirmed_payments:Number(totals.confirmed_payments),confirmed_gross_cents:Number(totals.confirmed_gross_cents)},
    coins:manual.COINS,payment_enabled:cpanelInvoicesEnabled(),delivery_enabled:!!deliveryKey(),telegram:{configured:cpanelTelegram.isConfigured()}});
}));
// Owner-only test: no real order is created and no payment status changes.
const telegramTestLimiter=rateLimit({windowMs:15*60*1000,limit:4,standardHeaders:'draft-7',legacyHeaders:false});
app.post('/api/admin/manual-cpanel/test-telegram',auth,admin,telegramTestLimiter,asyncRoute(async(req,res)=>{
  if (!cpanelTelegram.isConfigured()) throw bad('Telegram alerts are not configured. Add MANUAL_CPANEL_TELEGRAM_BOT_TOKEN and MANUAL_CPANEL_TELEGRAM_CHAT_ID in Render.',422);
  const result=await cpanelTelegram.sendEvent('test',{}, {appUrl:APP_URL});
  if (!result.ok) throw bad('Telegram test was not delivered. Open your bot in Telegram and tap Start, then check the chat ID and bot token in Render.',422);
  res.set('Cache-Control','no-store').json({ok:true,message:'Test alert delivered to your Telegram chat. New cPanel order alerts are enabled.'});
}));
app.post('/api/admin/test-activity-telegram',auth,ownerOnly,telegramTestLimiter,asyncRoute(async(req,res)=>{
  if(!adminTelegram.isConfigured())throw bad('Add MANUAL_CPANEL_TELEGRAM_BOT_TOKEN and MANUAL_CPANEL_TELEGRAM_CHAT_ID in Render first.',422);
  if(!adminTelegram.enabled())throw bad('Administrative Telegram notifications are disabled by HOSTNOVA_ADMIN_TELEGRAM_ALERTS=false.',422);
  const result=await adminTelegram.sendEvent('test',{},{appUrl:APP_URL});
  if(!result.ok)throw bad('Telegram test failed. Open your bot and press Start, then confirm the bot token and chat ID.',422);
  res.set('Cache-Control','no-store').json({ok:true,message:'Admin Telegram test delivered. Support tickets, domain requests, verified registrations and domain status events will send alerts.'});
}));
app.post('/api/admin/manual-cpanel/wallet',auth,admin,asyncRoute(async(req,res)=>{
  const network=String(req.body?.network||''),address=String(req.body?.wallet_address||'').trim(),enabled=req.body?.enabled===true;
  if(!manual.validWalletAddress(network,address))throw bad('Wallet address is invalid for the selected network. Check the network and address.');
  await query(`INSERT INTO manual_cpanel_wallets(network,wallet_address,enabled) VALUES($1,$2,$3)
    ON CONFLICT(network) DO UPDATE SET wallet_address=$2,enabled=$3,updated_at=now()`,[network,address,enabled]);
  res.json({ok:true,message:'Payment address saved. Existing invoices will keep their original address.'});
}));
app.post('/api/admin/manual-cpanel/orders/:id/quote',auth,admin,asyncRoute(async(req,res)=>{
  if(!manualEnabled())throw bad('Manual deposits are disabled. Configure ENABLE_MANUAL_CPANEL_DEPOSITS only when ready to accept funds.',503);
  const network=String(req.body?.network||''),coinAmount=String(req.body?.coin_amount||'').trim();
  const proposed=manual.cleanDesiredName(req.body?.proposed_name);
  if(!proposed)throw bad('Enter a valid proposed domain or website name first.');
  if(!manual.COINS[network]||!manual.validCoinAmount(coinAmount))throw bad('Select a supported chain and enter an exact coin amount.');
  const wallet=await query('SELECT wallet_address FROM manual_cpanel_wallets WHERE network=$1 AND enabled=true',[network]);
  if(!wallet.rows.length)throw bad('Enable an admin-controlled wallet for this network first.');
  const r=await query(`UPDATE manual_cpanel_orders SET network=$2,wallet_address=$3,coin_amount=$4,proposed_name=$5,
    name_approved_at=CASE WHEN desired_name=$5 THEN now() ELSE NULL END,
    status=CASE WHEN desired_name=$5 THEN 'awaiting_payment' ELSE 'awaiting_name_approval' END,updated_at=now()
    WHERE id=$1 AND status='awaiting_quote' AND (fallback_allowed=true OR desired_name=$5) RETURNING id`,
    [req.params.id,network,wallet.rows[0].wallet_address,coinAmount,proposed]);
  if(!r.rows.length)throw bad('Request is not new or customer disallowed a different name.',409);
  res.json({ok:true,message:'Quote saved. Customer must approve a different name before deposit instructions appear.'});
}));
app.post('/api/admin/manual-cpanel/orders/:id/verify',auth,admin,asyncRoute(async(req,res)=>{
  if(req.body?.verified_on_chain!==true)throw bad('Confirm that you checked the transaction on-chain, including chain, destination, amount and confirmations.');
  const r=await query(`UPDATE manual_cpanel_orders SET status='waitlist',verified_at=now(),updated_at=now()
    WHERE id=$1 AND status='payment_review' AND invoice_reference IS NULL RETURNING id`,[req.params.id]);
  if(!r.rows.length)throw bad('Only payments awaiting verification can enter the waitlist.',409);
  res.json({ok:true,message:'Payment verified. Customer is now in the cPanel setup waitlist.'});
}));
app.post('/api/admin/manual-cpanel/orders/:id/deliver',auth,admin,asyncRoute(async(req,res)=>{
  if(!deliveryKey())throw bad('MANUAL_CPANEL_SECRET_KEY is missing or invalid. Delivery is disabled.',503);
  const username=String(req.body?.username||'').trim().toLowerCase(),password=String(req.body?.temporary_password||'');
  if(!/^[a-z][a-z0-9]{1,15}$/.test(username))throw bad('cPanel username must be 2–16 lowercase letters/digits.');
  // www.server.com, server.com, http://..., and https://... all work.
  // Normalize and validate on the server: HTML input checks alone are insufficient.
  let url;
  try{url=normalizeCpanelLoginUrl(req.body?.login_url);}catch(error){throw bad(error.message);}
  if(password && (password.length<12||password.length>128))throw bad('Temporary password should be 12–128 characters.');
  // A new password is mandatory for initial activation. Existing active accounts can
  // change just their URL/username without retyping or resetting the password.
  // Passwords viewed once are removed from HostNova, so active edits also work
  // after the one-time secret has already been claimed.
  const encrypted=password ? manual.encryptPass(password,deliveryKey()) : null;
  const c=await pool.connect();
  let notification=null;
  try{
    await c.query('BEGIN');
    const before=await c.query(`SELECT status,cpanel_url,cpanel_username FROM manual_cpanel_orders WHERE id=$1 FOR UPDATE`,[req.params.id]);
    if(!before.rows.length||!['pending','active','waitlist','ready'].includes(before.rows[0].status))
      throw bad('Verify payment before publishing account access.',409);
    const wasActive=before.rows[0].status==='active';
    if(!wasActive && !encrypted)throw bad('A temporary password is required to activate a new cPanel account.');
    if(wasActive && before.rows[0].cpanel_url===url && before.rows[0].cpanel_username===username && !encrypted){
      await c.query('COMMIT');
      return res.json({ok:true,unchanged:true,message:'No changes to save. The active cPanel details remain unchanged.'});
    }
    const r=await c.query(`UPDATE manual_cpanel_orders SET cpanel_url=$2,cpanel_username=$3,
      secret_ciphertext=COALESCE($4::text,secret_ciphertext),
      password_claimed_at=CASE WHEN $4::text IS NULL THEN password_claimed_at ELSE NULL END,
      status='active',delivered_at=COALESCE(delivered_at,now()),updated_at=now(),
      renewal_due_at=COALESCE(renewal_due_at,now()+interval '1 month')
      WHERE id=$1 AND status IN ('pending','active','waitlist','ready') RETURNING id`,
      [req.params.id,url,username,encrypted]);
    if(!r.rows.length)throw bad('This cPanel account is no longer eligible for an update.',409);
    notification=wasActive?'cpanel_access_updated':'cpanel_delivered';
    await queueCpanelEventNotification(c,req.params.id,notification,req.user.id);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  notifyCpanel(notification==='cpanel_access_updated'?'updated':'delivered',{id:req.params.id});
  requestEmailFlush();
  res.json({ok:true,message:notification==='cpanel_access_updated'
    ? 'cPanel details updated. Customer notification saved and email queued; password stays protected.'
    : 'cPanel activated. Customer has an in-app notice and an email queued with login URL and username. The one-time password stays protected inside HostNova.'});
}));
// Administration: editable non-secret business settings. Secret API credentials stay in a server-side secret store.
app.get('/api/admin/settings',auth,admin,asyncRoute(async(req,res)=>{
  await refreshDomainCheckoutFlag();
  res.set('Cache-Control','no-store').json({domain_markup_percent:await currentDomainMarkup(),
    domain_checkout_enabled:domainCheckoutOn,domain_checkout_pause_reason:await platformSetting('domain_registrar_pause_reason',''),domain_checkout_environment_ready:domainCheckoutEnvironmentReady(),
    domain_payment_coins:await currentDomainCoins(),available_domain_coins:domainGatewayCoins(),domain_payment_provider:domainGateway(),domain_gateway_ready:domainGatewayReady(),
    support_email:await platformSetting('support_email',process.env.SUPPORT_EMAIL||'support@hostnova.world'),
    nowpayments_ready:nowpay.isReady(),oxapay_ready:oxapay.isReady(),resend_ready:emailOtpReady(),dynadot_ready:dynadot.configured(),
    cpanel_payments_enabled:cpanelPaymentsOn,cpanel_environment_enabled:process.env.ENABLE_DIRECT_CPANEL_PAYMENTS==='true',
    cpanel_security_ready:!!deliveryKey(),
    cpanel_wallets_ready:!!(await query('SELECT 1 FROM manual_cpanel_wallets WHERE enabled=true LIMIT 1')).rows.length,
    notice:'Settings update future quotes only. Existing invoices are never repriced.'});
}));
// Owner selects the ACTIVE domain gateway. Legacy NOWPayments invoices remain with NOWPayments.
// OxaPay hosted checkout lets buyers choose a coin on the provider page.
app.patch('/api/admin/domain-checkout',auth,admin,asyncRoute(async(req,res)=>{
 const enable=req.body?.enabled;
 const coins=req.body?.coins;
 if(typeof enable!=='boolean'||!Array.isArray(coins)||coins.length<1||coins.length>domainGatewayCoins().length)
   throw bad('Choose whether to accept new invoices and at least one valid currency/network.');
 const valid=[...new Set(coins.map(v=>String(v).toLowerCase()))];
 if(valid.length!==coins.length||valid.some(v=>!domainGatewayCoins().some(c=>c.id===v)))throw bad('Unknown or duplicate cryptocurrency.');
 if(enable&&!domainCheckoutEnvironmentReady())
   throw safeServiceError('Checkout prerequisites not ready: live Dynadot API and secret, domain gateway credentials, email OTP, HTTPS, ENABLE_DOMAIN_ORDERS=true and production mode are required.');
 if(enable&&!dynadot.enabledToSell())
   throw safeServiceError('Keep domain payments paused until Render ENABLE_DOMAIN_LIVE_REGISTRATION=true and the read-only Dynadot API checks succeed.');
 if(enable){
   const pauseReason=await platformSetting('domain_registrar_pause_reason','');
   if(pauseReason && req.body?.registrar_issue_resolved!==true)
     throw bad('Dynadot previously rejected a paid registration. Confirm the registrar issue is resolved and review affected paid orders before enabling new payments.',409);
   let credit;
   try{credit=await dynadot.accountBalance();}
   catch{throw safeServiceError('Dynadot balance cannot be verified. Open Domain Setup and fix API access before enabling live checkout.');}
   if(credit.available_cents<=0)throw safeServiceError('Dynadot prepaid credit is zero. Fund Dynadot before enabling customer domain payments.');
 }
 const c=await pool.connect();
 try{await c.query('BEGIN');
   for(const [key,value] of [['domain_checkout_enabled',String(enable)],['domain_payment_coins',JSON.stringify(valid)]])
    await c.query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES($1,$2,now())
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[key,value]);
   if(enable)await c.query(`DELETE FROM hostnova_settings WHERE setting_key='domain_registrar_pause_reason'`);
   await c.query('COMMIT');
 }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
 domainCheckoutOn=enable;
 res.set('Cache-Control','no-store').json({ok:true,enabled:enable,coins:valid,
   message:enable?'Domain checkout enabled. Paid orders automatically register using prepaid Dynadot credit ONLY when ENABLE_DOMAIN_LIVE_REGISTRATION=true.':'New domain invoices paused. Existing invoices remain valid and their payments will still be reconciled.'});
}));
app.patch('/api/admin/settings',auth,admin,asyncRoute(async(req,res)=>{
  const markup=Number(req.body?.domain_markup_percent);
  const mail=String(req.body?.support_email||'').trim().toLowerCase();
  try{pricePolicy.normalizeMarkup(markup);}catch{throw bad('Markup must be a whole percentage between 0 and 100.');}
  if(!emailOkay(mail)||mail.length>180)throw bad('Enter a valid support email address.');
  const client=await pool.connect();
  try{await client.query('BEGIN');
    await client.query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES('domain_markup_percent',$1,now())
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[String(markup)]);
    await client.query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES('support_email',$1,now())
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[mail]);
    await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  res.set('Cache-Control','no-store').json({ok:true,domain_markup_percent:markup,support_email:mail,
    message:'Business settings saved. New domain quotations use the updated markup.'});
}));

// Only the owner can change the storefront marketing and decide when direct
// cPanel invoices may expose a live crypto address. Do not use NOWPayments here.
app.get('/api/admin/banners',auth,admin,asyncRoute(async(req,res)=>{
  res.set('Cache-Control','no-store').json({banners:await currentBanners()});
}));
app.patch('/api/admin/banners',auth,admin,asyncRoute(async(req,res)=>{
  const index=Number(req.body?.index);
  if(!Number.isInteger(index)||index<0||index>=marketing.DEFAULT_BANNERS.length)throw bad('Invalid banner slot.');
  let banner;
  try{banner=marketing.validateBanner(req.body?.banner);}catch(e){throw bad(e.message);}
  const banners=await currentBanners();banners[index]=banner;
  await query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES('homepage_banners',$1,now())
      ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[JSON.stringify(banners)]);
  res.set('Cache-Control','no-store').json({ok:true,banners});
}));
app.patch('/api/admin/cpanel-payments',auth,admin,asyncRoute(async(req,res)=>{
  if(typeof req.body?.enabled!=='boolean')throw bad('Choose enable or disable.');
  const enabled=req.body.enabled;
  if(enabled){
    if(process.env.ENABLE_DIRECT_CPANEL_PAYMENTS!=='true')throw bad('Set ENABLE_DIRECT_CPANEL_PAYMENTS=true privately on Render before enabling checkout.');
    if(process.env.NODE_ENV==='production'&&!APP_URL.startsWith('https://'))throw bad('HTTPS is required for live checkout.');
    if(!deliveryKey())throw bad('MANUAL_CPANEL_SECRET_KEY must be configured for safe access delivery.');
    const wallets=await query('SELECT 1 FROM manual_cpanel_wallets WHERE enabled=true LIMIT 1');
    if(!wallets.rows.length)throw bad('Configure and enable at least one direct receiving wallet first.');
  }
  await query(`INSERT INTO hostnova_settings(setting_key,setting_value,updated_at) VALUES('cpanel_payments_enabled',$1,now())
    ON CONFLICT(setting_key) DO UPDATE SET setting_value=EXCLUDED.setting_value,updated_at=now()`,[String(enabled)]);
  cpanelPaymentsOn=enabled;
  res.set('Cache-Control','no-store').json({ok:true,enabled,message:enabled?'New cPanel invoices can now show direct crypto payment instructions.':'New cPanel payment instructions are paused. Existing invoices must still be honoured or handled through support.'});
}));
const CUSTOMER_ID=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const customerId=x=>CUSTOMER_ID.test(String(x||''));
app.get('/api/admin/users',auth,ownerOnly,asyncRoute(async(req,res)=>{
  const q=String(req.query.q||'').trim().slice(0,80);
  const page=Math.max(1,Math.min(50000,Number.parseInt(req.query.page,10)||1));
  const limit=25,offset=(page-1)*limit;
  const filters=`WHERE role='customer' AND ($1='' OR name ILIKE '%'||$1||'%' OR email ILIKE '%'||$1||'%' OR coalesce(username,'') ILIKE '%'||$1||'%')`;
  const result=await query(`SELECT id,name,username,email,phone,country,country_code,address,address_place_id,address_verified,created_at,email_verified_at,
    suspended_at,suspension_reason,
    (SELECT COUNT(*)::integer FROM manual_cpanel_orders m WHERE m.user_id=u.id) cpanel_orders,
    (SELECT COUNT(*)::integer FROM domain_orders d WHERE d.user_id=u.id) domain_orders,
    (SELECT COUNT(*)::integer FROM tickets t WHERE t.user_id=u.id) tickets,
    (SELECT MAX(last_activity_at) FROM sessions s WHERE s.user_id=u.id AND s.login_verified) last_seen
    FROM users u ${filters} ORDER BY created_at DESC LIMIT $2 OFFSET $3`,[q,limit,offset]);
  const count=await query(`SELECT count(*)::integer count FROM users ${filters}`,[q]);
  res.set('Cache-Control','no-store').json({users:result.rows,total:count.rows[0].count,page,limit});
}));
app.get('/api/admin/users/:id',auth,ownerOnly,asyncRoute(async(req,res)=>{
  const id=req.params.id;if(!customerId(id))throw bad('Invalid customer identifier.');
  const record=await query(`SELECT id,name,username,email,phone,country,country_code,address,address_place_id,address_verified,created_at,email_verified_at,suspended_at,suspension_reason
    FROM users WHERE id=$1 AND role='customer'`,[id]);
  if(!record.rows.length)throw bad('Customer not found.',404);
  const [cpanel,domains,tickets,wallet,actions,legacy]=await Promise.all([
    query(`SELECT id,invoice_reference,desired_name,plan_id,status,usd_cents,created_at FROM manual_cpanel_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,[id]),
    query(`SELECT id,reference,domain,status,payment_status,price_cents,created_at,expires_at,cancelled_at,registrant,registrant_place_id,registrant_address_verified FROM domain_orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,[id]),
    query(`SELECT id,subject,status,created_at FROM tickets WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,[id]),
    query(`SELECT balance_cents,updated_at FROM wallet_accounts WHERE user_id=$1`,[id]),
    query(`SELECT action,reason,created_at FROM admin_user_audit WHERE target_id=$1 ORDER BY created_at DESC LIMIT 15`,[id]),
    query(`SELECT id,domain,status,created_at FROM orders WHERE user_id=$1 ORDER BY created_at DESC LIMIT 20`,[id])
  ]);
  res.set('Cache-Control','no-store').json({user:record.rows[0],activity:{cpanel:cpanel.rows,domains:domains.rows,tickets:tickets.rows,legacy:legacy.rows,audit:actions.rows},wallet:wallet.rows[0]||{balance_cents:0}});
}));
app.post('/api/admin/users/:id/action',auth,ownerOnly,asyncRoute(async(req,res)=>{
  const id=req.params.id;if(!customerId(id))throw bad('Invalid customer identifier.');
  const action=String(req.body?.action||'');
  if(!['suspend','restore','signout'].includes(action))throw bad('Unsupported customer action.');
  const reason=String(req.body?.reason||'').trim().slice(0,400);
  if(action==='suspend' && reason.length<8)throw bad('Enter a reason (at least 8 characters) for suspension.');
  const c=await pool.connect();try{
    await c.query('BEGIN');
    const row=await c.query(`SELECT id,suspended_at FROM users WHERE id=$1 AND role='customer' FOR UPDATE`,[id]);
    if(!row.rows.length)throw bad('Customer not found.',404);
    if(action==='suspend')await c.query(`UPDATE users SET suspended_at=now(),suspension_reason=$2 WHERE id=$1`,[id,reason]);
    if(action==='restore')await c.query(`UPDATE users SET suspended_at=NULL,suspension_reason=NULL WHERE id=$1`,[id]);
    if(action!=='restore')await c.query(`DELETE FROM sessions WHERE user_id=$1`,[id]);
    await c.query(`INSERT INTO admin_user_audit(id,admin_id,target_id,action,reason) VALUES($1,$2,$3,$4,$5)`,[crypto.randomUUID(),req.user.id,id,action,reason]);
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  res.set('Cache-Control','no-store').json({ok:true,message:action==='suspend'?'Account suspended; active sessions revoked.':action==='restore'?'Account restored.':'User signed out on all devices.'});
}));
app.get('/api/admin/messages',auth,ownerOnly,asyncRoute(async(req,res)=>{
  const result=await query(`SELECT m.id,m.subject,m.body,m.audience,m.recipient_id,m.created_at,
    u.name recipient_name,u.email recipient_email,
    COALESCE(x.queued,0)::integer emails_total,COALESCE(x.accepted,0)::integer emails_accepted,
    COALESCE(x.failed,0)::integer emails_failed
    FROM admin_messages m LEFT JOIN users u ON m.recipient_id=u.id
    LEFT JOIN LATERAL (SELECT COUNT(*) queued,COUNT(*) FILTER (WHERE status='accepted') accepted,
      COUNT(*) FILTER (WHERE status='failed') failed FROM outbound_emails e
      WHERE e.source_id=m.id AND e.kind='admin_message') x ON true
    ORDER BY m.created_at DESC LIMIT 100`);
  res.set('Cache-Control','no-store').json({messages:result.rows,email_ready:Boolean(process.env.RESEND_API_KEY&&process.env.EMAIL_FROM)});
}));
const adminMessageLimiter=rateLimit({windowMs:60*60*1000,limit:30,standardHeaders:'draft-7',legacyHeaders:false});
app.post('/api/admin/messages',auth,ownerOnly,adminMessageLimiter,asyncRoute(async(req,res)=>{
  const audience=String(req.body?.audience||'');
  let recipientId=String(req.body?.recipient_id||'');
  const recipientEmail=String(req.body?.recipient_email||'').trim().toLowerCase();
  const subject=String(req.body?.subject||'').trim();
  const body=String(req.body?.body||'').trim();
  const sendEmail=req.body?.send_email===true;
  if(!['all','user'].includes(audience))throw bad('Select a message audience.');
  if(subject.length<3||subject.length>120)throw bad('Message subject must be 3–120 characters.');
  if(body.length<5||body.length>4000)throw bad('Message must be 5–4000 characters.');
  if(sendEmail && (!process.env.RESEND_API_KEY || !process.env.EMAIL_FROM))throw bad('Customer email delivery is not configured. Untick Send Email to publish only to the in-app inbox.',503);
  const c=await pool.connect();let id=crypto.randomUUID(),emailCount=0,emailWarning='';
  try{
    await c.query('BEGIN');
    let target=null;
    if(audience==='user'){
      if(recipientEmail){
        if(!emailOkay(recipientEmail))throw bad('Enter a valid customer email address.');
        const found=await c.query(`SELECT id,name,email,email_verified_at FROM users WHERE lower(email)=$1 AND role='customer'`,[recipientEmail]);
        if(!found.rows.length)throw bad('No registered customer has that email address.',404);
        target=found.rows[0];
      }else{
        if(!customerId(recipientId))throw bad('Choose a registered customer or enter their email.');
        const found=await c.query(`SELECT id,name,email,email_verified_at FROM users WHERE id=$1 AND role='customer'`,[recipientId]);
        if(!found.rows.length)throw bad('Customer not found.',404);
        target=found.rows[0];
      }
      recipientId=target.id;
    }
    await c.query(`INSERT INTO admin_messages(id,sender_id,recipient_id,audience,subject,body)
      VALUES($1,$2,$3,$4,$5,$6)`,[id,req.user.id,audience==='user'?recipientId:null,audience,subject,body]);
    if(sendEmail){
      // An email queue fault must not undo an in-app broadcast or prompt the
      // administrator to resend potentially duplicated announcements.
      await c.query('SAVEPOINT hn_message_email_queue');
      try{
        if(audience==='user'){
          if(!target.email_verified_at)throw bad('Customer email has not been verified. Send an in-app message instead.',409);
          await enqueueEmail(c,{eventKey:`admin_message/${id}/${recipientId}`,sourceId:id,recipient:target.email,
            kind:'admin_message',payload:{name:target.name,subject,body}});
          emailCount=1;
        }else{
          // Fetch all verified/active accounts once. Node-generated UUIDs and an
          // explicitly typed JSONB recordset avoid DB-specific UUID functions
          // and ambiguous parameter typing in the legacy INSERT SELECT.
          const recipients=await c.query(`SELECT id,name,email FROM users
            WHERE role='customer' AND email_verified_at IS NOT NULL AND suspended_at IS NULL
              AND created_at <= (SELECT created_at FROM admin_messages WHERE id=$1::uuid)
            ORDER BY id LIMIT $2`,[id,messageBroadcast.MAX_BROADCAST_EMAILS+1]);
          if(recipients.rows.length>messageBroadcast.MAX_BROADCAST_EMAILS)
            throw bad('Email broadcast is limited to 500 verified customers at a time. Untick email to publish the announcement in-app, or use a dedicated consent-based bulk-email service.',422);
          const rows=messageBroadcast.emailRows(recipients.rows,{messageId:id,subject,body});
          emailCount=rows.length;
          if(rows.length)await c.query(messageBroadcast.QUEUE_BROADCAST_EMAIL_SQL,[id,JSON.stringify(rows)]);
        }
      }catch(e){
        if(audience!=='all' || e.status)throw e;
        await c.query('ROLLBACK TO SAVEPOINT hn_message_email_queue');
        emailCount=0;
        const ref='HN-'+crypto.randomBytes(4).toString('hex').toUpperCase();
        console.error('HostNova broadcast email queue failure',{
          ref,code:/^[0-9A-Z]{5}$/.test(String(e.code||''))?e.code:'APPLICATION_ERROR',type:e.name||'Error'
        });
        emailWarning=` Email copies could not be queued. The in-app announcement was published. Check Render logs using reference ${ref}.`;
      }
      await c.query('RELEASE SAVEPOINT hn_message_email_queue');
    }
    await c.query('COMMIT');
  }catch(e){await c.query('ROLLBACK');throw e;}finally{c.release();}
  if(emailCount)requestEmailFlush();
  res.status(201).set('Cache-Control','no-store').json({ok:true,id,email_queued:emailCount,email_queue_warning:Boolean(emailWarning),
    message: `Message saved in the HostNova customer inbox.${emailWarning|| (sendEmail?` Email queued for ${emailCount} verified customer${emailCount===1?'':'s'} (provider delivery is tracked separately).`: ' No emails requested.')}`});
}));
app.post('/api/admin/messages/:id/retry-emails',auth,ownerOnly,adminMessageLimiter,asyncRoute(async(req,res)=>{
  if(!customerId(req.params.id))throw bad('Invalid message reference.',400);
  const updated=await query(`UPDATE outbound_emails SET status='pending',attempts=0,
    available_at=now(),claimed_at=NULL,last_error=NULL,updated_at=now()
    WHERE source_id=$1 AND kind='admin_message' AND status='failed' RETURNING id`,[req.params.id]);
  if(updated.rows.length)requestEmailFlush();
  res.set('Cache-Control','no-store').json({ok:true,queued:updated.rows.length,
    message: updated.rows.length?`${updated.rows.length} failed email(s) queued for retry.`:'There are no failed email copies for this message.'});
}));
app.get('/api/my/messages',auth,asyncRoute(async(req,res)=>{
  const rows=await query(`SELECT m.id,m.subject,m.body,m.audience,m.created_at,r.read_at
    FROM admin_messages m LEFT JOIN admin_message_reads r ON r.message_id=m.id AND r.user_id=$1
    WHERE (m.audience='user' AND m.recipient_id=$1) OR
      (m.audience='all' AND m.created_at >= (SELECT created_at FROM users WHERE id=$1))
    ORDER BY m.created_at DESC LIMIT 100`,[req.user.id]);
  res.set('Cache-Control','no-store').json({messages:rows.rows,unread:rows.rows.filter(x=>!x.read_at).length});
}));
app.post('/api/my/messages/:id/read',auth,asyncRoute(async(req,res)=>{
  const id=req.params.id;if(!customerId(id))throw bad('Invalid message reference.');
  const msg=await query(`SELECT id FROM admin_messages m WHERE m.id=$1 AND
    ((m.audience='user' AND m.recipient_id=$2) OR (m.audience='all' AND m.created_at>=(SELECT created_at FROM users WHERE id=$2)))`,[id,req.user.id]);
  if(!msg.rows.length)throw bad('Message not found.',404);
  await query(`INSERT INTO admin_message_reads(message_id,user_id) VALUES($1,$2) ON CONFLICT DO NOTHING`,[id,req.user.id]);
  res.set('Cache-Control','no-store').json({ok:true});
}));

// Read-only administrator timeline. Sources are persistent UTC timestamps saved
// by PostgreSQL at event creation; never synthesize arrival times from page load.
app.get('/api/admin/activity',auth,admin,asyncRoute(async(req,res)=>{
  const r=await query(`SELECT kind,occurred_at,customer_email,details,reference,status FROM (
    SELECT 'support_new' AS kind,t.created_at AS occurred_at,u.email AS customer_email,
      t.subject AS details,t.id::text AS reference,t.status AS status
      FROM tickets t JOIN users u ON u.id=t.user_id ORDER BY t.created_at DESC LIMIT 30
  ) tickets_recent
  UNION ALL
  SELECT * FROM (SELECT 'cpanel_order',m.created_at,u.email,m.desired_name,m.id::text,m.status
    FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id ORDER BY m.created_at DESC LIMIT 30) cpanel_recent
  UNION ALL
  SELECT * FROM (SELECT 'cpanel_payment',m.verified_at,u.email,m.desired_name,m.id::text,m.status
    FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id WHERE m.verified_at IS NOT NULL ORDER BY m.verified_at DESC LIMIT 30) payments_recent
  UNION ALL
  SELECT * FROM (SELECT 'cpanel_active',m.delivered_at,u.email,m.desired_name,m.id::text,m.status
    FROM manual_cpanel_orders m JOIN users u ON u.id=m.user_id WHERE m.delivered_at IS NOT NULL ORDER BY m.delivered_at DESC LIMIT 30) activations_recent
  UNION ALL
  SELECT * FROM (SELECT 'domain_order',d.created_at,u.email,d.domain,d.reference,d.status
    FROM domain_orders d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 30) domains_recent
  UNION ALL
  SELECT * FROM (SELECT 'domain_registered',d.registered_at,u.email,d.domain,d.reference,d.status
    FROM domain_orders d JOIN users u ON u.id=d.user_id WHERE d.registered_at IS NOT NULL ORDER BY d.registered_at DESC LIMIT 30) domains_registered
  UNION ALL
  SELECT * FROM (SELECT 'domain_enquiry',d.created_at,u.email,d.domain,d.id::text,d.status
    FROM domain_requests d JOIN users u ON u.id=d.user_id ORDER BY d.created_at DESC LIMIT 30) enquiries_recent
  UNION ALL
  SELECT * FROM (SELECT 'customer_joined',u.created_at,u.email,u.name,u.id::text,'registered'
    FROM users u WHERE u.role='customer' ORDER BY u.created_at DESC LIMIT 30) customers_recent
  ORDER BY occurred_at DESC LIMIT 60`);
  res.set('Cache-Control','private, no-store').json({activity:r.rows,timezone:'Africa/Lagos'});
}));
app.get('/api/admin/overview',auth,admin,asyncRoute(async(req,res)=>{
  const [u,o,p,d,t,renewals,walletSummary,walletTopups]=await Promise.all([
    query('SELECT COUNT(*)::integer count FROM users WHERE role=$1',['customer']),
    query('SELECT o.*,u.name customer_name,u.email customer_email,p.name plan_name FROM orders o JOIN users u ON o.user_id=u.id JOIN plans p ON p.id=o.plan_id ORDER BY o.created_at DESC LIMIT 100'),
    query("SELECT * FROM plans WHERE id IN ('bulletproof','bulletproof-ip') ORDER BY price_month_cents"),
    query('SELECT d.*,u.name customer_name,u.email customer_email FROM domain_requests d JOIN users u ON d.user_id=u.id ORDER BY d.created_at DESC LIMIT 100'),
    query("SELECT count(*)::integer count FROM tickets WHERE status IN ('open','waiting_for_customer')"),
    query("SELECT count(*)::integer count FROM payments WHERE kind='renewal' AND status='success' AND applied_at IS NULL"),
    query(`SELECT COALESCE(SUM(balance_cents),0)::bigint outstanding_cents,
      COUNT(*)::integer funded_accounts FROM wallet_accounts WHERE balance_cents>0`),
    query(`SELECT w.reference,w.amount_usd_cents,w.status,w.provider_status,w.pay_currency,w.created_at,u.email customer_email,u.name customer_name
      FROM wallet_topups w JOIN users u ON u.id=w.user_id ORDER BY w.created_at DESC LIMIT 40`)
  ]);
  res.json({customers:u.rows[0].count,orders:o.rows,plans:p.rows.map(planForUi),domain_requests:d.rows,open_tickets:t.rows[0].count,telegram_support:telegramSupport.status(),telegram_admin:adminTelegram.status(),unapplied_renewals:renewals.rows[0].count,
    wallet_summary:{outstanding_cents:Number(walletSummary.rows[0].outstanding_cents),funded_accounts:walletSummary.rows[0].funded_accounts,needs_review:walletTopups.rows.filter(x=>x.status==='needs_review').length},
    wallet_topups:walletTopups.rows.map(t=>({...t,amount_usd_cents:Number(t.amount_usd_cents)}))});
}));
app.patch('/api/admin/plans/:id',auth,admin,asyncRoute(async(req,res)=>{
  if(!CPANEL_PLANS.includes(req.params.id))throw bad('Only the two Bulletproof cPanel packages can be edited.',400);
  const month=Number(req.body?.price_month_cents),enabled=req.body?.enabled;
  if(!Number.isSafeInteger(month)||month<100||month>10000000||typeof enabled!=='boolean')throw bad('Monthly USD price must be between $1 and $100,000.');
  const r=await query('UPDATE plans SET price_month_cents=$2,enabled=$3 WHERE id=$1 RETURNING *',[req.params.id,month,enabled]);
  if(!r.rows.length)throw bad('Package not found.',404);res.json({plan:planForUi(r.rows[0])});
}));
app.post('/api/admin/orders/:id/provision',auth,admin,asyncRoute(async(req,res)=>{
  const r=await query('SELECT status,provision_status FROM orders WHERE id=$1',[req.params.id]);if(!r.rows.length)throw bad('Order not found.',404);
  if(r.rows[0].status!=='paid'||r.rows[0].provision_status!=='pending')throw bad('Order must be paid and pending setup. Do not blindly retry an uncertain WHM operation.',409);
  res.json(await attemptProvision(req.params.id));
}));
app.post('/api/admin/orders/:id/recheck-and-retry',auth,admin,asyncRoute(async(req,res)=>{
  if(req.body?.confirmed_absent_in_whm!==true)throw bad('First inspect WHM: you must confirm the account was NOT created.');
  const r=await query("UPDATE orders SET provision_status='pending',provision_error=NULL WHERE id=$1 AND status='paid' AND provision_status='needs_review' RETURNING id",[req.params.id]);
  if(!r.rows.length)throw bad('Only paid orders needing review can be retried.',409);
  res.json(await attemptProvision(req.params.id));
}));
app.post('/api/admin/orders/:id/mark-active',auth,admin,asyncRoute(async(req,res)=>{
  const username=String(req.body?.cpanel_username||'').trim().toLowerCase();
  if(!/^[a-z][a-z0-9]{1,15}$/.test(username))throw bad('Enter an existing WHM account username (2–16 lowercase letters/numbers).');
  const r=await query("UPDATE orders SET cpanel_username=$2,provision_status='active',status='active',provision_error=NULL,activated_at=now(),expires_at=CASE WHEN billing_period='yearly' THEN now()+interval '1 year' ELSE now()+interval '1 month' END WHERE id=$1 AND status='paid' AND provision_status IN ('pending','needs_review') RETURNING id",[req.params.id,username]);
  if(!r.rows.length)throw bad('Only paid orders awaiting activation can be marked active.',409);
  res.json({message:'Marked active. Admin is responsible for verifying the WHM account exists.'});
}));
app.patch('/api/admin/domain-requests/:id',auth,admin,asyncRoute(async(req,res)=>{
  if(!['new','contacted','completed','closed'].includes(req.body?.status))throw bad('Invalid status.');
  const r=await query('UPDATE domain_requests SET status=$2 WHERE id=$1 RETURNING id',[req.params.id,req.body.status]);if(!r.rows.length)throw bad('Request not found.',404);res.json({ok:true});
}));
// Dedicated administration document, sharing the authenticated sign-in session with customers.
// Role-checked admin APIs are the security boundary; the client additionally redirects unauthorised views.
app.get('/admin',(req,res)=>res.set('Cache-Control','no-store').sendFile(path.join(__dirname,'public/admin.html')));
// Authentication screens and their JavaScript must not be stale after a GitHub/Render deployment.
// Static images can be cached; JS/CSS/HTML are fetched fresh on each navigation.
app.use(express.static(path.join(__dirname,'public'),{
  extensions:['html'],
  maxAge:0,
  setHeaders:(res,filePath)=>{
    if(/\.(?:js|css|html)$/i.test(filePath))res.setHeader('Cache-Control','no-store');
    else res.setHeader('Cache-Control','public, max-age=3600');
  }
}));
app.get('*',(req,res)=>res.set('Cache-Control','no-store').sendFile(path.join(__dirname,'public/index.html')));
app.use((err,req,res,next)=>outError(res,err));
async function start(){
  try{await initDb();}catch(e){schemaError=errorMessage(e);console.error('Database initialization failed:',schemaError);}
  const port=Number(process.env.PORT||3000);
  app.listen(port,'0.0.0.0',()=>console.log(`${BRAND} ready on port ${port} (${APP_URL})`));
  if(!dbReady)return;
  // Webhooks, manual payment checks and in-app events still run immediately.
  // Only backup reconciliation becomes less frequent when the site is idle.
  if(neonEcoMode){
    // One combined wake-up per 30 minutes, instead of email checks every 8s
    // and registrar reconciliation every 90s. All paid states stay persisted.
    setInterval(()=>{
      void sweepDomainPayments().catch(()=>console.warn('Periodic payment check needs review'));
      void flushOutboundEmails().catch(()=>console.warn('HostNova mail queue retry needed'));
    },30*60*1000).unref();
  }else{
    setInterval(()=>void sweepDomainPayments().catch(()=>console.warn('Periodic payment check needs review')),90000).unref();
    setInterval(()=>void flushOutboundEmails().catch(()=>console.warn('HostNova mail queue retry needed')),8000).unref();
  }
  // Boot reconciliation catches transactions missed during server restarts.
  void sweepDomainPayments().catch(()=>console.warn('Startup payment reconciliation needs review'));
  requestEmailFlush();
  try{await telegramSupport.start({pool,ready:dbReady});}catch(e){console.warn('Telegram support not started:',e.code||'CONFIGURATION_ERROR');}
}
if(require.main===module)start();
module.exports={app,initDb,start};
