'use strict';
require('dotenv').config();
const dynadot=require('../lib/dynadot');
(async()=>{
 console.log('HostNova Dynadot API safe diagnostic (secrets not shown)');
 console.log('Mode:',dynadot.mode().toUpperCase());
 console.log('API key:',dynadot.configured()?'configured':'not configured');
 if(!dynadot.configured()){console.log('Open Dynadot Tools > API and add its sandbox key to .env.');return;}
 const result=(await dynadot.search(['hostnovasample.com']));
 for(const r of result)console.log(`${r.domain}: ${r.availability}; ${r.cost_cents?'USD '+(r.cost_cents/100).toFixed(2):'no safe USD cost'}; ${r.premium?'premium':'standard/unknown'}; mode ${r.environment}`);
 console.log('This diagnostic does NOT purchase domains. Sandbox results are simulated.');
})().catch(()=>{console.error('Dynadot could not complete the test. Check credentials, allowed IP and API access.');process.exitCode=1;});
