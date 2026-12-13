import test from 'node:test';
import assert from 'node:assert/strict';
import {alternative,grid,tilesFor,closest} from '../lib/alternatives.js';
const s={id:'1',lat:32.8,lng:-96.9,source:'nrel_afdc',network:'7CHARGE',status:'available',access:'public',dc_fast_count:2,connector_types:['J1772COMBO','TESLA'],pricing:{currency:'USD',updated_at:'2025-10-01',price_per_kwh_all:[.45,.3]}};
test('separate DC networks, exclude restricted and planned chargers',()=>{
 for(const mod of [{access:'Private'},{access:'Public - Membership Required'},{network:'Tesla'},{status:'planned'},{lat:NaN},{dc_fast_count:0}])assert.equal(alternative({...s,...mod}),null);
 const row=alternative(s);
 assert.deepEqual(row.plugs,['CCS1','NACS']);
 assert.equal(row.rates.min,.3);
 assert.equal(row.rates.max,.45);
 for(const mod of [{note:'Free until October'},{is_free:true},{price_per_min:.2},{updated_at:null}])assert.equal(alternative({...s,pricing:{...s.pricing,...mod}}).rates,null);
});
test('preserve nearest list and merge overlapping sources',()=>{
 const row=alternative(s);
 assert.equal(closest([row,{...row,id:'2',source:'openchargemap'},{...row,lat:35}],row,10).length,1);
 const key=grid({lat:-2,lng:-179.99});
 assert.equal(tilesFor([key],{lat:-2,lng:179.99},10).length,1);
 assert.equal(tilesFor([key],s,10).length,0);
});

import handler from '../api/alternatives.js';
test('nearby request validation rejects unsupported filters and missing coordinates before DB use',async()=>{
 for(const params of ['','lat=32&lng=45&radius=10&page=-1','lat=32&lng=45&radius=10&page=1.5','lat=33&lng=80&radius=11','lat=91&lng=20&radius=10','lat=0&lng=2&radius=50&power=900','lat=&lng=1&radius=50']){
  const res={setHeader(){},end(body){this.message=JSON.parse(body)}};
  await handler({method:'GET',url:'/api/alternatives?'+params},res);
  assert.equal(res.statusCode,400);
  assert.ok(res.message.error);
 }
});
test('tile selection covers latitude boundaries and worldwide radius limits',()=>{
 for(const lat of [-89.5,-65,-1.99,0,42,71,89.5]){
  for(const lng of [-179.99,0,26,179.99]){
   for(const radius of [10,25,50,100]){
    const center={lat,lng};
    const points=Array.from({length:36},(_,i)=>({lat:Math.min(90,Math.max(-90,lat+Math.sin(i)*radius/72)),lng:(lng+540+Math.cos(i)*radius/72)%360-180}));
    const keys=points.map(grid);
    const selected=tilesFor(keys,center,radius);
    for(const point of points)assert.ok(selected.includes(grid(point)));
   }
  }
 }
});

test('drop near-zero ocean placeholders during import and cached reads, keep Greenwich',()=>{
 const location={...s,lat:-.00012,lng:.03};
 assert.equal(alternative(location),null);
 assert.deepEqual(closest([location],{lat:0,lng:0},25),[]);
 assert.ok(alternative({...location,lat:51.48,lng:0}));
 assert.ok(alternative({...location,lat:0,lng:-78}));
});
