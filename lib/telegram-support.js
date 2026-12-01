'use strict';
// HostNova private Telegram support operator. Telegram is not a payment authority.
// Polling is OFF by default and must run in only ONE server process per bot token.
const crypto = require('node:crypto');
const { cleanMessage, validMessage } = require('./support');
const SUPPORT_COMMANDS = '/help — Commands\n/tickets — Latest unresolved customer requests\n/ticket CODE — View a request\n/reply CODE Your message — Reply to customer dashboard\n/resolve CODE — Resolve a request\n/stats — Open enquiries overview\n/orders — Recent domain and cPanel order statuses';
function safeCode(value) { return /^[a-f0-9]{8,36}$/i.test(String(value||'')) && (/^[a-f0-9]{8}$/i.test(value)||/^[a-f0-9-]{36}$/i.test(value)); }
function parseCommand(value) {
  const text=String(value||'').trim();
  const match=/^\/(help|start|tickets|ticket|reply|resolve|stats|orders)(?:@[a-z0-9_]+)?(?:\s+([^\n]*))?$/i.exec(text);
  if(!match) return {action:'unknown'};
  const action=match[1].toLowerCase(), arg=(match[2]||'').trim();
  if(action==='reply'){
    const parts=/^(\S+)\s+([\s\S]+)$/.exec(arg);
    return parts?{action,code:parts[1],body:parts[2].trim()}:{action:'help'};
  }
  if(action==='ticket'||action==='resolve')return {action,code:arg};
  return {action};
}
function authorized(update,chatId,userId){
  const m=update?.message;
  // Private chat only, never a group, forwarded messages, channels or other bots.
  return !!(m?.chat?.type==='private' && String(m.chat.id)===String(chatId) && String(m.from?.id)===String(userId) && !m.from?.is_bot && String(m.chat.id)===String(m.from.id));
}
function shortCode(id){return String(id).replace(/-/g,'').slice(0,8).toLowerCase();}
function status(){
  const token=process.env.MANUAL_CPANEL_TELEGRAM_BOT_TOKEN;
  const chat=process.env.TELEGRAM_SUPPORT_CHAT_ID;
  const email=process.env.TELEGRAM_SUPPORT_ADMIN_EMAIL;
  return {enabled:process.env.TELEGRAM_SUPPORT_ENABLED==='true',configured:!!(token&&chat&&email),mode:'private-chat polling',scope:'support tickets only',webhook:false};
}
async function sendMessage(text){
  const token=process.env.MANUAL_CPANEL_TELEGRAM_BOT_TOKEN, chat=process.env.TELEGRAM_SUPPORT_CHAT_ID;
  if(!token||!chat)return false;
  try {
    const r=await fetch(`https://api.telegram.org/bot${token}/sendMessage`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({chat_id:chat,text:String(text).slice(0,3900),disable_web_page_preview:true}),signal:AbortSignal.timeout(12000)});
    return r.ok;
  }catch{return false;}
}
function notifyTicket(id,subject,event){
  if(!status().enabled||!status().configured)return;
  const kind=event==='new'?'New support ticket':'Customer reply';
  const text=`HostNova · ${kind}\n#${shortCode(id)} · ${String(subject).replace(/[\r\n]/g,' ').slice(0,130)}\nUse /ticket ${shortCode(id)} to read, or open Admin → Support inbox.`;
  // Nonblocking; database is the authoritative inbox even when Telegram is offline.
  void sendMessage(text);
}
async function start({pool,ready}){
  const cfg=status();
  if(!cfg.enabled){console.log('Telegram support commands disabled (web admin support inbox remains active).');return;}
  if(!cfg.configured){console.warn('Telegram support not started: token, private chat ID or admin email missing.');return;}
  if(!ready){console.warn('Telegram support not started: database unavailable.');return;}
  const chat=process.env.TELEGRAM_SUPPORT_CHAT_ID.trim();
  if(!/^[1-9]\d{2,19}$/.test(chat)){
    console.warn('Telegram support controls require a private positive numeric chat ID (not a group).');return;
  }
  const operator=await pool.query("SELECT id,email,role FROM users WHERE email=$1 AND role='admin' LIMIT 1",[process.env.TELEGRAM_SUPPORT_ADMIN_EMAIL.toLowerCase().trim()]);
  if(!operator.rows.length){console.warn('Telegram support not started: configured operator must be a HostNova admin account.');return;}
  const adminId=operator.rows[0].id;
  await pool.query("DELETE FROM telegram_support_processed WHERE processed_at < now() - interval '90 days'");
  let offset=0;
  const token=process.env.MANUAL_CPANEL_TELEGRAM_BOT_TOKEN;
  let stopped=false;
  async function lookupTicket(c,code, lock=false){
    if(!safeCode(code))return null;
    const prefix=code.replace(/-/g,'').slice(0,8).toLowerCase();
    const sql=`SELECT id,subject,status,user_id FROM tickets WHERE replace(id::text,'-','') LIKE $1 || '%' LIMIT 2${lock?' FOR UPDATE':''}`;
    const found=await c.query(sql,[prefix]);
    return found.rows.length===1?found.rows[0]:null;
  }
  async function handle(update){
    if(!authorized(update,chat,chat)) return; // do not reply to strangers
    const cmd=parseCommand(update.message.text);
    let reply='';
    const c=await pool.connect();
    try{
      await c.query('BEGIN');
      const claim=await c.query('INSERT INTO telegram_support_processed(update_id) VALUES($1) ON CONFLICT DO NOTHING RETURNING update_id',[update.update_id]);
      if(!claim.rows.length){await c.query('ROLLBACK');return;}
      // Revoking the web administrator role immediately revokes Telegram command authority.
      const stillAdmin=await c.query("SELECT 1 FROM users WHERE id=$1 AND role='admin'",[adminId]);
      if(!stillAdmin.rows.length){await c.query('ROLLBACK');return;}
      if(['start','help','unknown'].includes(cmd.action))reply=SUPPORT_COMMANDS;
      else if(cmd.action==='stats'){
        const r=await c.query("SELECT count(*)::integer total,count(*) FILTER (WHERE status IN ('open','waiting_for_customer'))::integer active FROM tickets");
        reply=`HostNova support: ${r.rows[0].active} requests needing attention / ${r.rows[0].total} total.\n/tickets to view.`;
      }else if(cmd.action==='orders'){
        const orders=await c.query("SELECT id,desired_name,status FROM manual_cpanel_orders ORDER BY created_at DESC LIMIT 6");
        const domains=await c.query("SELECT id,domain,status FROM domain_orders ORDER BY created_at DESC LIMIT 6");
        reply='Recent HostNova orders (read-only)\n'+[
          ...domains.rows.map(o=>'Domain · '+o.domain.slice(0,58)+' · '+o.status),
          ...orders.rows.map(o=>'cPanel · '+o.desired_name.slice(0,58)+' · '+o.status)
        ].join('\n');
        if(!orders.rows.length&&!domains.rows.length)reply='No domain or cPanel orders yet.';
      }else if(cmd.action==='tickets'){
        const r=await c.query("SELECT id,subject,status FROM tickets WHERE status IN ('open','waiting_for_customer') ORDER BY updated_at DESC LIMIT 10");
        reply=r.rows.length?r.rows.map(t=>`${shortCode(t.id)} · ${t.status} · ${t.subject.slice(0,70)}`).join('\n'):'No unresolved support tickets.';
        reply+='\n/ticket CODE to view and /reply CODE your message to answer.';
      }else if(cmd.action==='ticket'){
        const t=await lookupTicket(c,cmd.code);
        if(!t)reply='Ticket code not found or ambiguous. Use /tickets.';
        else{
          const r=await c.query('SELECT m.body,m.created_at,u.role FROM ticket_messages m JOIN users u ON u.id=m.author_id WHERE m.ticket_id=$1 ORDER BY m.created_at DESC LIMIT 4',[t.id]);
          reply=`Ticket ${shortCode(t.id)} · ${t.status}\n${t.subject}\n`+r.rows.reverse().map(m=>`${m.role==='admin'?'HostNova':'Customer'}: ${m.body.slice(0,500)}`).join('\n\n');
          reply+='\n/reply '+shortCode(t.id)+' Your response';
        }
      }else if(cmd.action==='reply'){
        const body=cleanMessage(cmd.body);
        if(!validMessage(body))reply='Reply must contain 10–4000 characters. Do not send passwords or account recovery codes.';
        else {
          const t=await lookupTicket(c,cmd.code,true);
          if(!t)reply='Ticket not found or ambiguous.';
          else if(t.status==='closed')reply='This ticket is closed. Open it in the web admin inbox before replying.';
          else {
            await c.query('INSERT INTO ticket_messages(id,ticket_id,author_id,body) VALUES($1,$2,$3,$4)',[crypto.randomUUID(),t.id,adminId,body]);
            await c.query("UPDATE tickets SET status='waiting_for_customer',updated_at=now() WHERE id=$1",[t.id]);
            reply=`Reply delivered to customer dashboard: ${shortCode(t.id)}.`;
          }
        }
      }else if(cmd.action==='resolve'){
        const t=await lookupTicket(c,cmd.code,true);
        if(!t)reply='Ticket not found or ambiguous.';
        else {await c.query("UPDATE tickets SET status='resolved',updated_at=now() WHERE id=$1",[t.id]);reply='Ticket marked resolved: '+shortCode(t.id);}
      }
      await c.query('COMMIT');
    }catch(e){try{await c.query('ROLLBACK');}catch{}console.warn('Telegram support command rejected:',e.code||'DATABASE_ERROR');reply='Unable to complete that command. Check the web admin inbox.';}
    finally{c.release();}
    if(reply) await sendMessage(reply);
  }
  async function cycle(){
    if(stopped)return;
    try{
      const r=await fetch(`https://api.telegram.org/bot${token}/getUpdates`,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({offset,timeout:10,limit:30,allowed_updates:['message']}),signal:AbortSignal.timeout(15000)});
      if(!r.ok){console.warn('Telegram support polling unavailable (HTTP '+r.status+'). Check for another poller/webhook.');}
      else {
        const data=await r.json();
        if(data.ok){for(const u of data.result||[]){offset=Math.max(offset,u.update_id+1);await handle(u);}}
      }
    }catch{console.warn('Telegram support polling temporarily unavailable; admin dashboard remains active.');}
    if(!stopped)setTimeout(cycle,2500).unref();
  }
  process.once('SIGTERM',()=>{stopped=true;});
  process.once('SIGINT',()=>{stopped=true;});
  console.log('Telegram support bot enabled (private chat, ticket replies only).');
  void cycle();
}
module.exports={authorized,parseCommand,shortCode,status,sendMessage,notifyTicket,start};
