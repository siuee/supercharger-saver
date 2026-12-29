import {getSyncState,getStationPrices,setSyncState} from './db.js';
import {directory} from './directory.js';
import {getCatalog,cached} from './service.js';
import {ageLabel} from '../public/logic.js';

export const normalize=value=>String(value).normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
export const key='public-directory-v1';
export const compareNames=(a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name)||a.id.localeCompare(b.id);
export function indexRow(row,metadata={}){
 const books=Object.values(row.books);
 return {id:row.id,name:row.name,country:row.country,address:row.address,
  city:metadata.city||'',state:metadata.state||'',lat:row.lat,lng:row.lng,
  sources:[...new Set(books.map(b=>b.source))],
  checked:books.filter(b=>!b.reference).map(b=>b.updated).sort().at(-1)};
}
export async function rebuild(metadata){
 const catalog=await getCatalog();
 const rows=[];
 for(let i=0;i<catalog.stations.length;i+=350){
  const batch=catalog.stations.slice(i,i+350);
  const prices=await getStationPrices(batch.map(s=>s.id));
  const locations=new Map(batch.map(s=>[s.id,s]));
  for(const s of directory(batch,prices))rows.push(indexRow(s,{city:locations.get(s.id).city||metadata.get(s.id)?.city,state:locations.get(s.id).state}));
 }
 const previous=await getSyncState(key);
 if(!rows.length||rows.length<(previous?.length||0)*.9||new Set(rows.map(s=>s.id)).size!==rows.length||
   rows.filter(s=>s.sources.length).length<metadata.size*.9)throw Error('Incomplete public directory');
 await setSyncState(key,rows.sort(compareNames));
 console.log('Indexed stations:',rows.length);
}
// Feeds name the same country differently, which would split its directory in two.
export const countryName=name=>/^(us|usa|united states( of america)?)$/.test(normalize(name))?'USA':name;
export function prepareIndex(rows){
 const named=rows.map(s=>{
  const country=countryName(s.country);
  return {...s,country,words:normalize([s.name,s.city,s.state,s.address,s.id,s.country,country].join(' '))};
 });
 return {countries:[...new Set(named.map(s=>s.country))].sort(),rows:named};
}
export function getIndex(){
 return cached(key,300000,async()=>{
  const rows=await getSyncState(key);
  if(!rows?.length)throw Error('Directory not ready');
  return prepareIndex(rows);
 });
}
export function browse(index,params,now=Date.now()){
 const q=params.get('q')?.trim()||'', country=params.get('country')||'';
 const show=params.get('show')||'priced',page=params.get('page')||'1';
 if(q.length>120||country.length>100||!['all','priced','missing','api','niek','recent','older'].includes(show)||
  !/^[1-9][0-9]{0,4}$/.test(page))return null;
 const words=normalize(q).split(' ').filter(Boolean);
 let recent=0,priced=0;
 const matched=index.rows.filter(s=>{
  const known=s.sources.length>0,fresh=!!s.checked&&ageLabel(s.checked,now)==='recent';
  if(known)priced++;
  if(fresh)recent++;
  if(country&&country!==s.country||!words.every(w=>s.words.includes(w)))return false;
  switch(show){
   case 'all':return true;
   case 'missing':return !known;
   case 'recent':return fresh;
   case 'older':return known&&!fresh;
   case 'api':return s.sources.includes('Kilowatt Index');
   case 'niek':return s.sources.includes('Niek');
   default:return known;
  }
 });
 const offset=(Number(page)-1)*50;
 if(offset&&offset>=matched.length)return null;
 return {q,country,show,page:Number(page),offset,count:matched.length,total:index.rows.length,
  recent,priced,countries:index.countries,rows:matched.slice(offset,offset+50)};
}
export async function hydrate(rows){
 return directory(rows,await getStationPrices(rows.map(s=>s.id)));
}
