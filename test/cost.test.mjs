import test from 'node:test';
import assert from 'node:assert/strict';
import {energy,compare,mileageExample} from '../public/cost.js';
test('battery estimate, equal rates, price order and zero rates',()=>{
 assert.equal(energy(75,20,80),45);
 assert.equal(compare(45,.17,.16).difference.toFixed(2),'0.45');
 assert.equal(compare(45,.16,.17).difference.toFixed(2),'0.45');
 assert.deepEqual(compare(1,0,0),{first:0,second:0,difference:0});
});
test('invalid numbers, inverted targets and excessive amounts are rejected',()=>{
 for(const v of [NaN,Infinity,-1,501,null,undefined]){assert.equal(energy(v,10,90),null);assert.equal(compare(v,1,2),null);}
 assert.equal(energy(80,80,80),null);
 assert.equal(energy(80,90,20),null);
 assert.equal(compare(80,-1,0),null);
});

test('calculator and homepage share the same vehicle references',()=>{
 assert.match(mileageExample(40),/154 miles in a Model 3 or 138 miles in a Model Y/);
 assert.match(mileageExample(45),/173 miles in a Model 3 or 155 miles in a Model Y/);
 assert.match(mileageExample(20.5),/79 miles in a Model 3 or 71 miles in a Model Y/);
 for(const invalid of [NaN,0,-1,501])assert.equal(mileageExample(invalid),'');
});
