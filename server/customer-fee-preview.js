const {quote}=require('./fee-engine');
const mode=require('./payment-mode');
async function preview(db,kind,amount){
 if(process.env.PAYMENT_MODE!=='test'||mode.keyKind()==='live'||mode.keyKind()==='unknown')return null;
 const row=(await db.query('SELECT mode,rate FROM revenue_fee_proposals WHERE kind=$1',[kind])).rows[0];
 const p={enabled:!!row,mode:row?.mode||'flat',rate:Number(row?.rate||0),min:0,max:1000000};
 return {...quote(kind,amount,p),simulation:!(process.env.TEST_FEE_DEDUCTIONS==='true'&&mode.keyKind()==='test'),actualFee:process.env.TEST_FEE_DEDUCTIONS==='true'&&mode.keyKind()==='test'?quote(kind,amount,p).fee:0,integration:mode.keyKind()==='test'};
}
async function confirmed(db,kind,amount,submitted){const q=await preview(db,kind,amount);if(q&&(!submitted||submitted.gross!==q.gross||submitted.fee!==q.fee||submitted.actualFee!==q.actualFee||submitted.simulation!==q.simulation))throw Object.assign(Error('Fee preview changed or missing. Review the transaction again.'),{status:409});return q;}
module.exports={preview,confirmed};
