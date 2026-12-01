'use strict';
const {validDomain}=require('./core');
const DOMAIN_EXTENSIONS = Object.freeze([".com", ".net", ".org", ".com.ng", ".ng", ".co.uk", ".co", ".io", ".ai", ".app", ".dev", ".world", ".site", ".online", ".store", ".xyz", ".uk", ".info", ".biz", ".me", ".us", ".tech", ".shop", ".cloud", ".digital", ".website", ".blog", ".space", ".pro", ".agency", ".services", ".solutions", ".design", ".studio", ".media", ".live", ".today", ".group", ".company", ".email", ".network", ".global", ".fun", ".one", ".art"]);
function suggestions(input) {
 const value=String(input||'').toLowerCase().trim().replace(/^https?:\/\//,'').replace(/^www\./,'').split('/')[0].replace(/\.$/,'');
 const exact=validDomain(value)?value:null;
 const extension=[...DOMAIN_EXTENSIONS].sort((a,b)=>b.length-a.length).find(t=>exact?.endsWith(t));
 const label=(extension?value.slice(0,-extension.length):exact?value.split('.')[0]:value).replace(/[^a-z0-9-]/g,'').replace(/^-+|-+$/g,'');
 if(!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(label))return [];
 return [...new Set([...(exact?[exact]:[]),...DOMAIN_EXTENSIONS.map(t=>label+t).filter(validDomain)])];
}
function tldOf(domain,known){
 const tlds=known||DOMAIN_EXTENSIONS.map(t=>t.slice(1));
 return [...tlds].sort((a,b)=>b.length-a.length).find(t=>String(domain).toLowerCase().endsWith('.'+String(t).toLowerCase()))||null;
}
module.exports={DOMAIN_EXTENSIONS,suggestions,tldOf};
