'use strict';
// One-time LOCAL recovery command only. Not imported by server.js or run at web startup.
require('dotenv').config();
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const {Pool}=require('pg');
const scrypt=promisify(crypto.scrypt);
async function main(){
 const email=String(process.env.ADMIN_RESET_EMAIL||'').trim().toLowerCase();
 const password=String(process.env.ADMIN_RESET_PASSWORD||'');
 if(!process.env.DATABASE_URL||!/^\S+@\S+\.\S+$/.test(email)||password.length<14||password.length>128)
   throw new Error('Set DATABASE_URL, ADMIN_RESET_EMAIL and a strong ADMIN_RESET_PASSWORD (14–128 characters) temporarily in your PRIVATE .env.');
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
 try{
  const salt=crypto.randomBytes(16).toString('hex');
  const hash=salt+':'+(await scrypt(password,salt,64)).toString('hex');
  const client=await pool.connect();
  try{await client.query('BEGIN');
   const found=await client.query('SELECT id,role FROM users WHERE email=$1 FOR UPDATE',[email]);
   if(found.rows.length){
     if(found.rows[0].role!=='admin'){
       const count=await client.query("SELECT COUNT(*)::integer AS n FROM users WHERE role='admin'");
       if(count.rows[0].n!==0)throw new Error('A different administrator already exists. Recovery cannot promote another account.');
       await client.query("UPDATE users SET role='admin',password_hash=$2 WHERE id=$1",[found.rows[0].id,hash]);
     }else{
       await client.query('UPDATE users SET password_hash=$2 WHERE id=$1',[found.rows[0].id,hash]);
     }
     await client.query('DELETE FROM sessions WHERE user_id=$1',[found.rows[0].id]);
   }else{
     const count=await client.query("SELECT COUNT(*)::integer AS n FROM users WHERE role='admin'");
     if(count.rows[0].n!==0)throw new Error('Admin already exists. Specify its current email (or recover through existing admin).');
     const id=crypto.randomUUID();
     await client.query("INSERT INTO users(id,name,email,password_hash,role) VALUES($1,'HostNova Administrator',$2,$3,'admin')",[id,email,hash]);
   }
   await client.query('COMMIT');
  }catch(e){await client.query('ROLLBACK');throw e;}finally{client.release();}
  console.log('Admin login updated. All earlier admin sessions were revoked.');
  console.log('IMPORTANT: delete ADMIN_RESET_PASSWORD from .env now, and never upload .env to GitHub.');
 }finally{await pool.end();}
}
main().catch(e=>{console.error('Admin recovery:',e.message);process.exitCode=1;});
