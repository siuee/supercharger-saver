import {fetchFallbackCatalog} from '../lib/service.js';
import {getSyncState,setSyncState,ensureSchema} from '../lib/db.js';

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
