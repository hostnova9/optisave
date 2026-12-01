'use strict';
const CATEGORIES = Object.freeze(['hosting','billing','domains','technical','other']);
function cleanSubject(value){return typeof value==='string'?value.trim().replace(/\s+/g,' ').slice(0,120):'';}
function cleanMessage(value){return typeof value==='string'?value.trim():'';}
function validSubject(value){return value.length>=5&&value.length<=120;}
function validMessage(value){return value.length>=10&&value.length<=4000;}
function validCategory(value){return CATEGORIES.includes(value);}
module.exports={CATEGORIES,cleanSubject,cleanMessage,validSubject,validMessage,validCategory};
