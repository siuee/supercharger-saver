import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {priceCache} from '../lib/price-cache.js';
import {loadFeed,feedStation} from '../lib/feed.js';
import {refresh} from '../lib/refresh.js';
import {officialSnapshot} from '../lib/snapshot.js';

const detail={...JSON.parse(readFileSync(new URL('./tesla-fixture.json',import.meta.url))),name:'Example',locationSlug:'A'};
const now=Date.parse('2026-12-12T21:30:00Z');
const item={observedAt:'2026-12-12T21:00:00Z',detail};
const url='https://example.org/export';
test('bulk feed retains observation time through the collector and API',async()=>{
 const feed=await loadFeed(url,'test',async(_,options)=>{
  assert.equal(options.redirect,'error');
  assert.equal(options.headers.Authorization,'Bearer test');
  return Response.json({stations:[item]});
 });
 let stored;
 const report=await refresh({catalog:async()=>[{id:'A'}],collect:s=>feedStation(feed,s.id,now),
  save:async(_,row)=>{stored=row;}});
 assert.equal(report.succeeded,1);
 assert.equal(stored.fetchedAt,new Date(item.observedAt).toISOString());
 assert.equal(officialSnapshot('A',stored,now).prices.member.schedule[0].rate,.2);
 assert.throws(()=>feedStation(feed,'B',now));
 assert.throws(()=>feedStation(feed,'A',now+86400000));
 assert.throws(()=>feedStation(feed,'A',now-3600000));
});
test('invalid exports fail closed',async()=>{
 await assert.rejects(loadFeed('http://example.org',null,assert.fail));
 await assert.rejects(loadFeed(url,null,async()=>Response.json({stations:[item,item]})));
 await assert.rejects(loadFeed(url,null,async()=>new Response(null,{status:403})));
});
test('100 simultaneous queries share reads, isolate results, and expire missing rows',async()=>{
 let time=0;
 const calls=[];
 const load=priceCache(async ids=>{
  calls.push(ids);
  return new Map(ids.filter(id=>id!=='missing').map(id=>[id,{id}]));
 },{clock:()=>time,ttl:100});
 const results=await Promise.all(Array.from({length:100},(_,i)=>load(i%2?['A']:['A','B','missing'])));
 assert.deepEqual(calls,[['A','B','missing']]);
 assert.deepEqual([...results[1].keys()],['A']);
 await load(['missing','B']);
 assert.equal(calls.length,1);
 time=101;
 await load(['A','missing']);
 assert.equal(calls.length,2);
});
test('a failed read is retried on the next request',async()=>{
 let attempts=0;
 const load=priceCache(async()=>{if(!attempts++)throw Error('temporary');return new Map();});
 await assert.rejects(load(['A']));
 await load(['A']);
 assert.equal(attempts,2);
});
