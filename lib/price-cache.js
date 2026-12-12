// Per-instance cache keyed by station, never by a visitor's coordinates.
// Register all misses before yielding so overlapping requests share work.
export function priceCache(fetchRows,{ttl=60000,capacity=5000,clock=Date.now}={}){
 const rows=new Map(),pending=new Map();
 return async function load(ids){
  const result=new Map(),missing=[],waiting=new Set();
  const now=clock();
  for(const id of new Set(ids)){
   const entry=rows.get(id);
   if(entry?.until>now){
    if(entry.value)result.set(id,entry.value);
   }else if(pending.has(id))waiting.add(pending.get(id));
   else missing.push(id);
  }
  if(missing.length){
   const batch=Promise.resolve().then(()=>fetchRows(missing)).then(values=>{
    const until=clock()+ttl;
    for(const id of missing){
     rows.delete(id);
     if(rows.size>=capacity)rows.delete(rows.keys().next().value);
     rows.set(id,{value:values.get(id),until});
    }
    return values;
   }).finally(()=>{for(const id of missing)pending.delete(id);});
   for(const id of missing)pending.set(id,batch);
   waiting.add(batch);
  }
  const batches=await Promise.all(waiting);
  const wanted=new Set(ids);
  for(const batch of batches){
   for(const [id,value] of batch)if(wanted.has(id))result.set(id,value);
  }
  return result;
 };
}
