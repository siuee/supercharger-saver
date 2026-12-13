import {download,prepare} from '../lib/price-api.js';
import {getSyncState,sql} from '../lib/db.js';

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
for(const [key,data] of [['price-api-extra',extra],['price-api-report',report]]){
 commands.push(q`INSERT INTO sync_state(key,value) VALUES (${key},${JSON.stringify(data)}::jsonb)
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()`);
}
await q.transaction(commands);
console.log(report,skipped.slice(0,8));
