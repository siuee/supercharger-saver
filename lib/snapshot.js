import {validateSchedule} from '../public/logic.js';

export function officialSnapshot(id,body,now=Date.now()){
 if(!body)return null;
 const {niek,apiData,...base}=body;
 const prices={},history={};
 const url='https://www.tesla.com/findus/location/supercharger/'+encodeURIComponent(id);
 for(const type of ['member','public','subscription']){
  const direct=body.prices?.[type],secondary=niek?.prices?.[type],api=apiData?.prices?.[type];
  const candidates=[];
  if(!apiData?.conflict){
   if(direct?.source==='Tesla public schedule'&&direct.sourceUrl===url&&
     ['tesla-reviewed','tesla-daily','actions-scraper','brightdata'].includes(direct.via))candidates.push(direct);
   if(secondary?.via==='niek'&&secondary.sourceUrl==='https://github.com/Niek/tesla-superchargers')candidates.push(secondary);
  }
  if(api?.via==='price-api'&&api.sourceUrl==='https://kilowattindex.com/site/'+id+'/')candidates.push(api);
  candidates.sort((a,b)=>Date.parse(b.updated)-Date.parse(a.updated));
  for(const book of candidates){
   const age=now-Date.parse(book.updated);
   if(!(age>=0)||age>=30*86400000&&book!==api||!book.zone||!/^[A-Z]{3}$/.test(book.currency))continue;
   try{
    new Intl.DateTimeFormat('en-US',{timeZone:book.zone});
    if(book===api&&book.reference){
     if(book.range?.length!==2||!book.range.every(Number.isFinite))continue;
     history[type]=book;
    }else{
     validateSchedule(book.schedule,book.currency);
     if(age<86400000)prices[type]=book;
     else history[type]=book;
    }
    break;
   }catch{continue;}
  }
 }
 if(!Object.keys(prices).length&&!Object.keys(history).length)return null;
 const updated=Object.values({...history,...prices}).map(b=>b.updated).sort().at(-1);
 return {...base,station:apiData?.conflict?{}:base.station,updated,prices,history,freshness:Object.keys(prices).length?'recent':'stale'};
}
