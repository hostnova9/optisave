'use strict';
const crypto=require('node:crypto');
const COINS=Object.freeze({BTC:{label:'Bitcoin · Bitcoin mainnet',ticker:'BTC'},USDT_TRC20:{label:'USDT · Tron (TRC20)',ticker:'USDT'},USDT_ERC20:{label:'USDT · Ethereum (ERC20)',ticker:'USDT'},ETH:{label:'Ethereum · Ethereum mainnet',ticker:'ETH'},LTC:{label:'Litecoin · Litecoin mainnet',ticker:'LTC'}});
function cleanDesiredName(v){const s=String(v||'').trim().toLowerCase();return /^(?=.{3,100}$)[a-z0-9](?:[a-z0-9.-]*[a-z0-9])?$/.test(s) && !s.includes('..')?s:null;}
function validWalletAddress(network,address){const v=String(address||'').trim();if(!COINS[network]||v.length<25||v.length>125||/\s/.test(v))return false;
 if(network==='USDT_TRC20')return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(v);
 if(network==='ETH'||network==='USDT_ERC20')return /^0x[0-9a-fA-F]{40}$/.test(v);
 if(network==='BTC')return /^(?:bc1[ac-hj-np-z02-9]{11,87}|[13][1-9A-HJ-NP-Za-km-z]{25,35})$/.test(v.toLowerCase()) || /^[13][1-9A-HJ-NP-Za-km-z]{25,35}$/.test(v);
 return /^(?:[LM3][1-9A-HJ-NP-Za-km-z]{25,35}|ltc1[ac-hj-np-z02-9]{11,87})$/.test(v.toLowerCase()) || /^[LM3][1-9A-HJ-NP-Za-km-z]{25,35}$/.test(v);
}
function validCoinAmount(v){return typeof v==='string'&&/^\d{1,9}(?:\.\d{1,8})?$/.test(v)&&Number(v)>0&&Number(v)<1e9;}
function validTxHash(v){return typeof v==='string'&&/^[0-9a-zA-Z]{32,120}$/.test(v.trim());}
function keyFromEnv(raw){if(!raw)return null;const b=Buffer.from(raw,'base64');return b.length===32?b:null;}
function encryptPass(secret,key){if(!key||typeof secret!=='string'||secret.length<12||secret.length>128)throw new Error('Encryption key and a strong temporary password are required.');const iv=crypto.randomBytes(12);const c=crypto.createCipheriv('aes-256-gcm',key,iv);const ciphertext=Buffer.concat([c.update(secret,'utf8'),c.final()]);return Buffer.concat([iv,c.getAuthTag(),ciphertext]).toString('base64');}
function decryptPass(input,key){if(!key)throw new Error('Encryption key not configured.');const b=Buffer.from(input,'base64');if(b.length<29)throw new Error('Invalid encrypted password.');const d=crypto.createDecipheriv('aes-256-gcm',key,b.subarray(0,12));d.setAuthTag(b.subarray(12,28));return Buffer.concat([d.update(b.subarray(28)),d.final()]).toString('utf8');}
module.exports={COINS,cleanDesiredName,validWalletAddress,validCoinAmount,validTxHash,keyFromEnv,encryptPass,decryptPass};
