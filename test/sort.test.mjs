import test from 'node:test';
import assert from 'node:assert/strict';
import {evaluate,compareStops,ageLabel} from '../public/logic.js';

const reference=new Date('2026-12-13T06:35:28Z');
function stop(id,d,now,low,at,old=false,currency='USD'){
 const book={currency,zone:'America/Chicago',schedule:[
  {from:'00:00',to:at,rate:now},{from:at,to:'24:00',rate:low}
 ]};
 return {id,d,book,[old?'saved':'e']:evaluate(book,reference)};
}
const data=[
 stop('near',1,.40,.16,'11:00'),
 stop('early',3,.24,.19,'03:00'),
 stop('cheap',4,.28,.12,'08:00'),
 stop('now',5,.17,.17,'08:00'),
 stop('old',7,.16,.16,'08:00',true),
 {id:'unknown',d:2}
];
const sorted=(rows,key,merge=false)=>[...rows].sort((a,b)=>compareStops(a,b,key,merge)).map(s=>s.id);
for(const [key,expected,combined] of [
 ['now','now early cheap near old unknown','old now early cheap near unknown'],
 ['later','cheap near now early old unknown','cheap near old now early unknown'],
 ['earliest','now early cheap near old unknown','old now early cheap near unknown'],
 ['distance','near unknown early cheap now old','near unknown early cheap now old']
]){
 test(key+' is independent of input order, repeated toggles and missing rates',()=>{
  for(let i=0;i<data.length;i++){
   const rows=data.slice(i).concat(data.slice(0,i));
   assert.deepEqual(sorted(rows,key),expected.split(' '));
   assert.deepEqual(sorted(rows,key,true),combined.split(' '));
   assert.deepEqual(sorted(rows.reverse(),key),expected.split(' '));
  }
 });
}
test('same-minute minima compare price, distance and stable ID, within currency',()=>{
 const rows=[stop('b',2,.3,.16,'06:00'),stop('a',2,.3,.16,'06:00'),
  stop('c',1,.3,.16,'06:00'),stop('d',1,.3,.17,'06:00'),stop('e',5,.3,.2,'06:00',false,'CAD')];
 assert.deepEqual(sorted(rows,'earliest'),['e','c','a','b','d']);
});
test('observation expires exactly at 24 hours, even if fetched again',()=>{
 const t=reference.getTime();
 assert.equal(ageLabel(reference.toISOString(),t+86399999),'recent');
 assert.equal(ageLabel(reference.toISOString(),t+86400000),'last-known');
});
test('lowest start crosses midnight and handles skipped and repeated DST hours',()=>{
 const book={zone:'America/Chicago',currency:'USD',schedule:[
  {from:'00:00',to:'01:00',rate:.4},{from:'01:00',to:'01:30',rate:.2},
  {from:'01:30',to:'02:00',rate:.3},{from:'02:00',to:'03:00',rate:.1},{from:'03:00',to:'24:00',rate:.4}
 ]};
 assert.equal(evaluate(book,new Date('2026-12-13T23:00Z')).start.toISOString(),'2026-12-14T08:00:00.000Z');
 assert.equal(evaluate(book,new Date('2026-03-08T06:00Z')).low,.2);
 const fall=evaluate(book,new Date('2026-11-01T06:45Z'),1);
 assert.equal(fall.start.toISOString(),'2026-11-01T07:00:00.000Z');
});
