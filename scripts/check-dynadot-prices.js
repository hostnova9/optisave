'use strict';
require('dotenv').config();
const dd=require('../lib/dynadot');
(async()=>{
 console.log('HostNova v4.8 — Dynadot ONLY, safe price check');
 console.log('Mode:',dd.mode(),'| API:',dd.configured()?'configured':'MISSING');
 if(!dd.configured()){console.log('Add your Dynadot sandbox key to the NEW .env file.');return;}
 const costs=await dd.tldPrices();
 console.log('These are',dd.mode()==='live'?'YOUR ACCOUNT provider costs':'SANDBOX SIMULATIONS','in USD; no registration will be made.');
 let markup=25;
 if(process.env.DATABASE_URL){
  const {Pool}=require('pg');const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
  try{const r=await pool.query("SELECT setting_value FROM hostnova_settings WHERE setting_key='domain_markup_percent'");
    if(r.rows.length)markup=Number(r.rows[0].setting_value);
  }catch(e){console.warn('Could not read saved admin markup; using initial 25% default.');}
  finally{await pool.end();}
 }
 console.log('Current HostNova markup:',markup+'% (edit in Admin Centre)');
 const names=['com','net','org','online','site','store','io','world','co','app','ng','com.ng'];
 console.log('Extension | Registrar registration | HostNova first year | Registrar renewal | HostNova renewal');
 const val=n=>n==null?'unavailable':'$'+(n/100).toFixed(2);
 for(const name of names){const p=costs[name];const reg=p?.register_cents,ren=p?.renew_cents;
   console.log('.'+name+' | '+val(reg)+' | '+val(reg==null?null:Math.ceil(reg*(1+markup/100)))+' | '+val(ren)+' | '+val(ren==null?null:Math.ceil(ren*(1+markup/100))));
 }
 console.log('Name-specific premium pricing must be checked separately with domain search.');
})().catch(e=>{console.error('Dynadot price check failed: '+(e.reason||'PROVIDER_UNAVAILABLE')+(e.httpStatus?' HTTP '+e.httpStatus:''));process.exitCode=1;});
