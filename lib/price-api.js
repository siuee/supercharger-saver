export const API='https://tesla-supercharger-price-api.vercel.app';
export function shouldImportSnapshot(source, site, now=Date.now()){
 const published=Date.parse(source.scraped_at),imported=Date.parse(site.priceImport?.built);
 if(!Number.isFinite(published)||published>now||!(source.priced>0))throw Error('The price API returned invalid snapshot metadata');
 if(!site.configured)throw Error('The website price database is unavailable');
 return !Number.isFinite(imported)||published>imported;
}
export async function download(request=fetch){
 async function get(path){
  const response=await request(API+path,{signal:AbortSignal.timeout(45000),redirect:'error'});
  if(!response.ok)throw Error('Price API HTTP '+response.status);
  return response.json();
 }
 const start=await get('/');
 const built=Date.parse(start.scraped_at);
 if(!Number.isFinite(built)||built>Date.now()||!Number.isInteger(start.stations))throw Error('Invalid snapshot metadata');
 const rows=[],ids=new Set();
 let total;
 do{
  const page=await get('/stations?sort=name&full=true&limit=750&offset='+rows.length);
  total??=page.total;
  if(total!==(start.priced??start.stations)||total>start.stations||!Array.isArray(page.results)||page.results.length>750)throw Error('Snapshot count mismatch');
  if(!Number.isInteger(total)||total<1||total>50000||page.total!==total||page.offset!==rows.length||!page.results?.length)throw Error('Incomplete price API page');
  for(const row of page.results){
   if(!row.id||ids.has(row.id))throw Error('Invalid or duplicate price API identifier');
   if(Date.parse(row.last_checked)>built)throw Error('Observation after snapshot build');
   ids.add(row.id);
   rows.push(row);
  }
 }while(rows.length<total);
 if(rows.length!==total||!start.scraped_at||(await get('/')).scraped_at!==start.scraped_at)throw Error('Price snapshot changed during import');
 return {rows,built:start.scraped_at};
}

import {validateSchedule,distance} from '../public/logic.js';
const hour=n=>String(n).padStart(2,'0')+':00';
export function convert(row){
 const updated=row.last_checked,zone=row.timezone,currency=row.currency;
 if(!/^[a-zA-Z0-9_-]{1,150}$/.test(row.id)||!Number.isFinite(Date.parse(updated))||Date.parse(updated)>Date.now()||!zone||!currency)throw Error('Invalid station');
 new Intl.DateTimeFormat('en',{timeZone:zone});
 const prices={};
 for(const [type,key] of [['member','tesla'],['public','other_ev'],['subscription','other_ev_membership']]){
  const p=row.prices?.[key];
  if(!p)continue;
  const data=p.hourly_24;
  if(!Array.isArray(data)||data.length!==24||!data.every(x=>Number.isFinite(x)&&x>=0)||Math.max(...data)===0)continue;
  const schedule=[];
  for(const [i,rate] of data.entries()){
   const prev=schedule.at(-1);
   if(prev?.rate===rate)prev.to=hour(i+1);
   else schedule.push({from:hour(i),to:hour(i+1),rate});
  }
  try{validateSchedule(schedule,currency);}catch{continue;}
  const reference=row.pricing_model==='Dynamic'?'Dynamic estimate':
   p.same_every_day!==true?'Varies by day':
   !['Flat','Time-of-use'].includes(row.pricing_model)?'Variable rate':null;
  const book={updated:new Date(updated).toISOString(),zone,currency,schedule,via:'price-api',source:'Kilowatt Index',
   sourceUrl:'https://kilowattindex.com/site/'+row.id+'/'};
  if(reference){
   book.reference=reference;
   book.range=[p.min,p.max].every(Number.isFinite)?[p.min,p.max]:[Math.min(...data),Math.max(...data)];
   delete book.schedule;
  }
  prices[type]=book;
 }
 if(!prices.member)throw Error('No usable Tesla rate');
 return {prices,updated:prices.member.updated};
}
export function prepare(rows,catalog){
 const existing=new Map(catalog.map(s=>[s.id,s]));
 const entries=[],extra=[],skipped=[];
 const regions=new Intl.DisplayNames(['en'],{type:'region'});
 for(const row of rows){
  try{
   const id=String(row.id),lat=row.latitude,lng=row.longitude;
   const previous=existing.get(id);
   if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat)>90||Math.abs(lng)>180)throw Error('Coordinates');
   const conflict=!!previous&&distance(previous,{lat,lng})>0.65;
   const value=convert(row);
   if(conflict)value.conflict=true;
   if(!previous||conflict)extra.push({id,teslaId:id,name:row.name||row.city||id,lat,lng,address:row.address,
    country:regions.of(row.country_code)||row.country_code,power:row.max_kw,stalls:row.stalls,source:'price-api',conflict});
   entries.push({id,value});
  }catch(e){skipped.push([row.id,e.message]);}
 }
 return {entries,extra,skipped};
}
