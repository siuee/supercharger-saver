import {setTimeout as delay} from 'node:timers/promises';
import {getCatalog,stationBodyFromDetail} from '../lib/service.js';
import {ensureSchema,setSyncState,setLastScraperRun,upsertStationSuccess} from '../lib/db.js';
import {refresh} from '../lib/refresh.js';

import {loadFeed,feedStation} from '../lib/feed.js';
const endpoint=process.env.TESLA_FEED_URL;
let feed,feedFailed=false;
await ensureSchema();
const report=await refresh({
 async catalog(){
  const data=await getCatalog(true);
  const stations=data.stations.filter(s=>data.source==='tesla'||['USA','US','United States','United States of America'].includes(s.country));
  if(!stations.length)throw Error('Empty catalog');
  await setSyncState('station_catalog',{...data,stations});
  if(!endpoint)return stations;
  try{
   feed=await loadFeed(endpoint,process.env.TESLA_FEED_TOKEN);
   const covered=stations.filter(station=>feed.has(station.id));
   if(!covered.length)throw Error('No matching stations');
   return covered;
  }catch{
   feedFailed=true;
   throw Error('Feed unavailable');
  }
 },
 async collect(station){
  if(feed){
   try{return feedStation(feed,station.id);}
   catch{throw Object.assign(Error('Invalid feed row'),{invalidRecord:true});}
  }
  await delay(500);
  const url=new URL('https://www.tesla.com/api/findus/get-charger-details');
  url.search=new URLSearchParams({locationSlug:station.id,programType:'supercharger',locale:'en-US',isInHkMoTw:String(!!station.inHkMoTw)});
  const response=await fetch(url,{signal:AbortSignal.timeout(15000),headers:{Accept:'application/json'}});
  if(!response.ok)throw Object.assign(Error('Tesla HTTP '+response.status),{status:response.status});
  const detail=(await response.json())?.data?.data;
  if(detail?.locationSlug && detail.locationSlug!==station.id)throw Error('Wrong station');
  return stationBodyFromDetail(detail,station.id);
 },
 save:upsertStationSuccess
});
report.source=endpoint?'authorized-export':'find-us';
if(feedFailed)report.error='Invalid or unavailable export';
await setLastScraperRun(report);
console.log(report);
if(report.error||!report.succeeded)process.exitCode=1;
