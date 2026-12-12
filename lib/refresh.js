// Serialized by Actions concurrency. Stop on access denial or sustained outage.
export async function refresh({catalog,collect,save}){
 const report={startedAt:new Date().toISOString(),succeeded:0,failed:0,pending:0,unsupported:0};
 try{
  const stations=new Map((await catalog()).map(s=>[s.id,s]));
  report.pending=stations.size;
  let failures=0;
  for(const station of stations.values()){
   report.pending--;
   try{
    const {prices,updated,station:meta}=await collect(station);
    for(const book of Object.values(prices))book.via='tesla-daily';
    if(Object.keys(prices).length){
     await save(station,{prices,fetchedAt:updated,meta});
     report.succeeded++;
    }else report.unsupported++;
    failures=0;
   }catch(error){
    report.failed++;
    if(error.invalidRecord)continue;
    if([401,403,429].includes(error.status)||++failures>=5){
     report.error=error.status?'Tesla HTTP '+error.status:'Repeated collection or storage errors';
     break;
    }
   }
  }
 }catch{report.error='Station catalog unavailable';}
 report.finishedAt=new Date().toISOString();
 return report;
}
