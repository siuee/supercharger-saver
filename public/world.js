import {ageLabel,teslaMapUrl,rateAt,minuteAt} from './logic.js';
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');
let stations=[],offset=0,all=false,generation=0;
const size=50;
const books=s=>Object.values(s.books);
const recentBook=b=>!b.reference&&ageLabel(b.updated)==='recent';
const formats=new Map();
function panel(book,title){
 if(!book)return '';
 const {currency,zone,schedule,updated,source}=book;
 const age=recentBook(book)?'recent':ageLabel(updated)==='last-known'?'last-known':'historical';
 if(!formats.has(currency))formats.set(currency,new Intl.NumberFormat('en',{minimumFractionDigits:2,maximumFractionDigits:4}));
 const fmt=x=>formats.get(currency).format(x);
 const values=book.range||schedule.map(w=>w.rate),low=Math.min(...values),high=Math.max(...values);
 const range=fmt(low)+(low===high?'':' – '+fmt(high));
 const price=age==='recent'?fmt(rateAt(schedule,minuteAt(new Date(),zone)))+' now':range;
 const label=book.reference|| (age==='recent'?'Recent':age==='last-known'?'Last known':'Historical');
 return '<section class="'+age+'"><b>'+title+' · '+label+'</b><strong>'+esc(currency)+' '+price+' / kWh</strong>'+
 '<small>'+(source==='Kilowatt Index'?'<a target="_blank" rel="noreferrer" href="https://kilowattindex.com/site/'+encodeURIComponent(book.id)+'/">Kilowatt Index</a>':esc(source))+' · Checked '+esc(updated.slice(0,10))+' UTC</small>'+(book.reference?'</section>':'<details><summary>Schedule · '+esc(zone)+'</summary>'+
 schedule.map(w=>'<div class="line"><span>'+esc(w.from)+' – '+esc(w.to)+'</span><b>'+fmt(w.rate)+'</b></div>').join('')+'</details></section>');
}
function card(s){
 for(const book of books(s))book.id=s.id;
 const rates=panel(s.books.member,'Tesla')+panel(s.books.public,'Non-member')+panel(s.books.subscription,'Other EV member');
 return '<article><div class="line"><h2>'+esc(s.name)+'</h2><a target="_blank" rel="noreferrer" href="'+esc(teslaMapUrl(s.id))+'">Tesla ↗</a><a target="_blank" rel="noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(s.lat+','+s.lng)+'">Google Maps ↗</a></div>'+
 '<small>'+esc([s.address,s.country].filter(Boolean).join(' · '))+'</small>'+
 (rates?'<div class="prices">'+rates+'</div>':'<p class="muted">No saved rate available</p>')+'</article>';
}
const normalize=value=>value.normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,' ').trim();
function render(){
 const token=++generation,q=normalize($('query').value).split(' ').filter(Boolean),country=$('country').value,show=$('show').value;
 const matches=stations.filter(s=>{
  if(country&&s.country!==country)return false;
  if(q.length){
   s.searchText??=normalize([s.name,s.country,s.address,s.id].join(' '));
   if(!q.every(word=>s.searchText.includes(word)))return false;
  }
  const a=books(s);
  if(show==='all')return true;
  if(show==='missing')return !a.length;
  if(show==='api')return a.some(b=>b.source==='Kilowatt Index');
  if(show==='niek')return a.some(b=>b.source==='Niek');
  if(show==='recent')return a.some(recentBook);
  if(show==='older')return a.some(b=>!recentBook(b));
  return a.length;
 });
 const end=all?matches.length:Math.min(offset+size,matches.length);
 $('count').textContent=matches.length?(offset+1)+'–'+end+' of '+matches.length+' stations':'No matching stations. Try All stations or clear the filters.';
 $('prev').disabled=offset===0;
 $('next').disabled=end>=matches.length;
 $('expand').hidden=matches.length<=size;
 $('expand').textContent=all?'Use pages':'Show all '+matches.length+' matches';
 $('list').replaceChildren();
 function append(i){
  if(generation!==token)return;
  $('list').insertAdjacentHTML('beforeend',matches.slice(i,Math.min(i+size,end)).map(card).join(''));
  if(i+size<end)requestAnimationFrame(()=>append(i+size));
 }
 append(offset);
}
function reset(){offset=0;all=false;render();}
$('filters').onsubmit=e=>e.preventDefault();
let timer;
$('filters').oninput=e=>{
 clearTimeout(timer);
 if(e.target.id==='query')timer=setTimeout(reset,140);
 else reset();
};
$('filters').onreset=()=>{clearTimeout(timer);timer=setTimeout(reset,0);};
$('expand').onclick=()=>{offset=0;all=!all;render();};
for(const [id,delta] of [['prev',-size],['next',size]])$(id).onclick=()=>{offset+=delta;render();$('results').scrollIntoView();};
try{
 async function page(offset){
  const response=await fetch('/api/stations?view=world&offset='+offset);
  if(!response.ok)throw Error();
  return response.json();
 }
 const first=await page(0);
 stations=first.stations;
 for(let offset=500;offset<first.total;offset+=1500){
  const pages=await Promise.all([offset,offset+500,offset+1000].filter(i=>i<first.total).map(page));
  for(const part of pages)stations.push(...part.stations);
  $('summary').textContent='Loading '+stations.length+' of '+first.total+' stations…';
 }
 stations=[...new Map(stations.map(station=>[station.id,station])).values()];
 stations.sort((a,b)=>a.country.localeCompare(b.country)||a.name.localeCompare(b.name));
 const countries=[...new Set(stations.map(s=>s.country))].sort();
 for(const country of countries)$('country').add(new Option(country,country));
 const withPrices=stations.filter(s=>books(s).length).length;
 const recent=stations.filter(s=>books(s).some(recentBook)).length;
 $('summary').textContent=stations.length+' stations · '+countries.length+' countries / regions · '+withPrices+' with saved rates · '+recent+' recent';
 const filter=new URLSearchParams(location.search).get('show');
 if([...$('show').options].some(o=>o.value===filter))$('show').value=filter;
 reset();
}catch{$('summary').textContent='Unable to load worldwide prices. Please reload to retry.';}
