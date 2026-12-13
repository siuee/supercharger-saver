import {sql,getSyncState,setSyncState,upsertStationSuccess,setLastScraperRun} from '../lib/db.js';
import {loadFeed} from '../lib/feed.js';
import {importBatch,retryMinutes} from '../lib/batch.js';

const endpoint=process.env.TESLA_BATCH_URL;
const preview=process.env.PREVIEW==='true';
if(!preview&&!endpoint)throw Error('Set an authorized batch endpoint first');
const q=sql();
const state=await getSyncState('batch_retry');
if(!preview&&state?.until>Date.now()){
 console.log('Waiting for retry window');
 process.exit(0);
}
// Keep old work ahead of new demand. Prefer popular stops within each age group.
const rows=await q`
 SELECT p.station_id FROM price_queue p
 LEFT JOIN scout_wanted w ON w.station_id=p.station_id AND w.updated_at>now()-interval '7 days'
 WHERE p.active AND (p.attempted_at IS NULL OR p.attempted_at<=now()-interval '24 hours')
 ORDER BY date_trunc('day',p.attempted_at) ASC NULLS FIRST,
 w.hits DESC NULLS LAST,p.attempted_at,p.station_id LIMIT 33`;
const ids=rows.map(r=>r.station_id);
if(preview||!ids.length){
 console.log('Eligible in next batch:',ids.length);
 process.exit(0);
}
const report={source:'authorized-batch',startedAt:new Date().toISOString()};
try{
 const feed=await loadFeed(endpoint,process.env.TESLA_FEED_TOKEN,fetch,ids);
 Object.assign(report,await importBatch(ids,feed,upsertStationSuccess));
 if(report.failed===ids.length)throw Error('No usable records');
 await q`UPDATE price_queue SET attempted_at=now() WHERE station_id=ANY(${ids}::text[])`;
 if(state?.failures)await setSyncState('batch_retry',{failures:0});
}catch(e){
 const failures=(state?.failures||0)+1;
 const minutes=retryMinutes(e.status,failures);
 await setSyncState('batch_retry',{failures,until:Date.now()+minutes*60000});
 report.error='Batch interrupted';
 console.error('Retry after',minutes,'minutes');
 process.exitCode=1;
}
report.finishedAt=new Date().toISOString();
await setLastScraperRun(report);
console.log(report);
