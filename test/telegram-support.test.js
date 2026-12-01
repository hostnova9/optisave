'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const tg=require('../lib/telegram-support');
test('commands split ticket code from reply text',()=>{
 assert.deepEqual(tg.parseCommand('/reply abcdef01 Hello customer, your DNS is now updated.'),{action:'reply',code:'abcdef01',body:'Hello customer, your DNS is now updated.'});
 assert.deepEqual(tg.parseCommand('/ticket abcdef01'),{action:'ticket',code:'abcdef01'});
 assert.equal(tg.parseCommand('/orders').action,'orders');
 assert.equal(tg.parseCommand('/tickets').action,'tickets');
 assert.equal(tg.parseCommand('/pay abcdef01').action,'unknown');
 assert.equal(tg.parseCommand('/reply abcdef01').action,'help');
});
test('private chat and identical admin sender required',()=>{
 const base={message:{chat:{type:'private',id:123456789},from:{id:123456789,is_bot:false},text:'/tickets'}};
 assert.equal(tg.authorized(base,'123456789','123456789'),true);
 assert.equal(tg.authorized(base,'111','111'),false);
 assert.equal(tg.authorized({message:{...base.message,chat:{type:'group',id:123456789}}},'123456789','123456789'),false);
 assert.equal(tg.authorized({message:{...base.message,from:{id:789,is_bot:false}}},'123456789','123456789'),false);
 assert.equal(tg.authorized({message:{...base.message,from:{id:123456789,is_bot:true}}},'123456789','123456789'),false);
});
test('ticket short code stable and no sensitive configuration exposed',()=>{
 assert.equal(tg.shortCode('abc12345-ffff-4555-aaaa-111111111111'),'abc12345');
 const st=tg.status();
 assert.equal(typeof st.enabled,'boolean');
 assert.equal('token' in st,false);
 assert.equal('chatId' in st,false);
});
