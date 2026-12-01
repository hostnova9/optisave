'use strict';
require('dotenv').config();
const {Pool}=require('pg');
(async()=>{
 const email=String(process.argv[2]||'').trim().toLowerCase();
 if(!/^\S+@\S+\.\S+$/.test(email)){console.error('Provide your own HostNova account email.');process.exitCode=1;return;}
 if(!process.env.DATABASE_URL){console.error('DATABASE_URL missing from this folder .env');process.exitCode=1;return;}
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
 try{
  const r=await pool.query('SELECT role FROM users WHERE email=$1',[email]);
  console.log('HostNova database connected: YES');
  console.log('Email account found:',r.rows.length?'YES':'NO');
  console.log('Admin access enabled:',r.rows[0]?.role==='admin'?'YES':'NO');
  if(!r.rows.length)console.log('Next: register a HostNova account, then run SETUP-HOSTNOVA-ADMIN.bat.');
  else if(r.rows[0].role!=='admin')console.log('Next: run SETUP-HOSTNOVA-ADMIN.bat with THIS email and its correct account password.');
  else console.log('Next: sign out, sign in and open http://localhost:3000/#/admin.');
 }catch(e){console.error('Account-role check failed:',e.code||'DATABASE_ERROR');process.exitCode=1;}
 finally{await pool.end();}
})();
