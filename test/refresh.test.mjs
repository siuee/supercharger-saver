import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {refresh} from '../lib/refresh.js';
import {officialSnapshot} from '../lib/snapshot.js';
import {stationBodyFromDetail} from '../lib/service.js';
import {evaluate} from '../public/logic.js';

const detail={name:'Fixture',...JSON.parse(readFileSync(new URL('./tesla-fixture.json',import.meta.url)))};
const instant=Date.parse('2026-12-12T17:59:00Z');
const collect=async s=>stationBodyFromDetail(detail,s.id,new Date(instant).toISOString());
test('daily collection deduplicates stations and ranks the right local category across noon',async()=>{
 const writes=[];
 const result=await refresh({catalog:async()=>[{id:'A'},{id:'A'}],collect,save:async(s,row)=>writes.push(row)});
 assert.equal(result.succeeded,1);
 assert.equal(writes.length,1);
 const row=officialSnapshot('A',writes[0],instant);
 const now=evaluate(row.prices.member,new Date(instant));
 assert.equal(now.current,.33);
 assert.equal(now.low,.20);
 assert.equal(now.start.toISOString(),'2026-12-13T06:00:00.000Z');
 assert.equal(evaluate(row.prices.public,new Date(instant+60000)).current,.66);
 assert.equal(evaluate(row.prices.member,new Date(instant+60000)).current,.41);
 assert.equal(officialSnapshot('B',row,instant),null);
 const old=officialSnapshot('A',row,instant+86400000);
 assert.deepEqual(old.prices,{});
 assert.ok(old.history.member);
});
test('reject approximate, invalid, unsupported or untrusted prices',async()=>{
 const row=await collect({id:'A'});
 for(const via of ['afdc','chargealong','browser-scout',undefined]){
  row.prices.member.via=via;
  assert.equal(officialSnapshot('A',row,instant),null);
 }
 row.prices.member.via='tesla-daily';
 row.prices.member.schedule.pop();
 assert.equal(officialSnapshot('A',row,instant),null);
});
test('access refusal stops the batch and preserves existing rows',async()=>{
 const result=await refresh({catalog:async()=>[{id:'a'},{id:'b'}],
  collect:async()=>{throw Object.assign(Error(),{status:403});},save:assert.fail});
 assert.equal(result.failed,1);
 assert.equal(result.pending,1);
 assert.match(result.error,/403/);
});

test('Find Us opens the selected Supercharger without visitor coordinates',async()=>{
 const {teslaMapUrl}=await import('../public/logic.js');
 assert.equal(teslaMapUrl('southlaketxsupercharger'),'https://www.tesla.com/findus?location=southlaketxsupercharger&functionType=supercharger');
 assert.equal(new URL(teslaMapUrl('45386')).searchParams.get('location'),'45386');
});
