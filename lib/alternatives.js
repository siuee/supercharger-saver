import {distance} from '../public/logic.js';

// A small square around Null Island is open ocean. Broken records can be
// slightly offset from 0,0. Keep valid cities along either axis.
export const usablePoint=s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng)&&
 Math.abs(s.lat)<=90&&Math.abs(s.lng)<=180&&(Math.abs(s.lat)>.1||Math.abs(s.lng)>.1);
export const grid=s=>'evtile:'+Math.floor(s.lat/2)+':'+Math.floor(s.lng/2);
const text=v=>typeof v==='string'?v.trim().slice(0,140):'';
const simple=v=>text(v).toLowerCase().replace(/[^a-z0-9]/g,'');
const aliases={J1772COMBO:'CCS1','CCS (Type 1)':'CCS1','CCS (Type 2)':'CCS2',TESLA:'NACS','NACS / Tesla Supercharger':'NACS',CHADEMO:'CHAdeMO'};
export function alternative(s){
 if(!['openchargemap','nrel_afdc'].includes(s?.source)||!/^public$/i.test(s.access)||s.status!=='available'||!(s.dc_fast_count>0))return null;
 if(!usablePoint(s))return null;
 const network=text(s.network_name)||text(s.network);
 if(!network||/tesla|supercharger/i.test([network,s.network,s.name].join(' ')))return null;
 const plugs=[...new Set((s.connector_types||[]).map(x=>Object.hasOwn(aliases,x)?aliases[x]:text(x))
  .filter(x=>x&& !/^(J1772|Type 1 |Type 2 |NEMA|Schuko)/i.test(x)))].slice(0,6);
 const p=s.pricing||{};
 const updated=Date.parse(p.updated_at);
 const validDate=Number.isFinite(updated)&&updated<=Date.now();
 const values=Array.isArray(p.price_per_kwh_all)&&p.price_per_kwh_all.length?p.price_per_kwh_all:[p.price_per_kwh];
 const rates=validDate&&/^[A-Z]{3}$/.test(p.currency)&&!p.is_free&&values.every(v=>Number.isFinite(v)&&v>0&&v<=1000000)
  &&!p.price_per_min&&!p.price_per_hour&&!p.session_fee&&!p.monthly_fee&&
  !/until|free|session|per min|idle|parking|plus|monthly/i.test(p.note||'')?
  {min:Math.min(...values),max:Math.max(...values),currency:p.currency,checked:new Date(updated).toISOString().slice(0,10)}:null;
 return {id:s.id,name:text(s.name)||network,network,lat:s.lat,lng:s.lng,
  address:[text(s.street),text(s.city),text(s.state)].filter(Boolean).join(', '),plugs,
  power:Number.isFinite(s.max_power_kw)&&s.max_power_kw>0?s.max_power_kw:null,rates,source:s.source};
}
export function groupSites(rows){
 const tiles=new Map();
 for(const r of rows){
  const k=grid(r);
  if(!tiles.has(k))tiles.set(k,[]);
  tiles.get(k).push(r);
 }
 return tiles;
}
export function tilesFor(keys,center,radius){
 const arc=radius/3958.7613,dy=arc*180/Math.PI;
 const dx=Math.abs(center.lat)+dy>=90?180:Math.asin(Math.min(1,Math.sin(arc)/Math.cos(center.lat*Math.PI/180)))*180/Math.PI;
 return keys.filter(k=>{
  const [,lat,lng]=k.split(':').map(Number);
  const delta=Math.abs(lng*2+1-center.lng);
  return Math.abs(lat*2+1-center.lat)<=dy+1&&Math.min(delta,360-delta)<=dx+1;
 });
}
export function closest(rows,center,radius){
 const sorted=rows.filter(usablePoint).map(s=>({...s,miles:distance(center,s)})).filter(s=>s.miles<=radius)
  .sort((a,b)=>a.miles-b.miles||a.id.localeCompare(b.id));
 const out=[];
 for(const s of sorted){
  const dupe=out.findIndex(a=>{
   if(a.source===s.source)return false;
   const d=distance(a,s);
   const n=simple(a.network),m=simple(s.network);
   return d<.012||(d<.12&&n&&m&&(n.startsWith(m)||m.startsWith(n))&&a.address.split(' ')[0]===s.address.split(' ')[0]);
  });
  if(dupe<0)out.push(s);
  else if(s.rates&&!out[dupe].rates)out[dupe]=s;
 }
 return out.sort((a,b)=>a.miles-b.miles);
}
