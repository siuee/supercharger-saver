import {validateSchedule} from '../public/logic.js';

export function officialSnapshot(id,body,now=Date.now()){
 if(!body)return null;
 const prices={},history={};
 const url='https://www.tesla.com/findus/location/supercharger/'+encodeURIComponent(id);
 for(const type of ['member','public']){
  const direct=body.prices?.[type],secondary=body.niek?.prices?.[type];
  for(const book of [direct,secondary]){
  if(!book)continue;
  if(book===secondary){
   if(book.via!=='niek'||book.sourceUrl!=='https://github.com/Niek/tesla-superchargers')continue;
  }else if(book.source!=='Tesla public schedule'||book.sourceUrl!==url||
     !['tesla-reviewed','tesla-daily','actions-scraper','brightdata'].includes(book.via))continue;
  const age=now-Date.parse(book.updated);
  if(!(age>=0&&age<30*86400000)||!book.zone||!/^[A-Z]{3}$/.test(book.currency))continue;
  try{
   validateSchedule(book.schedule,book.currency);
   new Intl.DateTimeFormat('en-US',{timeZone:book.zone});
   if(age<86400000)prices[type]=book;
   else if(!history[type]||Date.parse(book.updated)>Date.parse(history[type].updated))history[type]=book;
   if(prices[type]){delete history[type];break;}
  }catch{continue;}
  }
 }
 if(!Object.keys(prices).length&&!Object.keys(history).length)return null;
 const {niek,...base}=body;
 const updated=Object.values({...history,...prices}).map(b=>b.updated).sort().at(-1);
 return {...base,updated,prices,history,freshness:Object.keys(prices).length?'recent':'stale'};
}
