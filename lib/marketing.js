'use strict';
// Editable copy only. This product is subject to applicable laws, abuse rules
// and the host's acceptable-use policy; no unlawful-content immunity is claimed.
const DEFAULT_BANNERS = Object.freeze([
 {eyebrow:'01 / BULLETPROOF CPANEL',head:'Bulletproof Anti-Red',accent:'cPanel hosting.',body:'Flexible monthly hosting with individual cPanel access. Monthly hosting with individual cPanel access. Activation after confirmed payment. Subject to acceptable-use terms.',tag:'MONTHLY CPANEL',art:'▣',action:'go-hosting',button:'View cPanel plans',enabled:true},
 {eyebrow:'02 / EXTRA IP OPTION',head:'Need another IP?',accent:'Choose extra IP.',body:'Upgrade to Bulletproof cPanel with an additional IP with admin-controlled monthly pricing, subject to availability and provisioning.',tag:'EXTRA IP OPTION',art:'◈',action:'go-hosting',button:'Compare packages',enabled:true},
 {eyebrow:'03 / DOMAIN REGISTRATION',head:'Find your domain.',accent:'Build your presence.',body:'Search names through Dynadot and keep your domain registration separate from hosting.',tag:'DOMAINS',art:'◎',action:'domain-focus',button:'Search domains',enabled:true},
 {eyebrow:'04 / SUPPORT',head:'One dashboard.',accent:'Your control.',body:'Review invoices, request hosting activation and follow up with HostNova support in one place.',tag:'SUPPORT',art:'✧',action:'go-support',button:'Contact support',enabled:true}
]);
const PUBLIC_PLANS = Object.freeze([
 {id:'bulletproof',name:'Bulletproof cPanel',subtitle:'Anti-red hosting · subject to AUP',storage:'cPanel hosting',websites:'1 hosting account',price_month_cents:3000,price_year_cents:36000,features:['Individual cPanel access','Manual activation after confirmed payment','Terms and acceptable-use policy apply'],enabled:true},
 {id:'bulletproof-ip',name:'Bulletproof cPanel + Extra IP',subtitle:'Extra IP subject to availability',storage:'cPanel + extra IP',websites:'1 hosting account',price_month_cents:4500,price_year_cents:54000,features:['Individual cPanel access','Additional IP subject to assignment','Manual activation after confirmed payment'],enabled:true}
]);
const TEXT_LIMITS={eyebrow:65,head:68,accent:68,body:320,tag:40,button:48};
const ACTIONS=new Set(['go-hosting','domain-focus','go-support','go-billing']);
function validateBanner(v){
 if(!v||typeof v!=='object'||Array.isArray(v))throw Error('A banner object is required.');
 const out={};
 for(const [key,max] of Object.entries(TEXT_LIMITS)){
   if(typeof v[key]!=='string'||!v[key].trim()||v[key].length>max)throw Error(`Banner ${key} must contain 1–${max} characters.`);
   out[key]=v[key].trim();
 }
 if(!ACTIONS.has(v.action))throw Error('Choose a supported banner button destination.');
 if(typeof v.enabled!=='boolean')throw Error('Banner visibility must be true or false.');
 out.action=v.action;out.enabled=v.enabled;
 out.art=['▣','◈','◎','✧'].includes(v.art)?v.art:'✦';
 return out;
}
function parseBanners(value){
 try{const raw=JSON.parse(value);if(!Array.isArray(raw)||raw.length!==4)return DEFAULT_BANNERS.map(x=>({...x}));return raw.map(validateBanner);}
 catch{return DEFAULT_BANNERS.map(x=>({...x}));}
}
module.exports={DEFAULT_BANNERS,PUBLIC_PLANS,validateBanner,parseBanners};
