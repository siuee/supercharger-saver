import {gzipSync} from 'node:zlib';
import {sql,getSyncState} from '../lib/db.js';
import {alternative,groupSites} from '../lib/alternatives.js';
const base='https://ev-charging-price-api.onrender.com';
async function get(path){
 const response=await fetch(base+path,{redirect:'error',signal:AbortSignal.timeout(90000)});
 if(!response.ok)throw Error('EV source HTTP '+response.status);
 return response.json();
}
const before=await get('/health');
if(before.status!=='ok'||before.data_age_hours>48||!before.last_run||!Number.isInteger(before.stations)||before.stations<1||before.stations>500000)throw Error('EV snapshot unavailable');
const ids=new Set(),rows=[];
const countries=await get('/stats/countries');
if(countries.reduce((sum,c)=>sum+c.stations,0)!==before.stations)throw Error('Incomplete country totals');
const groups=[];
let codes=[],count=0;
function flushCountries(){
 if(codes.length)groups.push({codes:codes.join(','),count});
 codes=[];count=0;
}
for(const {country,stations} of countries){
 if(!/^[A-Z]{2}$/.test(country))throw Error('Unknown country format');
 if(count+stations>3000||codes.length>=75)flushCountries();
 codes.push(country);
 count+=stations;
}
flushCountries();
for(const group of groups){
 const begin=ids.size;
 const filters=group.count>10000?['nrel_afdc','openchargemap','dcfctracker']:[''];
 for(const source of filters){
  let total;
  for(let offset=0;offset===0||offset<total;offset+=1000){
   const query=new URLSearchParams({country:group.codes,limit:'1000',offset:String(offset)});
   if(source)query.set('source',source);
   const page=await get('/stations?'+query);
   total??=page.total;
   if(page.offset!==offset||total!==page.total||total>group.count||page.data.length!==Math.min(1000,total-offset))throw Error('Unexpected EV page');
   for(const item of page.data){
    if(!item.id||ids.has(item.id))throw Error('Repeated EV station');
    ids.add(item.id);
    const row=alternative(item);
    if(row)rows.push(row);
   }
  }
 }
 if(ids.size-begin!==group.count)throw Error('Incomplete country batch');
 console.log('Read',ids.size);
}
const after=await get('/health');
const prev=await getSyncState('ev-public');
if(after.last_run!==before.last_run||after.stations!==ids.size||rows.length<Math.max(1000,(prev?.eligible||0)*.85)||Date.parse(before.last_run)<Date.parse(prev?.built))throw Error('Unstable EV snapshot');
const tiles=groupSites(rows);
const meta={keys:[...tiles.keys()],built:after.last_run,eligible:rows.length,priced:rows.filter(s=>s.rates).length};
const data=Object.fromEntries([...tiles].map(([key,list])=>[key,{compressed:gzipSync(JSON.stringify(list)).toString('base64')}]));
data['ev-public']=meta;
const q=sql();
const commands=[];
let chunk={},size=0;
function flush(){
 const json=JSON.stringify(chunk);
 commands.push(q`INSERT INTO sync_state(key,value)
 SELECT item.key,item.value FROM jsonb_each(${json}::jsonb) item
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()
 WHERE sync_state.value<>EXCLUDED.value`);
 chunk={};size=0;
}
for(const [k,v] of Object.entries(data)){
 chunk[k]=v;
 size+=v.compressed?.length||0;
 if(size>400000)flush();
}
if(Object.keys(chunk).length)flush();
await q.transaction(commands);
if((await getSyncState('ev-public'))?.built!==after.last_run)throw Error('EV write unconfirmed');
console.log({eligible:meta.eligible,priced:meta.priced,tiles:tiles.size});
