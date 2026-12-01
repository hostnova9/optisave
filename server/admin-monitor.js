const db=require('./db');
module.exports=async function monitor(){
 const c=await db.pool.connect();
 try{await c.query('BEGIN ISOLATION LEVEL REPEATABLE READ READ ONLY');
 const rows=async(sql)=> (await c.query(sql)).rows;
 const totals=(await rows(`SELECT (SELECT count(*) FROM users) customers, COALESCE(sum(available_balance),0) available, COALESCE(sum(total_locked),0) locked, (SELECT COALESCE(sum(saved_amount),0) FROM plans WHERE plan_type='daily' AND status='active') daily_saved FROM wallets`))[0];
 const portfolio=await rows(`SELECT CASE WHEN EXISTS(SELECT 1 FROM sponsored_requests s WHERE s.plan_id=p.id) THEN 'sponsored' ELSE p.plan_type END product, count(*) FILTER(WHERE status='active') active, count(*) FILTER(WHERE status='active' AND metadata->>'allocationPaused'='true') paused, count(*) FILTER(WHERE status='matured') matured FROM plans p GROUP BY 1 ORDER BY 1`);
 const engine=(await rows('SELECT last_started_at,last_completed_at,last_success_at,last_checked_count,last_processed_count,last_error_count FROM financial_engine_state WHERE singleton=true'))[0]||null;
 const releases=(await rows(`SELECT count(*) FILTER(WHERE status='completed' AND type='Allocation Release') releases, COALESCE(sum(amount) FILTER(WHERE status='completed' AND type='Allocation Release'),0) released_amount, count(*) FILTER(WHERE status='completed' AND type='Plan Maturity') maturities FROM transactions WHERE created_at >= date_trunc('day',now() AT TIME ZONE 'Africa/Lagos') AT TIME ZONE 'Africa/Lagos'`))[0];
 const due=(await rows(`SELECT count(*) FILTER(WHERE maturity_at<=now()) maturity_due, count(*) FILTER(WHERE plan_type='allocation' AND next_event_at<=now() AND allocation_remaining>0 AND metadata->>'allocationPaused' IS DISTINCT FROM 'true') allocation_due FROM plans WHERE status='active'`))[0];
 const plans=await rows(`SELECT p.id,p.user_id,p.plan_name,p.plan_type,p.status,p.remaining_locked,p.allocation_remaining,p.saved_amount,p.next_event_at,p.maturity_at,p.exclude_weekends,COALESCE(p.metadata->>'allocationPaused','false') paused FROM plans p WHERE p.plan_type IN ('allocation','kolo') ORDER BY p.created_at DESC LIMIT 100`);
 const sponsors=await rows('SELECT id,sponsor_id,beneficiary_id,status,plan_id,created_at FROM sponsored_requests ORDER BY created_at DESC LIMIT 100');
 const audit=await rows('SELECT actor_admin_id,target_admin_id,action,created_at FROM admin_activity ORDER BY created_at DESC LIMIT 100');
 await c.query('COMMIT');return {totals,portfolio,engine,releases,due,plans,sponsors,audit,schedulerEnabled:process.env.SCHEDULER_ENABLED==='true',asOf:new Date().toISOString()};
 }catch(e){await c.query('ROLLBACK').catch(()=>{});throw e}finally{c.release()}
};
