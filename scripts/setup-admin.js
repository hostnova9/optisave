'use strict';
// Run ONLY on the user's own Windows server with DATABASE_URL and terminal password prompt.
require('dotenv').config();
const crypto=require('node:crypto');
const {promisify}=require('node:util');
const scrypt=promisify(crypto.scrypt);
const {Pool}=require('pg');
async function main(){
 const [emailValue,nameValue]=process.argv.slice(2);
 const email=String(emailValue||'').trim().toLowerCase();
 const password=process.env.HOSTNOVA_ADMIN_SETUP_PASSWORD;
 if(!process.env.DATABASE_URL||!email||!password||!/^\S+@\S+\.\S+$/.test(email)){
   throw new Error('Missing DATABASE_URL, email or local password. Run SETUP-HOSTNOVA-ADMIN.bat and follow prompts.');
 }
 if(password.length<12 || password.length>128)throw new Error('Password must be at least 12 characters.');
 const pool=new Pool({connectionString:process.env.DATABASE_URL,ssl:process.env.DATABASE_SSL==='true'?{rejectUnauthorized:true}:false});
 try{
  const q=await pool.query('SELECT id,name,role,password_hash FROM users WHERE email=$1',[email]);
  if(q.rows.length){
   const account=q.rows[0];
   const [salt,digest]=String(account.password_hash).split(':');
   if(!salt||!/^[0-9a-f]{32}$/i.test(salt)||!digest)throw new Error('Account uses an unsupported password format.');
   const check=await scrypt(password,salt,64),stored=Buffer.from(digest,'hex');
   if(stored.length!==check.length||!crypto.timingSafeEqual(stored,check))throw new Error('Existing account password did not match. Admin setup stopped.');
   if(account.role==='admin')console.log('This user is already an administrator:',email);
   else {
    const changed=await pool.query("UPDATE users SET role='admin' WHERE id=$1 AND role='customer' RETURNING id",[account.id]);
    if(!changed.rows.length)throw new Error('Account role could not be upgraded.');
    console.log('Existing HostNova account upgraded to administrator:',email);
   }
  }else{
   if(password.length<14)throw new Error('Use 14 or more characters for a new administrator password.');
   const salt=crypto.randomBytes(16).toString('hex'),digest=(await scrypt(password,salt,64)).toString('hex');
   await pool.query('INSERT INTO users(id,name,email,password_hash,role) VALUES($1,$2,$3,$4,$5)',[crypto.randomUUID(),String(nameValue||'HostNova Administrator').trim().slice(0,90),email,`${salt}:${digest}`,'admin']);
   console.log('New HostNova administrator account created:',email);
  }
  console.log('Sign out of HostNova, sign back in, then visit http://localhost:3000/#/admin');
 }finally{await pool.end();}
}
main().catch(e=>{console.error('Admin setup:',e.message);process.exitCode=1;});
