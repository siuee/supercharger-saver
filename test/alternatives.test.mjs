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
