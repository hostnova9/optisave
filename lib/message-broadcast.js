'use strict';
// Durable batch email queue builder. IDs come from Node's crypto module rather
// than database-specific UUID functions, so the bulk path behaves like the
// single-recipient path. This module never sends mail itself.
const crypto=require('node:crypto');
const MAX_BROADCAST_EMAILS=500;
const QUEUE_BROADCAST_EMAIL_SQL=`INSERT INTO outbound_emails(id,event_key,source_id,recipient_email,kind,payload)
  SELECT r.id::uuid,r.event_key,$1::uuid,r.recipient_email,'admin_message',r.payload
  FROM jsonb_to_recordset($2::jsonb)
    AS r(id text,event_key text,recipient_email text,payload jsonb)
  ON CONFLICT(event_key) DO NOTHING`;
function emailRows(recipients,{messageId,subject,body,createId=crypto.randomUUID}){
  if(!Array.isArray(recipients))throw new TypeError('Expected recipient rows');
  if(recipients.length>MAX_BROADCAST_EMAILS)throw new RangeError('Broadcast email recipient limit exceeded');
  return recipients.map(u=>({
    id:createId(),
    event_key:`admin_message/${messageId}/${u.id}`,
    recipient_email:String(u.email),
    payload:{name:u.name,subject,body}
  }));
}
module.exports={MAX_BROADCAST_EMAILS,QUEUE_BROADCAST_EMAIL_SQL,emailRows};
