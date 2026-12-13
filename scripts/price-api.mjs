import {download,prepare} from '../lib/price-api.js';
import {getSyncState,sql} from '../lib/db.js';

const {rows,built}=await download();
const catalog=await getSyncState('station_catalog');
const {entries,extra,skipped}=prepare(rows,catalog.stations);
const previous=await getSyncState('price-api-report');
if(entries.length<Math.max(1,rows.length*.95,(previous?.imported||0)*.9))throw Error('Unexpected coverage drop. Previous data retained.');
const report={checkedAt:new Date().toISOString(),built,total:rows.length,imported:entries.length,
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
