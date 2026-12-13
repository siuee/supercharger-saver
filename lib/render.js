import {saveControl} from '../public/favorite-data.js';
import {ageLabel,teslaMapUrl,rateAt,minuteAt} from '../public/logic.js';
import {readFileSync} from 'node:fs';
const template=readFileSync(new URL('../views/world.html',import.meta.url),'utf8');
export const origin='https://supercharger-saver.vercel.app';
export const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;');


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
export function card(s,detail=false){
 const label=detail?'Driver rates':'<a href="/station/'+encodeURIComponent(s.id)+'">'+esc(s.name)+'</a>';
 for(const book of books(s))book.id=s.id;
 const rates=panel(s.books.member,'Tesla')+panel(s.books.public,'Non-member')+panel(s.books.subscription,'Other EV member');
 return '<article><div class="line"><h2>'+label+'</h2>'+saveControl(s)+'<a class="locate-card" href="/?q='+encodeURIComponent(Number(s.lat)+','+Number(s.lng))+'&amp;station='+encodeURIComponent(s.id)+'">Show on map</a><a target="_blank" rel="noreferrer" href="'+esc(teslaMapUrl(s.id))+'">Verify on Tesla ↗</a><a target="_blank" rel="noreferrer" href="https://www.google.com/maps/search/?api=1&amp;query='+encodeURIComponent(s.lat+','+s.lng)+'">Open Google Maps ↗</a></div>'+
 '<small>'+esc([s.address,s.country].filter(Boolean).join(' · '))+'</small>'+
 (rates?'<div class="prices">'+rates+'</div>':'<p class="muted">No saved rate available</p>')+'</article>';
}

export function worldPage(data,stations){
 const {page,q,country,show,offset,count,countries,total,priced,recent}=data;
 const link=n=>{
  const params=new URLSearchParams();
  if(q)params.set('q',q);
  if(country)params.set('country',country);
  if(show!=='priced')params.set('show',show);
  if(n>1)params.set('page',n);
  return '/world.html'+(params.size?'?'+params:'');
 };
 const fields={
  q:esc(q),
  summary:total+' stations · '+countries.length+' countries / regions · '+priced+' with saved rates · '+recent+' recent',
  countries:countries.map(c=>'<option'+(country===c?' selected':'')+'>'+esc(c)+'</option>').join(''),
  count:count?(offset+1)+'–'+(offset+stations.length)+' of '+count+' stations':'No matches. Try another location or clear the filters.',
  cards:stations.map(s=>card(s)).join(''),
  prev:page>1?'<a rel="prev" id="prev" href="'+esc(link(page-1))+'">← Previous</a>':'<span></span>',
  next:offset+stations.length<count?'<a rel="next" id="next" href="'+esc(link(page+1))+'">Next →</a>':'<span></span>'
 };
 let html=template.replace('value="'+show+'"','value="'+show+'" selected');
 if(q||country||show!=='priced')html=html.replace('</head>','<meta name="robots" content="noindex,follow"></head>');
 else if(page>1)html=html.replaceAll(origin+'/world.html',origin+link(page)).replace('</title>',' · Page '+page+'</title>').replace('name="description" content="','name="description" content="Page '+page+'. ');
 return html.replace(/\{\{(\w+)\}\}/g,(_,key)=>fields[key]);
}
