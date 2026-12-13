import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ageLabel} from '../public/logic.js';
import {importBatch,retryMinutes} from '../lib/batch.js';
import {loadFeed} from '../lib/feed.js';

test('display cutoffs keep stale schedules out of rankings',()=>{
 const day=86400000;
 const checked=new Date(0).toISOString();
 assert.deepEqual([-1,day-1,day,7*day,7*day+1,30*day].map(t=>ageLabel(checked,t)),
 ['missing','recent','last-known','last-known','historical','missing']);
});
test('bounded feed call handles missing records and preserves original time',async()=>{
 const observedAt=new Date().toISOString();
 const detail={...JSON.parse(readFileSync(new URL('./tesla-fixture.json',import.meta.url))),locationSlug:'A',name:'A'};
 const ids=['A','B'];
 const feed=await loadFeed('https://example.org/feed',null,async url=>{
  assert.equal(url.searchParams.get('ids'),'A,B');
  return Response.json({stations:[{observedAt,detail}]});
 },ids);
 const saved=[];
 const result=await importBatch(ids,feed,async(s,r)=>saved.push([s.id,r.fetchedAt]));
 assert.deepEqual(saved,[['A',observedAt]]);
 assert.equal(result.failed,1);
 assert.equal(result.succeeded,1);
 await assert.rejects(importBatch(['A','A'],feed,assert.fail));
 await assert.rejects(importBatch(Array.from({length:34},(_,i)=>String(i)),feed,assert.fail));
});
test('rate limits and refusals delay further work',()=>{
 assert.equal(retryMinutes(429,1),30);
 assert.equal(retryMinutes(403,1),1440);
 assert.equal(retryMinutes(500,2),10);
 assert.equal(retryMinutes(500,20),360);
});
