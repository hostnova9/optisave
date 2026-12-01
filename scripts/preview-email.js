'use strict';
const fs=require('node:fs');
const path=require('node:path');
const {renderEmail}=require('../lib/email-template');
const out=path.resolve(__dirname,'../HOSTNOVA-EMAIL-DESIGN-PREVIEW.html');
// This uses example details only; never include a real OTP or an address in previews.
const html=renderEmail({name:'Alex',code:'123456'}).html
 .replace('cid:hostnova-email-logo','public/assets/hostnova-email-logo.png');
fs.writeFileSync(out,html,'utf8');
console.log('Local design preview:',out);
