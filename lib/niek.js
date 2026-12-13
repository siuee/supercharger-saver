import {distance,validateSchedule,ageLabel} from '../public/logic.js';

const zones={
 AT:'Vienna',BE:'Brussels',CH:'Zurich',CZ:'Prague',DE:'Berlin',DK:'Copenhagen',
 EE:'Tallinn',ES:'Madrid',FI:'Helsinki',FR:'Paris',GB:'London',GR:'Athens',
 HR:'Zagreb',HU:'Budapest',IE:'Dublin',IT:'Rome',LT:'Vilnius',LU:'Luxembourg',
 NL:'Amsterdam',NO:'Oslo',PL:'Warsaw',PT:'Lisbon',RO:'Bucharest',SE:'Stockholm',
 SI:'Ljubljana',SK:'Bratislava',TR:'Istanbul'
};
function timeZone(code,lat,lng){
 if(code==='ES'&&lat<31)return 'Atlantic/Canary';
 if(code==='PT'&&lng<-24)return 'Atlantic/Azores';
 if(code==='PT'&&lng<-15)return 'Atlantic/Madeira';
 if(lat<34||lat>72||lng< -12||lng>46||!Object.hasOwn(zones,code))return null;
 return 'Europe/'+zones[code];
}
function single(rates){
 if(!Array.isArray(rates)||rates.length!==1)throw Error('Ambiguous rate');
 return rates[0];
}
function bookFor(book,zone,updated){
 if(book?.metric!=='kwh'||!book.currency)throw Error('Unsupported unit');
 if(book.tou!=null&&!Array.isArray(book.tou))throw Error('Invalid windows');
 const schedule=book.tou?.length?book.tou.map(w=>({
  from:w.start,to:w.end==='00:00'?'24:00':w.end,rate:single(w.rates)
 })):[{from:'00:00',to:'24:00',rate:single(book.rates)}];
 validateSchedule(schedule,book.currency);
 return {schedule,currency:book.currency,updated,zone,via:'niek',source:'Niek · Tesla Superchargers',
  sourceUrl:'https://github.com/Niek/tesla-superchargers'};
}
export function matchSchedules(dataset,catalog,now=Date.now()){
 const result=new Map(),seen=new Set();
 for(const row of Object.values(dataset)){
  if(row?.type!=='SITE_TYPE_SUPERCHARGER'||row.access!=='ACCESS_TYPE_PUBLIC'||
    ageLabel(row.updatedAt,now)==='missing'||!row.updatedAt?.endsWith('Z'))continue;
  const {latitude:lat,longitude:lng}=row.location||{};
  if(!Number.isFinite(lat)||!Number.isFinite(lng))continue;
  const zone=timeZone(row.countryCode,lat,lng);
  if(!zone)continue;
  // Tesla numeric IDs are not Supercharge.info row IDs. Require physical proximity.
  const nearby=catalog.filter(s=>Math.abs(s.lat-lat)<0.002&&Math.abs(s.lng-lng)<0.007&&distance(s,{lat,lng})<=0.093);
  const exact=nearby.find(s=>s.id===String(row.trtId));
  const station=exact||(nearby.length===1&&distance(nearby[0],{lat,lng})<0.05?nearby[0]:null);
  if(!station)continue;
  if(seen.has(station.id)){result.delete(station.id);continue;}
  seen.add(station.id);
  const prices={};
  for(const [type,key] of [['member','member'],['public','user']]){
   try{prices[type]=bookFor(row.prices?.[key],zone,row.updatedAt);}catch{continue;}
  }
  if(Object.keys(prices).length)result.set(station.id,{prices,updated:row.updatedAt});
 }
 return result;
}
