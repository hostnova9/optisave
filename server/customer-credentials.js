// Keep bcrypt cost 12; offload CPU-intensive customer operations to PostgreSQL on Workers.
const bcrypt=require('bcryptjs'),db=require('./db');
exports.hash=async(value,cost=12,client=db)=>{if(process.env.OPTISAVE_CLOUD!=='true')return bcrypt.hash(value,cost);return (await client.query('SELECT crypt($1,gen_salt(\'bf\',$2)) AS hash',[value,cost])).rows[0].hash;};
exports.compare=async(value,hash,client=db)=>{if(process.env.OPTISAVE_CLOUD!=='true')return bcrypt.compare(value,hash);if(!/^\$2[aby]\$\d{2}\$[./A-Za-z0-9]{53}$/.test(hash||''))return false;const normalized=hash.replace(/^\$2[by]\$/,'$2a$');return (await client.query('SELECT crypt($1,$2)=$2 AS ok',[value,normalized])).rows[0].ok===true;};
