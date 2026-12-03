const kinds=['Deposit','Emergency Withdrawal','Withdrawal'];
function fail(message){throw Object.assign(Error(message),{status:400});}
function cents(v){if(typeof v!=='number'||!Number.isFinite(v)||v<0||v>1000000||Math.abs(v*100-Math.round(v*100))>1e-6)fail('Use a valid amount with at most two decimals (maximum ₦1 million)');return Math.round(v*100);}
function quote(kind,amount,p){if(!kinds.includes(kind))fail('Invalid fee category');const gross=cents(amount),rate=cents(p.rate),min=cents(p.min),max=cents(p.max);if(!gross||typeof p.enabled!=='boolean'||!['flat','percent'].includes(p.mode)||min>max||(p.mode==='percent'&&rate>10000))fail('Invalid fee settings');const fee=p.enabled?Math.min(max,Math.max(min,p.mode==='flat'?rate:Math.round(gross*rate/10000))):0;if(fee>=gross)fail('Fee must be less than transaction amount');return {kind,gross,fee,net:gross-fee,policy:p};}
module.exports={quote,kinds};
