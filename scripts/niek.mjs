import {getSyncState,sql,setSyncState} from '../lib/db.js';
import {matchSchedules} from '../lib/niek.js';

const response=await fetch('https://raw.githubusercontent.com/Niek/tesla-superchargers/main/superchargers-with-pricing.json',
 {signal:AbortSignal.timeout(45000),redirect:'error'});
if(!response.ok)throw Error('Niek dataset unavailable: '+response.status);
const data=await response.json();
const catalog=await getSyncState('station_catalog');
const matches=matchSchedules(data,catalog.stations);
if(!matches.size)throw Error('No usable records. Keeping earlier observations.');
const q=sql();
const payload=JSON.stringify(Object.fromEntries(matches));
const changed=await q`
 INSERT INTO sync_state(key,value)
 SELECT 'niek:'||entry.key,entry.value FROM jsonb_each(${payload}::jsonb) entry
 ON CONFLICT(key) DO UPDATE SET value=EXCLUDED.value,updated_at=now()
 WHERE (EXCLUDED.value->>'updated')::timestamptz > (sync_state.value->>'updated')::timestamptz
 RETURNING key`;
const report={checkedAt:new Date().toISOString(),records:Object.keys(data).length,matched:matches.size,
 changed:changed.length,newest:[...matches.values()].map(v=>v.updated).sort().at(-1)};
await setSyncState('niek-report',report);
console.log(report);
