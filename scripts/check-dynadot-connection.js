'use strict';
require('dotenv').config();
const dd=require('../lib/dynadot');
async function run(){
 console.log('HOSTNOVA - DYNADOT CONNECTION TEST (READ ONLY)');
 console.log('Environment:',dd.mode().toUpperCase());
 console.log('API key present:',dd.configured()?'YES':'NO');
 if(!dd.configured()){console.log('RESULT: Add the matching Production or Sandbox API key to .env.');return;}
 for(const task of [
   ['Exact-name availability',async()=>{const v=(await dd.search(['hostnovasample.com']))[0];return `${v.availability}, quoted USD cost: ${v.cost_cents===null?'unavailable':'$'+(v.cost_cents/100).toFixed(2)}`;}],
   ['TLD pricing catalogue',async()=>{const v=await dd.tldPrices();return `${Object.keys(v).length} priced extensions; .com: ${v.com?.register_cents?'$'+(v.com.register_cents/100).toFixed(2):'unavailable'}`;}]
 ]){
  try{console.log(task[0]+': OK - '+await task[1]());}
  catch(e){console.log(task[0]+': ERROR - '+(e.reason||'PROVIDER_FAILURE')+(e.httpStatus?' (HTTP '+e.httpStatus+')':''));}
 }
 console.log('If HTTP 401/403: confirm correct environment, key and Dynadot Tools > API allowlisted PUBLIC IPv4.');
 console.log('If HTTP 429: wait for rate-limit reset. If timeout: check firewall and Internet access.');
 console.log('No registrations or charges were made; keys and response bodies were not printed.');
}
run().catch(()=>{console.error('Unexpected connection test failure; private credentials were not printed.');process.exitCode=1;});
