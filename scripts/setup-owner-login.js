'use strict';
const fs=require('node:fs');
const path=require('node:path');
const auth=require('../lib/owner-auth');
const root=path.resolve(__dirname,'..');
const envPath=path.join(root,'.env');
let input='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',s=>{input+=s;if(input.length>8192){console.error('Owner setup input too large.');process.exit(1);}});
process.stdin.on('end',async()=>{
 try{
  const {email,name,password}=JSON.parse(input);
  const mail=String(email||'').trim().toLowerCase();
  const displayName=String(name||'HostNova Owner').trim();
  if(!/^\S+@\S+\.\S+$/.test(mail)||mail.length>254)throw new Error('Enter a valid owner email address.');
  if(!displayName||displayName.length>80||/[\r\n=]/.test(displayName))throw new Error('Enter a valid owner name.');
  const hash=await auth.makeHash(password);
  const base=fs.existsSync(envPath)?fs.readFileSync(envPath,'utf8'):fs.readFileSync(path.join(root,'.env.example'),'utf8');
  const setting={ADMIN_EMAIL:mail,ADMIN_NAME:displayName,ADMIN_PASSWORD_HASH:hash};
  let result=base;
  for(const [key,value] of Object.entries(setting)){
    result=result.split(/\r?\n/).filter(line=>!new RegExp('^\\s*'+key+'\\s*=').test(line)).join('\n');
    result+='\n'+key+'='+value;
  }
  result=result.replace(/\n{3,}/g,'\n\n').trimEnd()+'\n';
  const tempfile=envPath+'.tmp';
  fs.writeFileSync(tempfile,result,{encoding:'utf8',mode:0o600,flag:'w'});
  fs.renameSync(tempfile,envPath);
  try{fs.chmodSync(envPath,0o600);}catch{}
  console.log('Owner account configured: '+mail);
  console.log('Only your password hash was saved in .env. Your plain password was NOT saved.');
  console.log('Restart HostNova. Use the SAME Sign in page as customers; this email opens Admin Centre.');
 }catch(e){console.error('Owner configuration failed: '+e.message);process.exitCode=1;}
});
