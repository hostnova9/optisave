const db=require('./db'),crypto=require('crypto');
const denied=message=>Object.assign(new Error(message),{status:403});
async function check(client,userId,kind,amount){
 const q=await client.query(`SELECT COALESCE(k.status,'not_submitted') AS tier, COALESCE(r.blocked,false) AS blocked FROM users u LEFT JOIN kyc_profiles k ON k.user_id=u.id LEFT JOIN compliance_payment_restrictions r ON r.user_id=u.id WHERE u.id=$1`,[userId]);
 if(!q.rows.length||q.rows[0].blocked)throw denied('New payment requests are restricted. Contact support.');
 const tier=q.rows[0].tier==='verified'?'verified':'unverified';
 const p=(await client.query('SELECT max_amount FROM compliance_payment_limits WHERE tier=$1 AND kind=$2',[tier,kind])).rows[0];
 if(p&&Number(amount)>Number(p.max_amount))throw denied('Amount exceeds your current verification limit.');
}
function loginLimit(scope){return async(req,res,next)=>{try{
 const email=String(req.body?.email||'').trim().toLowerCase().slice(0,320);
 const key=crypto.createHmac('sha256',process.env.JWT_SECRET).update(scope+'|'+email).digest('hex');
 const q=await db.query(`INSERT INTO compliance_login_limits(key,window_start,attempts) VALUES($1,NOW(),1) ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN compliance_login_limits.window_start<=NOW()-INTERVAL '10 minutes' THEN 1 ELSE LEAST(compliance_login_limits.attempts+1,1000) END,window_start=CASE WHEN compliance_login_limits.window_start<=NOW()-INTERVAL '10 minutes' THEN NOW() ELSE compliance_login_limits.window_start END RETURNING attempts`,[key]);
 if(Number(q.rows[0].attempts)>10){res.set('Retry-After','600');return res.status(429).json({error:'Too many sign-in attempts. Try again later.'})}next();
 }catch(e){next(e)}}}
module.exports={check,loginLimit};
