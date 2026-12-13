import test from 'node:test';
import assert from 'node:assert/strict';
import {directory} from '../lib/directory.js';
test('directory includes distant stations, both categories and dated observations without leaking raw rows',()=>{
 const now=Date.parse('2026-12-12T10:00:00Z');
 const book={schedule:[{from:'00:00',to:'24:00',rate:.32}],zone:'Europe/Berlin',sourceUrl:'https://github.com/Niek/tesla-superchargers',via:'niek',updated:'2026-12-07T11:00:00Z',currency:'EUR'};
 const rows=new Map([['de',{lastError:'private',niek:{prices:{member:book,public:{...book,updated:new Date(now).toISOString()}}}}]]);
 const result=directory([{name:'Texas',id:'us',country:'USA'},{name:'Herborn',id:'de',country:'Germany'}],rows,now);
 assert.equal(result.length,2);
 assert.equal(result[0].books.member.updated,book.updated);
 assert.equal(result[0].books.public.source,'Niek');
 assert.deepEqual(result[1].books,{});
 assert.ok(!JSON.stringify(result).includes('private'));
});
