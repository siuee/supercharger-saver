import {validateSchedule} from '../public/logic.js';

export function officialSnapshot(id,body,now=Date.now()){
 if(!body)return null;
 const prices={},history={};
 const url='https://www.tesla.com/findus/location/supercharger/'+encodeURIComponent(id);
 for(const type of ['member','public']){
  const book=body.prices?.[type];
  if(book?.source!=='Tesla public schedule'||book.sourceUrl!==url||
     !['tesla-reviewed','tesla-daily','actions-scraper','brightdata'].includes(book.via))continue;
  const age=now-Date.parse(book.updated);
  if(!(age>=0&&age<30*86400000)||!book.zone||!/^[A-Z]{3}$/.test(book.currency))continue;
  try{
   validateSchedule(book.schedule,book.currency);
   new Intl.DateTimeFormat('en-US',{timeZone:book.zone});
   if(age<86400000)prices[type]=book;
   else history[type]=book;
  }catch{continue;}
 }
 if(!Object.keys(prices).length&&!Object.keys(history).length)return null;
 return {...body,prices,history,freshness:Object.keys(prices).length?'recent':'stale'};
}
