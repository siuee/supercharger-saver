import {stationBodyFromDetail} from './service.js';

// Operator-supplied export contract, not a public Tesla API.
export async function loadFeed(endpoint,token,request=fetch,ids=null){
 const url=new URL(endpoint);
 if(url.protocol!=='https:'||url.username||url.password)throw Error('Invalid feed URL');
 if(ids){
  if(!ids.length||ids.length>33)throw Error('Invalid batch');
  url.searchParams.set('ids',ids.join(','));
 }
 const headers={Accept:'application/json'};
 if(token)headers.Authorization='Bearer '+token;
 const response=await request(url,{headers,redirect:'error',signal:AbortSignal.timeout(60000)});
 if(!response.ok)throw Object.assign(Error('Feed unavailable'),{status:response.status});
 const {stations}=await response.json();
 if(!Array.isArray(stations)||!stations.length)throw Error('Empty export');
 const index=new Map();
 for(const item of stations){
  const id=item?.detail?.locationSlug;
  if(typeof id!=='string'||!id||index.has(id))throw Error('Invalid or duplicate station');
  index.set(id,item);
 }
 return index;
}

export function feedStation(index,id,now=Date.now()){
 const item=index.get(id);
 if(!item||item.detail.locationSlug!==id)throw Error('Station mismatch');
 const at=Date.parse(item.observedAt);
 if(!(now-at>=0&&now-at<86400000)||!/(Z|[+-]\d{2}:\d{2})$/.test(item.observedAt))throw Error('Invalid observation time');
 return stationBodyFromDetail(item.detail,id,new Date(at).toISOString());
}
