import test from 'node:test';
import assert from 'node:assert/strict';
import {matchSchedules} from '../lib/niek.js';
import {officialSnapshot} from '../lib/snapshot.js';
import {evaluate} from '../public/logic.js';
const updatedAt='2026-12-07T11:09:07.479Z',now=Date.parse(updatedAt);
const flat={metric:'kwh',currency:'EUR',rates:[.56]};
const row={type:'SITE_TYPE_SUPERCHARGER',access:'ACCESS_TYPE_PUBLIC',updatedAt,countryCode:'DE',
 location:{latitude:50.675336,longitude:8.279992},prices:{user:flat,member:{...flat,tou:[
 {start:'00:00',end:'11:00',rates:[.36]},{start:'11:00',end:'00:00',rates:[.41]}]}}};
const station={id:'Herbornq222',lat:50.675312,lng:8.280031};
test('Niek retains local member windows and public flat tariff without renewing age',()=>{
 const niek=matchSchedules([row],[station],now).get(station.id);
 const result=officialSnapshot(station.id,{niek},now);
 assert.equal(evaluate(result.prices.member,new Date(now)).current,.41);
 assert.equal(result.prices.public.schedule[0].rate,.56);
 const old=officialSnapshot(station.id,{niek},now+5*86400000);
 assert.deepEqual(old.prices,{});
 assert.equal(old.history.member.updated,updatedAt);
 assert.equal(officialSnapshot(station.id,{niek},now+31*86400000),null);
 const direct={...result.prices.member,source:'Tesla public schedule',via:'tesla-reviewed',sourceUrl:'https://www.tesla.com/findus/location/supercharger/'+station.id};
 assert.equal(officialSnapshot(station.id,{prices:{member:direct},niek},now).prices.member,direct);
});
test('Niek skips ambiguous matches, duplicate records, per-minute rates and incomplete days',()=>{
 assert.equal(matchSchedules([row],[station,{...station,id:'other'}],now).size,0);
 assert.equal(matchSchedules([row,row],[station],now).size,0);
 const bad={...row,prices:{member:{...flat,metric:'min'},user:{...flat,tou:[{start:'00:00',end:'11:00',rates:[.2]}]}}};
 assert.equal(matchSchedules([bad],[station],now).size,0);
});
