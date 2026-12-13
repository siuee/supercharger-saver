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
for(let offset=0;offset<before.stations;offset+=1000){
 const page=await get('/stations?limit=1000&offset='+offset);
 if(page.offset!==offset||page.total!==before.stations||page.data.length!==Math.min(1000,page.total-offset))throw Error('Unexpected EV page');
 for(const item of page.data){
  if(!item.id||ids.has(item.id))throw Error('Repeated EV station');
  ids.add(item.id);
  const row=alternative(item);
  if(row)rows.push(row);
 }
 if(offset%20000===0)console.log('Read',ids.size);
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
