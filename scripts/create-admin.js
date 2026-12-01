'use strict';
require('dotenv').config();
const crypto = require('node:crypto');
const { promisify } = require('node:util');
const {Pool}=require('pg');
const scrypt=promisify(crypto.scrypt);
async function main(){
  const [emailArg,nameArg]=process.argv.slice(2);
  const email=(emailArg||'').trim().toLowerCase();
  if(!process.env.DATABASE_URL||!email.includes('@'))throw new Error('Usage: npm run admin:create -- admin@yourdomain.com "Owner Name" (DATABASE_URL must be set)');
  const password=process.env.ADMIN_INITIAL_PASSWORD;
  if(!password||password.length<14)throw new Error('Set ADMIN_INITIAL_PASSWORD (at least 14 characters) in your terminal environment, not in command history.');
  const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
  try{
    const salt=crypto.randomBytes(16).toString('hex');const key=await scrypt(password,salt,64);const hash=salt+':'+key.toString('hex');
    const existing=await pool.query('SELECT id,role FROM users WHERE email=$1',[email]);
    if(existing.rows.length){
      if(existing.rows[0].role==='admin')throw new Error('Admin already exists. Nothing changed.');
      throw new Error('A customer account exists with this email. Use a different email for admin bootstrap.');
    }
    await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',[crypto.randomUUID(),(nameArg||'Administrator').slice(0,100),email,hash,'admin']);
    console.log('Admin created:',email,'(password not printed).');
  }finally{await pool.end();}
}
main().catch(e=>{console.error(e.message);process.exitCode=1;});
