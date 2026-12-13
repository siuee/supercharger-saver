import {validateSchedule} from '../public/logic.js';

const time=h=>String(h).padStart(2,'0')+':00';

// A reviewed batch contains whole-hour local-currency/kWh windows from Tesla's station charts.
export function reviewedBatch({observedAt,zone,stations,currency='USD'},catalog,now=Date.now()){
 const age=now-Date.parse(observedAt);
 if(!observedAt?.endsWith('Z')||!(age>=0&&age<86400000))throw Error('Expired or invalid check time');
 if(!zone)throw Error('Missing timezone');
 new Intl.DateTimeFormat('en-US',{timeZone:zone});
 if(!Array.isArray(stations)||!stations.length||stations.length>100)throw Error('Invalid batch size');
 const divisor=10**new Intl.NumberFormat('en',{style:'currency',currency}).resolvedOptions().maximumFractionDigits;
 const byId=new Map(catalog.map(station=>[station.id,station]));
 return stations.map(([id,hours,member,other])=>{
  const station=byId.get(id);
  if(!station||!byId.delete(id))throw Error('Unknown or duplicate station');
  if(!Array.isArray(hours)||hours[0]!==0||hours.some((h,i)=>!Number.isInteger(h)||h>=24||(i&&hours[i-1]>=h)))throw Error('Invalid hours');
  const prices={};
  for(const [type,cents] of [['member',member],['public',other]]){
   if(type==='public'&&cents===undefined)continue;
   if(!Array.isArray(cents)||cents.length!==hours.length||cents.some(c=>!Number.isInteger(c)||c<0))throw Error('Invalid rates');
   const schedule=hours.map((h,i)=>({from:time(h),to:time(hours[i+1]??24),rate:cents[i]/divisor}));
   validateSchedule(schedule,currency);
   prices[type]={schedule,zone,currency,source:'Tesla public schedule',via:'tesla-reviewed',
    sourceUrl:'https://www.tesla.com/findus/location/supercharger/'+encodeURIComponent(id),updated:observedAt,manual:true};
  }
  return {station,prices,fetchedAt:observedAt};
 });
}
