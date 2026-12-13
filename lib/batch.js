import {feedStation} from './feed.js';

export function retryMinutes(status,failures){
 if(status===401||status===403)return 1440;
 return Math.min(360,(status===429?30:5)*2**Math.min(7,failures-1));
}

export async function importBatch(ids,index,save,now=Date.now()){
 if(!ids.length||ids.length>33||new Set(ids).size!==ids.length)throw Error('Invalid batch');
 const result={succeeded:0,unsupported:0,failed:0};
 for(const id of ids){
  let item;
  try{item=feedStation(index,id,now);}
  catch{result.failed++;continue;}
  if(!Object.keys(item.prices).length){result.unsupported++;continue;}
  for(const book of Object.values(item.prices))book.via='tesla-daily';
  await save({id},{prices:item.prices,fetchedAt:item.updated,meta:item.station});
  result.succeeded++;
 }
 return result;
}
