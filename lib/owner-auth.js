'use strict';
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const format=/^[0-9a-f]{32}:[0-9a-f]{128}$/i;
function ownerConfig(env){
 const email=String(env.ADMIN_EMAIL||'').trim().toLowerCase();
 const hash=String(env.ADMIN_PASSWORD_HASH||'').trim();
 if(!email&&!hash)return null;
 if(!/^\S+@\S+\.\S+$/.test(email)||email.length>254||!format.test(hash))
   throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD_HASH must both be set with a valid email and generated scrypt hash.');
 return {email,hash,name:String(env.ADMIN_NAME||'HostNova Owner').trim().slice(0,100)||'HostNova Owner'};
}
function safeOwnerConfig(env){try{return ownerConfig(env);}catch{return null;}}
function fingerprint(c){return crypto.createHash('sha256').update(c.email+'|'+c.hash).digest('hex');}
async function makeHash(password){
 if(typeof password!=='string'||password.length<14||password.length>128)throw new Error('Password must be 14–128 characters.');
 const salt=crypto.randomBytes(16).toString('hex');
 const digest=await scrypt(password,salt,64);
 return salt+':'+digest.toString('hex');
}
async function verifyHash(password,hashed){
 if(typeof password!=='string'||password.length>128||!format.test(String(hashed||'')))return false;
 const [salt,hash]=hashed.split(':');
 const expected=Buffer.from(hash,'hex');
 const actual=await scrypt(password,salt,64);
 return expected.length===actual.length&&crypto.timingSafeEqual(expected,actual);
}
module.exports={ownerConfig,safeOwnerConfig,fingerprint,makeHash,verifyHash};
