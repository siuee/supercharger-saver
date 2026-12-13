import {bodyFromDbRow} from './db.js';
import {officialSnapshot} from './snapshot.js';

// Cache only public station information, never raw database rows.
export function directory(stations,rows,now=Date.now()){
 const entries=stations.map(({id,name,country,address,lat,lng})=>{
  const saved=officialSnapshot(id,bodyFromDbRow(rows.get(id)),now);
  const books={};
  for(const type of ['member','public','subscription']){
   const b=saved?.prices[type]||saved?.history[type];
   if(b)books[type]={zone:b.zone,currency:b.currency,updated:b.updated,
    source:b.via==='niek'?'Niek':b.via==='price-api'?'Kilowatt Index':'Tesla',schedule:b.schedule,reference:b.reference,range:b.range};
  }
  return {id,name,country:country||'Other',address,lat,lng,books};
 });
 return entries.sort((a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id));
}
