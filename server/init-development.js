require('dotenv').config();
const fs=require('node:fs'),path=require('node:path'),bcrypt=require('bcryptjs'),db=require('./db');
(async()=>{try{
 if(process.env.CONFIRM_EMPTY_DEVELOPMENT_DB!=='yes')throw Error('Set CONFIRM_EMPTY_DEVELOPMENT_DB=yes only for the new empty database');
 const email=String(process.env.ADMIN_EMAIL||'').trim().toLowerCase(),password=String(process.env.ADMIN_PASSWORD||'');
 if(!email||password.length<12)throw Error('Set ADMIN_EMAIL and a unique ADMIN_PASSWORD of at least 12 characters');
 const c=await db.pool.connect();try{await c.query('BEGIN');
 const existing=await c.query("SELECT tablename FROM pg_tables WHERE schemaname='public'");
 if(existing.rowCount)throw Error('Database is not empty; refusing initialization');
 await c.query('CREATE EXTENSION IF NOT EXISTS pgcrypto');
 await c.query(fs.readFileSync(path.join(__dirname,'schema.sql'),'utf8'));
 await c.query("INSERT INTO admins(email,password_hash,full_name,role,status) VALUES($1,$2,$3,'super_admin','active')",[email,await bcrypt.hash(password,12),process.env.ADMIN_NAME||'Development Administrator']);
 await c.query('COMMIT');console.log('Empty development database initialized.');
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
 }catch(e){console.error('Initialization failed:',e.code||e.message);process.exitCode=1}finally{await db.pool.end()}})();
