import test from 'node:test';
import assert from 'node:assert/strict';
import {prepareIndex,browse} from '../lib/browse.js';
const now=Date.parse('2026-12-13T12:00:00Z');
const sample=Array.from({length:10003},(_,i)=>({id:String(i),name:i%2?'São Paulo':'Dallas, TX',
 country:i%2?'Brazil':'USA',sources:i%3?[i%2?'Niek':'Kilowatt Index']:[],
 checked:i%3&&i%5===0?'2026-12-13T11:00:00Z':null}));
const index=prepareIndex(sample);
const query=q=>browse(index,new URLSearchParams(q),now);
test('all 201 pages cover 10,003 stations exactly once',()=>{
 const ids=[];
 for(let page=1;page<=201;page++){
  const r=query('show=all&page='+page);
  assert.ok(r.rows.length<=50);
  ids.push(...r.rows.map(s=>s.id));
 }
 assert.deepEqual(ids,sample.map(s=>s.id));
 assert.equal(query('show=all&page=202'),null);
});
test('reject malformed bounds and unsupported filters',()=>{
 for(const p of ['0','-2','1.5','1e4','999999','NaN','+2'])assert.equal(query('page='+p),null);
 assert.equal(query('show=invalid'),null);
 assert.equal(query('q='+'a'.repeat(121)),null);
 assert.equal(query('country='+'a'.repeat(101)),null);
});
test('coverage, country, accent and multi-token matching across filters',()=>{
 assert.equal(query('show=all&q=paulo+sao').count,5001);
 assert.equal(query('show=all&country=USA&q=tx+dallas').count,5002);
 assert.equal(query('q=absent').count,0);
 const n=k=>query('show='+k).count;
 assert.equal(n('recent')+n('older'),n('priced'));
 assert.equal(n('priced')+n('missing'),n('all'));
 assert.equal(n('niek')+n('api'),n('priced'));
});
