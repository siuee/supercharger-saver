import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedBatch} from '../lib/reviewed.js';
import {officialSnapshot} from '../lib/snapshot.js';
import {evaluate} from '../public/logic.js';
const now=Date.parse('2026-12-13T00:06:00Z');
const batch={observedAt:new Date(now).toISOString(),zone:'America/Chicago',stations:[['A',[0,4,10,16],[17,22,42,38],[27,35,67,61]]]};
const catalog=[{id:'A'}];
test('reviewed Tesla chart starts at midnight even when graph starts at 4am',()=>{
 const [row]=reviewedBatch(batch,catalog,now);
 const {prices}=officialSnapshot('A',row,now);
 const result=evaluate(prices.member,new Date(now));
 assert.equal(result.current,.38);
 assert.equal(result.low,.17);
 assert.equal(result.start.toISOString(),'2026-12-13T06:00:00.000Z');
 assert.equal(evaluate(prices.public,new Date(now)).current,.61);
 assert.deepEqual(officialSnapshot('A',row,now+86400000).prices,{});
});
test('reviewed imports reject invalid stations, windows and old checks',()=>{
 assert.throws(()=>reviewedBatch(batch,[],now));
 assert.throws(()=>reviewedBatch(batch,catalog,now+86400000));
 assert.throws(()=>reviewedBatch({...batch,stations:[['A',[0,6],[12]]]},catalog,now));
 assert.throws(()=>reviewedBatch({...batch,stations:[...batch.stations,...batch.stations]},catalog,now));
});
