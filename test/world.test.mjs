import test from 'node:test';
import assert from 'node:assert/strict';
import {reviewedBatch} from '../lib/reviewed.js';
import {normalizeFallbackCatalog} from '../lib/service.js';
import {evaluate,validateSchedule} from '../public/logic.js';
import {officialSnapshot} from '../lib/snapshot.js';
import {parseDetail} from '../lib/tesla.js';

const catalog=normalizeFallbackCatalog(['Japan','France','USA'].map((country,i)=>({
 locationId:String(i),status:'OPEN',gps:{latitude:35,longitude:139},address:{country}
})));
test('global catalog and local minor units survive snapshot and evaluation',()=>{
 assert.deepEqual(catalog.map(s=>s.country),['Japan','France','USA']);
 const now=Date.parse('2026-12-12T14:30:00Z');
 const [row]=reviewedBatch({observedAt:new Date(now).toISOString(),zone:'Asia/Tokyo',
  currency:'JPY',stations:[['0',[0,8],[45,70]]]},catalog,now);
 const book=officialSnapshot('0',row,now).prices.member;
 const result=evaluate(book,new Date(now));
 assert.equal(result.current,70);
 assert.equal(result.low,45);
 assert.equal(result.start.toISOString(),'2026-12-12T15:00:00.000Z');
 assert.throws(()=>validateSchedule(book.schedule,'USD'));
 assert.throws(()=>validateSchedule(book.schedule,'ZZZ'));
});
test('international export accepts valid high nominal rates without currency conversion',()=>{
 const detail={timeZone:'Asia/Seoul',effectivePricebooks:[{vehicleMakeType:'TSLA',feeType:'CHARGING',uom:'kwh',currencyCode:'KRW',rateBase:340,isTou:false}]};
 assert.equal(parseDetail(detail,'example').member.schedule[0].rate,340);
});
