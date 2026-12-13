import {fetchFallbackCatalog} from '../lib/service.js';
import {sql,getSyncState,setSyncState,ensureSchema} from '../lib/db.js';

await ensureSchema();
const data=await fetchFallbackCatalog();
const previous=await getSyncState('station_catalog');
const countries=new Set(data.stations.map(s=>s.country).filter(Boolean));
if(countries.size<2||data.stations.length<(previous?.stations?.length||0)*0.9){
 throw Error('Incomplete worldwide catalog. Keeping the previous snapshot.');
}
await setSyncState('station_catalog',data);
const stored=await getSyncState('station_catalog');
if(stored?.stations?.length!==data.stations.length)throw Error('Catalog verification failed');
console.log('Confirmed worldwide stations:',stored.stations.length,'country labels:',countries.size);

const q=sql();
const ids=stored.stations.map(s=>s.id);
await q.transaction([
 q`INSERT INTO price_queue(station_id)
 SELECT unnest(${ids}::text[])
 ON CONFLICT(station_id) DO UPDATE SET active=true WHERE NOT price_queue.active`,
 q`UPDATE price_queue SET active=false WHERE active AND NOT(station_id=ANY(${ids}::text[]))`
]);
console.log('Active queue size:',(await q`SELECT count(*) AS n FROM price_queue WHERE active`)[0].n);
