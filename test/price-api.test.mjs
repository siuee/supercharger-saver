import test from 'node:test';
import assert from 'node:assert/strict';
import {prepare,convert,download,shouldImportSnapshot} from '../lib/price-api.js';
import {officialSnapshot} from '../lib/snapshot.js';
import {directory} from '../lib/directory.js';
const hourly_24=Array.from({length:24},(_,i)=>i<8?.2:.45);
const tesla={hourly_24,same_every_day:true};
const row={id:'45384',currency:'USD',timezone:'America/Chicago',last_checked:'2026-12-10T06:32:43Z',
 pricing_model:'Time-of-use',latitude:32.9,longitude:-96.9,country_code:'US',prices:{tesla,other_ev:tesla,other_ev_membership:tesla}};
const now=Date.parse(row.last_checked);
test('scheduled import compares snapshot instants and retries an unfinished import',()=>{
 const source={scraped_at:'2026-12-10T05:30:00Z',priced:1};
 const site={configured:true,priceImport:{built:'2026-12-09T23:30:00-06:00'}};
 assert.equal(shouldImportSnapshot(source,site,now),false);
 assert.equal(shouldImportSnapshot(source,{configured:true},now),true);
 assert.equal(shouldImportSnapshot({...source,scraped_at:'2026-12-10T05:31:00Z'},site,now),true);
 assert.equal(shouldImportSnapshot({...source,scraped_at:'2026-12-10T05:29:00Z'},site,now),false);
 assert.throws(()=>shouldImportSnapshot({...source,priced:0},site,now),/invalid snapshot/);
});
test('price API maps payer schedules and keeps the observation time',()=>{
 const apiData=convert(row);
 const res=officialSnapshot(row.id,{apiData},now);
 assert.deepEqual(Object.keys(res.prices),['member','public','subscription']);
 assert.deepEqual(res.prices.member.schedule,[{from:'00:00',to:'08:00',rate:.2},{from:'08:00',to:'24:00',rate:.45}]);
 const old=officialSnapshot(row.id,{apiData},now+86400000);
 assert.deepEqual(old.prices,{});
 assert.equal(Date.parse(old.history.member.updated),now);
});
test('dynamic and weekday-specific rates never become current',()=>{
 for(const r of [{...row,pricing_model:'Dynamic'},{...row,prices:{tesla:{...tesla,same_every_day:false}}}]){
  const apiData=convert(r);
  const res=officialSnapshot(row.id,{apiData},now);
  assert.deepEqual(res.prices,{});
  assert.deepEqual(res.history.member.range,[.2,.45]);
  assert.equal(directory([{id:row.id}],new Map([[row.id,{apiData}]]),now)[0].books.member.source,'Kilowatt Index');
 }
});
test('conflicting coordinates use source metadata and do not borrow another station tariff',()=>{
 const result=prepare([row],[{id:row.id,lat:0,lng:0}]);
 assert.equal(result.extra[0].lat,row.latitude);
 assert.equal(result.entries[0].value.conflict,true);
});
test('partial API snapshots are rejected',async()=>{
 await assert.rejects(download(async url=>Response.json(url.endsWith('/')?{scraped_at:row.last_checked,stations:2}:{total:2,offset:0,results:[row]})));
});

test('import rejects count drift, future checks and changing deployments',async()=>{
 const root={scraped_at:row.last_checked,stations:1};
 const page={total:1,offset:0,results:[row]};
 const run=(a,b,c=a)=>{const replies=[a,b,c];return download(async()=>Response.json(replies.shift()));};
 assert.equal((await run(root,page)).rows.length,1);
 assert.equal((await run({...root,stations:2,priced:1},page)).rows.length,1);
 await assert.rejects(run({...root,stations:2},page),/count mismatch/);
 await assert.rejects(run(root,{...page,results:[{...row,last_checked:'2099-01-01'}]}),/after snapshot/);
 await assert.rejects(run(root,page,{...root,scraped_at:'2026-12-11'}),/changed/);
});
