import {getSyncState,upsertStationSuccess,getStationPrices} from '../lib/db.js';
import {reviewedBatch} from '../lib/reviewed.js';

const catalog=await getSyncState('station_catalog');
const rows=reviewedBatch(JSON.parse(process.env.REVIEWED_BATCH),catalog.stations);
for(const row of rows)await upsertStationSuccess(row.station,row);
const stored=await getStationPrices(rows.map(r=>r.station.id));
for(const row of rows){
 const result=stored.get(row.station.id);
 if(Date.parse(result?.fetchedAt)!==Date.parse(row.fetchedAt))throw Error('Unconfirmed write or newer record');
}
console.log('Confirmed reviewed schedules:',rows.length);
