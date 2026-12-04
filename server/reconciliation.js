const db=require('./db');
// Diagnostic only: never repair or freeze funds based on a heuristic.
const checks={
 stalePayments:`SELECT id transaction_id,user_id,type,amount,status,created_at FROM transactions WHERE type IN ('Deposit','Withdrawal') AND status='pending' AND created_at<now()-interval '30 minutes'`,
 walletOwnership:`SELECT t.id transaction_id,t.user_id,t.wallet_id FROM transactions t JOIN wallets w ON w.id=t.wallet_id WHERE t.user_id<>w.user_id`,
 feeMismatch:`SELECT t.id transaction_id,t.user_id,t.status,f.kind,f.gross_kobo,f.fee_kobo FROM transaction_test_fees f JOIN transactions t ON t.id=f.transaction_id WHERE f.kind<>t.type OR f.gross_kobo<>round(t.amount*100) OR (f.reversed_at IS NULL AND t.status<>'completed') OR (f.reversed_at IS NOT NULL AND t.status NOT IN ('failed','reversed'))`,
 lockedMismatch:`SELECT w.user_id,w.total_locked actual,COALESCE(p.expected,0) expected FROM wallets w LEFT JOIN (SELECT user_id,sum(remaining_locked+allocation_remaining) expected FROM plans WHERE status='active' AND plan_type IN ('lock','allocation','kolo') GROUP BY user_id) p ON p.user_id=w.user_id WHERE w.total_locked<>COALESCE(p.expected,0)`,
 missingWallet:`SELECT u.id user_id FROM users u LEFT JOIN wallets w ON w.user_id=u.id WHERE w.id IS NULL`,
 negativeFunds:`SELECT id plan_id,user_id,remaining_locked,allocation_remaining,saved_amount FROM plans WHERE remaining_locked<0 OR allocation_remaining<0 OR saved_amount<0`,
 missingLedger:`SELECT t.id transaction_id,t.user_id,t.type,t.amount FROM transactions t WHERE t.status='completed' AND NOT EXISTS(SELECT 1 FROM financial_ledger l WHERE l.transaction_id=t.id)`,
 repeatedLedger:`SELECT transaction_id,count(*) entries FROM financial_ledger WHERE transaction_id IS NOT NULL GROUP BY transaction_id,entry_type HAVING count(*)>1`,
 overdue:`SELECT id plan_id,user_id,maturity_at FROM plans WHERE status='active' AND maturity_at<now()-interval '1 hour' AND plan_type IN ('lock','allocation','daily')`,
 rapidActivity:`SELECT user_id,count(*) transactions,sum(amount) amount FROM transactions WHERE status='completed' AND lower(type) IN ('deposit','withdrawal') AND created_at>=now()-interval '24 hours' GROUP BY user_id HAVING count(*)>=5`,
 negativeWallet:`SELECT user_id,available_balance,total_locked FROM wallets WHERE available_balance<0 OR total_locked<0`
};
async function run(){const c=await db.pool.connect();try{await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');await c.query("SET LOCAL statement_timeout='8s'");const results={};for(const [key,sql] of Object.entries(checks)){const q=await c.query(`SELECT q.*,count(*) OVER() AS match_count FROM (${sql}) q LIMIT 100`);results[key]={count:Number(q.rows[0]?.match_count||0),rows:q.rows.map(({match_count,...row})=>row)};}await c.query('COMMIT');return {asOf:new Date().toISOString(),results};}catch(e){await c.query('ROLLBACK').catch(()=>{});throw e;}finally{c.release();}}
module.exports={run,checks};
