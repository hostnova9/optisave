'use strict';
const owner=require('../lib/owner-auth');
let input='';
process.stdin.setEncoding('utf8');
process.stdin.on('data',chunk=>{input+=chunk;if(input.length>1024){console.error('Input too long.');process.exit(1);}});
process.stdin.on('end',async()=>{
 try{const value=input.replace(/[\r\n]+$/,'');const hash=await owner.makeHash(value);
  console.log('\nCopy this line to your PRIVATE .env file. Do not share this output:');
  console.log('ADMIN_PASSWORD_HASH='+hash);
  console.log('Restart HostNova after saving your updated ADMIN_EMAIL and ADMIN_PASSWORD_HASH.');
 }catch(e){console.error(e.message);process.exitCode=1;}
});
