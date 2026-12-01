'use strict';
require('dotenv').config();
const {configured}=require('../lib/email-otp');
function yes(b){return b?'CONFIGURED':'MISSING / DISABLED';}
console.log('HostNova launch preparation (no API keys shown)');
console.log('Neon DATABASE_URL:',yes(Boolean(process.env.DATABASE_URL)));
console.log('Administrator: run CHECK-HOSTNOVA-ADMIN.bat to check DB role');
console.log('Public HTTPS APP_URL:',yes(String(process.env.APP_URL||'').startsWith('https://')));
console.log('Email OTP + Resend sender:',yes(configured(process.env)));
console.log('Dynadot Production Key:',yes(process.env.DYNADOT_MODE==='live'&&Boolean(process.env.DYNADOT_API_KEY)));
console.log('Dynadot REST Secret:',yes(Boolean(process.env.DYNADOT_SECRET_KEY)));
console.log('NOWPayments API/IPN:',yes(Boolean(process.env.NOWPAYMENTS_API_KEY&&process.env.NOWPAYMENTS_IPN_SECRET)));
console.log('Domain selling explicitly enabled:',yes(process.env.ENABLE_DOMAIN_ORDERS==='true'&&process.env.ENABLE_DOMAIN_LIVE_REGISTRATION==='true'));
console.log('Direct cPanel invoices enabled:',yes(process.env.ENABLE_DIRECT_CPANEL_PAYMENTS==='true'));
console.log('IMPORTANT: Configured does not mean the service was tested or approved. Keep live domain registration disabled until end-to-end tests pass.');
