'use strict';
const {test}=require('node:test');
const assert=require('node:assert/strict');
const dd=require('../lib/dynadot');

test('Dynadot REST exact domain quote uses available, USD and one-year only',()=>{
 const q=dd.parseRestSearch({domain_name:'demo-example.com',available:true,premium:'no',price_list:[
  {currency:'EUR',unit:'(price/1 year)',registration_price:'2.50'},
  {currency:'USD',unit:'(price/2 year)',registration_price:'11.00'},
  {currency:'USD',unit:'(price/1 year)',registration_price:'3.45',renewal_price:'28.88'}
 ]},'demo-example.com');
 assert.equal(q.availability,'available');
 assert.equal(q.cost_cents,345);
 assert.equal(q.renewal_cents,2888);
 assert.equal(q.premium,false);
});

test('Unavailable domain does not expose purchasable price',()=>{
 const q=dd.parseRestSearch({domain_name:'taken.com',available:false,price_list:[{currency:'USD',unit:'(price/1 year)',registration_price:'5.00'}]},'taken.com');
 assert.equal(q.availability,'unavailable');
 assert.equal(q.cost_cents,null);
});

test('USD annual REST catalogue values parsed; missing values remain missing',()=>{
 const p=dd.parseRestTldPrices({currency:'USD',tld_price_list:[
  {tld:'online',all_years_register_price:[{year:1,price:'2.50'}],all_years_renew_price:[{year:1,price:'29.64'}],on_sale:'Yes'},
  {tld:'store',all_years_register_price:[],all_years_renew_price:[],on_sale:'Yes'},
  {tld:'com',all_years_register_price:['10.88'],all_years_renew_price:['12.99']}
 ]});
 assert.deepEqual(p.online,{register_cents:250,renew_cents:2964,promo:true});
 assert.equal(p.com.register_cents,1088);
 assert.equal(p.store,undefined);
 assert.deepEqual(dd.parseRestTldPrices({currency:'EUR',tld_price_list:[{tld:'com',registration_price:'10'}]}),{});
});

test('REST API uses bearer token, never places key in URL, rejects 401 without leaking',async()=>{
 const previous={...process.env};const original=global.fetch;
 try{
  process.env.DYNADOT_MODE='live';process.env.DYNADOT_API_KEY='UNIT-TEST-TOKEN';
  global.fetch=async(url,options)=>{
   assert.equal(url.href.includes('UNIT-TEST-TOKEN'),false);
   assert.equal(options.headers.Authorization,'Bearer UNIT-TEST-TOKEN');
   return {ok:false,status:401};
  };
  await assert.rejects(dd.restGet('/restful/v2/domains/demo.com/search'),e=>e.httpStatus===401&&e.reason==='API_KEY_REJECTED'&&!e.message.includes('UNIT-TEST-TOKEN'));
 }finally{process.env=previous;global.fetch=original;}
});
