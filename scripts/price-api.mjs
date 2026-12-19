import {rebuild} from '../lib/browse.js';
import {download,prepare} from '../lib/price-api.js';
import {getSyncState,setSyncState,sql} from '../lib/db.js';

const {rows,built}=await download();
const catalog=await getSyncState('station_catalog');
const {entries,extra,skipped}=prepare(rows,catalog.stations);
const previous=await getSyncState('price-api-report');
if(entries.length<Math.max(1,rows.length*.95,(previous?.imported||0)*.9))throw Error('Unexpected coverage drop. Previous data retained.');
if(previous?.built&&Date.parse(previous.built)>Date.parse(built))throw Error('Older snapshot rejected');
const recent=entries.filter(x=>Date.now()-Date.parse(x.value.updated)<86400000).length;
if(!recent)console.warn('::warning::No source observations in the last 24 hours. Retaining original timestamps.');
const report={recent,checkedAt:new Date().toISOString(),built,total:rows.length,imported:entries.length,
 extra:extra.length,skipped:skipped.length,newest:entries.map(x=>x.value.updated).sort().at(-1)};
const q=sql();
const commands=[];
for(let i=0;i<entries.length;i+=400){
 const payload=JSON.stringify(Object.fromEntries(entries.slice(i,i+400).map(x=>[x.id,x.value])));
 commands.push(q`INSERT INTO sync_state(key,value)
 SELECT 'price-api:'||item.key,item.value FROM jsonb_each(${payload}::jsonb) item
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()
 WHERE EXCLUDED.value->>'updated' >= sync_state.value->>'updated' AND EXCLUDED.value<>sync_state.value`);
}
commands.push(q`INSERT INTO sync_state(key,value) VALUES ('price-api-extra',${JSON.stringify(extra)}::jsonb)
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`);
// Verify every imported station in the same database snapshot as the writes.
const stamps=JSON.stringify(Object.fromEntries(entries.map(x=>[x.id,x.value.updated])));
commands.push(q`SELECT count(*)::int AS matched
 FROM jsonb_each_text(${stamps}::jsonb) expected
 JOIN sync_state actual ON actual.key='price-api:'||expected.key
 WHERE actual.value->>'updated'>=expected.value`);
const results=await q.transaction(commands);
if(results.at(-1)[0].matched!==entries.length)throw Error('Database coverage verification failed');
console.log('Verified database timestamps:',entries.length);
await rebuild(new Map(rows.map(s=>[s.id,{city:s.city}])));
report.checkedAt=new Date().toISOString();
await setSyncState('price-api-report',report);
console.log(report,skipped.slice(0,8));

if(process.env.GITHUB_ACTIONS==='true'){
 for(let attempt=0;attempt<8;attempt++){
  try{
   const response=await fetch('https://supercharger-saver.vercel.app/api/status',{redirect:'error',signal:AbortSignal.timeout(10000)});
   const live=(await response.json()).priceImport;
   if(live?.built===built&&live.imported===entries.length&&live.checkedAt===report.checkedAt){
    console.log('Production confirmed snapshot',built);
    break;
   }
  }catch{/* Short delay for transient production failures. */}
  if(attempt===7)throw Error('Production did not confirm the imported snapshot');
  await new Promise(resolve=>setTimeout(resolve,5000));
 }
}
