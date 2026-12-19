import {saveControl} from './favorite-data.js';
import {getFavorite} from './favorites.js';
import {mileageExample} from './cost.js';
import {centerMarker,enableCards} from '/focus-map.js';
import {distance,evaluate,compareStops,teslaMapUrl,ageLabel} from '/logic.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let area='Irving, TX';
let center={lat:32.814,lng:-96.9489},stations=[],sort='now',limit=100,request=0,checking=0,checked=0,priceTotal=0;
const money=(n,c='USD')=>n==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:4}).format(n);
const currentType=()=>$('#rateType').value;
const zoneTime=(d,z)=>new Intl.DateTimeFormat('en-US',{timeZone:z,hour:'numeric',minute:'2-digit',timeZoneName:'short',month:'short',day:'numeric'}).format(d);
function price(s,now){
 const book=s.prices?.[currentType()];
 return book&&!book.reference&&ageLabel(book.updated,now.getTime())==='recent'?book:null;
}
function freshnessLabel(s,p){
 return (p.via==='price-api'?'Kilowatt Index · ':p.via==='niek'?'Niek · ':'')+'Checked '+new Date(p.updated).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}
function cardRate(s){
 const later=sort==='later'||sort==='earliest';
 const b=s.p||s.history?.[currentType()]||s.prices?.[currentType()];
 if(!b)return '<strong>—</strong><span>Price unavailable</span>';
 if(s.saved)return '<strong>~'+money(later?s.saved.low:s.saved.current,b.currency)+'</strong><span>Saved '+(later?'low':'for this hour')+' / kWh</span>';
 if(s.e)return '<strong>'+money(later?s.e.low:s.e.current,b.currency)+'</strong><span>'+esc(b.currency)+' / kWh</span>';
 const low=Math.min(...(b.range||b.schedule.map(w=>w.rate)));
 const label=b.reference?'Reference low':ageLabel(b.updated)==='last-known'?'Last known low':'Historical low';
 return '<strong>'+money(low,b.currency)+'</strong><span>'+label+' / kWh</span>';
}
function lastKnown(s){
 const book=s.history?.[currentType()]||s.prices?.[currentType()];
 if(!book||(!book.reference&&ageLabel(book.updated)==='recent'))return '';
 const rates=book.range||book.schedule.map(w=>w.rate);
 const lo=Math.min(...rates),hi=Math.max(...rates);
 return '<b>'+esc(book.reference||(ageLabel(book.updated)==='last-known'?'Last known':'Historical'))+' · '+money(lo,book.currency)+(lo===hi?'':' – '+money(hi,book.currency))+'/kWh</b><br>'+
  '<span class="meta">'+esc(freshnessLabel(s,book))+' · For reference</span><br>';
}
function historyFor(s){
 const book=s.history?.[currentType()]||s.prices?.[currentType()];
 if(!book||(!book.reference&&ageLabel(book.updated)==='recent'))return '';
 if(book.reference)return lastKnown(s);
 const rows=book.schedule.map(w=>'<li>'+esc(w.from)+' – '+esc(w.to)+' · '+money(w.rate,book.currency)+'/kWh</li>').join('');
 return '<p>'+(ageLabel(book.updated)==='last-known'?'Last known · for reference':'Historical only')+' · '+esc(freshnessLabel(s,book))+' · '+esc(book.zone)+'</p><ul>'+rows+'</ul>';
}
function comparison(priced){
 if(!priced.length)return '<div class="hint">No recent schedules here. Saved prices are for reference only. Confirm the rate in Tesla before charging.</div>';
 if(new Set(priced.map(s=>s.p.currency)).size>1)return '<div class="hint">Compare prices within each currency.</div>';
 const winner=key=>priced.reduce((a,b)=>a.e[key]<b.e[key]||a.e[key]===b.e[key]&&a.d<=b.d?a:b);
 const now=winner('current'),later=winner('low');
 const when=later.e.current===later.e.low?'now':zoneTime(later.e.start,later.p.zone);
 const tile=(title,s,amount,when)=>'<div class="deal"><b>'+title+'</b><strong>'+money(amount,s.p.currency)+'<small> / kWh</small></strong><span>'+esc(s.name)+' · '+esc(when)+'</span></div>';
 return tile('Cheapest now',now,now.e.current,now.d.toFixed(1)+' mi')+
  tile('Lowest in 24h',later,later.e.low,when)+
  '<div class="hint">Comparing '+priced.length+' recent schedules in station local time. Saved rates never set these highlights.</div>';
}
const evaluationCache=new Map();
function cachedEvaluation(book,now){
 if(!book?.schedule?.length||book.reference)return null;
 const key=JSON.stringify(book)+'|'+Math.floor(now.getTime()/60000);
 if(!evaluationCache.has(key)){
  if(evaluationCache.size>500)evaluationCache.clear();
  evaluationCache.set(key,evaluate(book,now));
 }
 return evaluationCache.get(key);
}
const isLow=()=>sort==='later'||sort==='earliest';
function ranked(){
 const now=new Date(), power=Number($('#power').value), include=$('#includeSaved').checked;
 return stations.filter(s=>!power||s.power>=power).map(s=>{
  const p=price(s,now),book=p||s.history?.[currentType()]||s.prices?.[currentType()];
  const schedule=cachedEvaluation(book,now);
  return {...s,p,book,e:p?schedule:null,saved:p?null:schedule,d:distance(center,s)};
 }).sort((a,b)=>compareStops(a,b,sort,include));
}
function savedChoice(rows){
 const saved=rows.filter(s=>s.saved);
 $('.savedChoice').hidden=!saved.length||sort==='distance';
 if(!saved.length)return;
 const first=saved[0],amount=isLow()?first.saved.low:first.saved.current;
 const joined=$('#includeSaved').checked;
 const prompt=joined?'Comparing saved and recent schedules':'Compare saved schedules with recent rates';
 $('#savedHint').innerHTML='<b>'+prompt+'</b>'+esc(first.name)+' · '+money(amount,first.book.currency)+'/kWh · '+esc(freshnessLabel(first,first.book))+'. Verify in Tesla.';
}
$('#includeSaved').onchange=()=>{limit=15;render();};
function render(){document.body.classList.remove('pending');const a=ranked();savedChoice(a);const priced=a.filter(x=>x.e),best=sort==='distance'||new Set(priced.map(s=>s.p.currency)).size>1?null:priced[0];$('#count').textContent=a.length+' stops · '+priced.length+' recent · '+a.filter(s=>!s.e&&lastKnown(s)).length+' saved';$('#heading').textContent='Near '+area;$('#notice').innerHTML=a.length?comparison(priced):'';
$('#cards').innerHTML=a.length?a.slice(0,limit).map((s,i)=>{return `<article class="card ${selectedId===String(s.id)?'selected':''} ${best?.id===s.id?'best':''}">${best?.id===s.id?'<span class="badge">'+(sort==='earliest'?'Earliest recent low':sort==='later'?'Lowest recent 24h rate':'Lowest recent rate')+'</span>':''}<div class="cardtop"><div class="charger" aria-hidden="true">ϟ</div><div class="cardtitle"><h3><button type="button" class="locate-card" data-marker="${esc(s.id)}" aria-label="Show ${esc(s.name)} on map">${esc(s.name)}</button></h3><div class="meta">${esc(s.address||s.country)}<br>${s.d.toFixed(1)} mi away · ${s.power?'Up to '+s.power+' kW':'Power unknown'} · ${s.stalls?s.stalls+' stalls':'Stalls unknown'}</div></div><div class="rate ${s.saved?'saved':''}">${cardRate(s)}</div></div><div class="cardbottom"><div class="window">${s.e?`◷ <b>${(sort==='later'||sort==='earliest')?'Best start: ':'Lowest: '+money(s.e.low,s.p.currency)+' · '}</b>${s.e.low===s.e.current?(sort==='earliest'?'Go now · at its lowest rate':'Available now'):esc(zoneTime(s.e.start,s.p.zone))}<br><span class="meta ${s.p.manual?'tag':''}">${esc(s.p.source)} · ${esc(freshnessLabel(s,s.p)||'Update time unknown')}</span>`:`${s.saved&&isLow()?'<b>Saved low · '+(s.saved.current===s.saved.low?'this hour':esc(zoneTime(s.saved.start,s.book.zone)))+'</b><br>':''}${lastKnown(s)}<a href="${esc(teslaMapUrl(s.teslaId||s.id))}" target="_blank" rel="noopener noreferrer">Verify on Tesla ↗</a>`}</div><div class="station-actions">${saveControl(s)}<button class="detail-btn" data-id="${esc(s.id)}">Details →</button></div></div></article>`;}).join(''):'<div class="empty"><h3>No stations in this search</h3>Try a larger radius or a lower speed filter. This catalog may not include every station.</div>';
$('#sortHelp').hidden=sort!=='earliest';$('#more').hidden=a.length<=limit;document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>details(b.dataset.id));const e=Number($('#energy').value)||40;if(sort==='earliest'&&best){$('#insightTitle').textContent=best.e.low===best.e.current?'Go now at its lowest rate.':'Your earliest low-price stop.';$('#insightText').textContent=best.name+' · '+money(best.e.low,best.p.currency)+'/kWh · '+(best.e.low===best.e.current?'available now':zoneTime(best.e.start,best.p.zone))+'. Ranked by earliest minimum-rate start, then price and distance. Check the window before driving; travel time is not included.';}else if(best&&best.e.current>best.e.low){$('#insightTitle').textContent='A later start could save '+money((best.e.current-best.e.low)*e,best.p.currency)+'.';$('#insightText').textContent='Based on the published schedule: '+best.name+' drops to '+money(best.e.low,best.p.currency)+'/kWh. Energy-only estimate for '+e+' kWh; fees and driving costs excluded.';}else{$('#insightTitle').innerHTML='Plan your charge';$('#insightText').textContent='Choose a station to see its daily schedule and the estimated cost for your charge.';}drawMap(a);}
async function getJSON(url){const r=await fetch(url,{signal:AbortSignal.timeout(18000)});const d=await r.json();if(!r.ok)throw Error(d.error||'Service is unavailable. Please retry.');return d;}
let otherVersion=0,otherRows=[];
function replaceNetworks(rows){
 if(selectedId.startsWith('network:'))selectedId='';
 otherRows=rows.map((s,i)=>({...s,id:'network:'+s.id,number:i+1}));
 drawMap(ranked());
}
function otherRate(s){
 const r=s.rates;
 if(!r)return 'Confirm price in the network app';
 const amount=n=>new Intl.NumberFormat('en-US',{maximumFractionDigits:4,minimumFractionDigits:2}).format(n);
 const label=Date.now()-Date.parse(r.checked)>30*86400000?'Historical ':'Reported ';
 return label+esc(r.currency)+' '+amount(r.min)+(r.max>r.min?'–'+amount(r.max):'')+'/kWh · '+esc(r.checked);
}
async function loadAlternatives(page=1){
 const version=++otherVersion;
 if(otherRows.length)replaceNetworks([]);
 if(!$('#other').open)return;
 const panel=$('#alternatives');
 panel.textContent='Finding other networks…';
 try{
  const params=new URLSearchParams({lat:center.lat,lng:center.lng,radius:$('#radius').value,power:$('#power').value,page});
  const result=await getJSON('/api/alternatives?'+params);
  if(version!==otherVersion)return;
  const rows=result.stations;
  if(!rows.length){panel.textContent='No matching public fast chargers. Try a larger radius or Any speed.';return;}
  replaceNetworks(rows);
  panel.innerHTML='<p class="small">'+((page-1)*5+1)+'–'+((page-1)*5+rows.length)+' of '+result.total+' · straight-line distance</p>'+
   otherRows.map(s=>'<article><h3><button type="button" class="locate-card" data-marker="'+esc(s.id)+'" aria-label="Show '+esc(s.network)+' at '+esc(s.address||s.name)+' on map">EV'+s.number+' · '+esc(s.network)+' · '+s.miles.toFixed(1)+' mi</button></h3><div class="small">'+esc(s.address||s.name)+'</div>'+
    '<p>'+esc(s.plugs.join(' / ')||'Check connector')+(s.power?' · '+Number(s.power)+' kW':'')+'</p>'+
    '<div class="small">'+otherRate(s)+'</div><div class="station-actions">'+saveControl(s)+'<a href="https://www.google.com/maps/dir/?api=1&amp;destination='+Number(s.lat)+','+Number(s.lng)+'" target="_blank" rel="noreferrer">Google Maps directions ↗</a></div></article>').join('');
  if(result.total>5){
   const nav=document.createElement('div');
   nav.className='other-pages';
   for(const delta of [-1,1]){
    const button=document.createElement('button');
    button.type='button';
    button.disabled=delta<0?page===1:page*5>=result.total;
    button.textContent=delta<0?'← Previous':'Next →';
    button.onclick=()=>{loadAlternatives(page+delta);$('#other').scrollIntoView({block:'start'});};
    nav.append(button);
   }
   panel.append(nav);
  }
 }catch{
  if(version===otherVersion)panel.textContent='Other networks unavailable. Close and reopen to retry.';
 }
}
$('#other').ontoggle=()=>loadAlternatives();
async function load(){loadAlternatives();const n=++request;$('#status').textContent='Finding Superchargers near your selected location…';$('#cards').classList.add('loading');try{const d=await getJSON('/api/stations?lat='+center.lat+'&lng='+center.lng+'&radius='+$('#radius').value);if(n!==request)return;stations=(d.stations||[]).map(s=>({...s,priceReason:s.reason}));limit=15;checking=0;checked=stations.length;priceTotal=stations.length;if($('#status').textContent.startsWith('Finding Superchargers'))$('#status').textContent='';render();}catch(e){if(n!==request)return;stations=[];render();$('#status').textContent=e.message;}finally{if(n===request)$('#cards').classList.remove('loading');}}
const input=$('#location'), suggestions=$('#suggestions'), statusLine=$('#status');
let debounce, searchVersion=0, activeSearch;
function cancelSearch(){
  clearTimeout(debounce);
  searchVersion++;
  activeSearch?.abort();
  suggestions.replaceChildren();
  $('#locate').disabled=false;
  statusLine.textContent='';
}
function selectLocation(p){
  selectedId='';favoriteCenter=p.favorite||null;
  $('#includeSaved').checked=false;
  cancelSearch();
  center={lat:Number(p.lat),lng:Number(p.lng)};
  area=p.name;
  stations=[];
  $('#notice').replaceChildren();
  $('#cards').replaceChildren();
  $('#heading').textContent='Near '+area;
  $('#count').textContent='Loading…';
  pins?.clearLayers();
  input.value=area;
  input.blur();
  load();
}
async function findPlaces(submit){
  cancelSearch();
  const q=input.value.trim(), version=searchVersion;
  if(q===area){load();return;}
  if(q.length<2){if(submit)statusLine.textContent='Enter a city, postal code or address.';return;}
  activeSearch=new AbortController();
  const controller=activeSearch;
  const timer=setTimeout(()=>controller.abort(),10000);
  if(submit)statusLine.textContent='Looking up your location…';
  try{
    const r=await fetch('/api/search?q='+encodeURIComponent(q),{signal:controller.signal});
    const result=await r.json();
    if(version!==searchVersion)return;
    if(!r.ok)throw Error(result.error);
    const seen=new Set();
    const places=result.filter(p=>{
      const key=p.name?.trim().toLowerCase();
      if(!key||seen.has(key)||!Number.isFinite(p.lat)||!Number.isFinite(p.lng)||Math.abs(p.lat)>90||Math.abs(p.lng)>180)return false;
      seen.add(key);
      return true;
    });
    if(!places.length){statusLine.textContent='No matches. Try a city and state or a ZIP code.';return;}
    if(submit&&(places.length===1||(/^\d{5}$/.test(q)&&places[0].name.startsWith(q+',')))){selectLocation(places[0]);return;}
    statusLine.textContent='';
    for(const p of places){
      const b=document.createElement('button');
      b.type='button';
      b.textContent=p.name;
      b.onclick=()=>selectLocation(p);
      suggestions.append(b);
    }
    if(submit)suggestions.firstChild.focus();
  }catch{
    if(version===searchVersion)statusLine.textContent='Search unavailable. Try again or use your location.';
  }finally{clearTimeout(timer);}
}
input.onfocus=()=>{if(input.value===area)input.select();};
input.oninput=e=>{
  cancelSearch();
  if(!e.isComposing&&input.value.trim().length>=3)debounce=setTimeout(()=>findPlaces(false),480);
};
$('#search').onsubmit=e=>{e.preventDefault();findPlaces(true);};
$('#search').onkeydown=e=>{
  if(e.key==='Escape'){cancelSearch();input.focus();return;}
  const items=[input,...suggestions.children],i=items.indexOf(e.target);
  if(i<0||items.length<2||!['ArrowDown','ArrowUp'].includes(e.key))return;
  e.preventDefault();
  items[(i+(e.key==='ArrowDown'?1:-1)+items.length)%items.length].focus();
};
document.addEventListener('pointerdown',e=>{
  if(!e.target.closest('#search')&&(suggestions.childElementCount||document.activeElement===input))cancelSearch();
});
$('#locate').onclick=()=>{
  cancelSearch();
  const version=searchVersion;
  if(!navigator.geolocation){statusLine.textContent='Location unavailable. Enter your city or ZIP.';return;}
  $('#locate').disabled=true;
  statusLine.textContent='Waiting for location permission…';
  navigator.geolocation.getCurrentPosition(p=>{
    if(version===searchVersion)selectLocation({lat:p.coords.latitude,lng:p.coords.longitude,name:'My location'});
  },()=>{
    if(version!==searchVersion)return;
    $('#locate').disabled=false;
    statusLine.textContent='Could not access location. Enter your city or ZIP instead.';
  },{timeout:12000,maximumAge:120000});
};
$('#radius').onchange=load;$('#power').onchange=()=>{render();loadAlternatives();};$('#rateType').onchange=render;const charge=$('#energy');
function mileage(){
 const n=charge.valueAsNumber;
 $('#mileage').textContent=charge.validity.valid?mileageExample(n):'Enter 1 to 200 whole kWh.';
}
mileage();
charge.oninput=()=>{mileage();if(charge.validity.valid)render()};
charge.onchange=()=>{if(!charge.validity.valid){charge.value=40;mileage();render()}};
for(const [id,delta] of [['#less',-5],['#plus',5]])$(id).onclick=()=>{charge.value=Math.min(200,Math.max(1,(charge.valueAsNumber||40)+delta));charge.oninput()};
document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{sort=b.dataset.sort;limit=15;document.querySelectorAll('[data-sort]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});render();});$('#more').onclick=()=>{limit+=100;render();};
const markers=new Map();
let favoriteCenter=null;
let selectedId='',initialId=new URLSearchParams(location.search).get('station');
enableCards($('#cards'),focusStop);
enableCards($('#alternatives'),focusStop);
function focusStop(id){
 selectedId=id;
 if(!$('#overview').clientWidth)$('#mapToggle').click();
 if(!overview){$('#status').textContent='Map unavailable. Open Details for directions.';return}
 document.querySelectorAll('#cards .locate-card,#alternatives .locate-card').forEach(el=>el.closest('article').classList.toggle('selected',el.dataset.marker===id));
 centerMarker(overview,markers,id);
}
let overview, pins, boundsKey='';
function pinRate(s){
  const schedule=s.e||s.saved;
  if(!schedule)return ['none','—'];
  return [s.e?'':'old',(s.e?'':'~')+money(isLow()?schedule.low:schedule.current,s.book.currency)];
}
function drawOverview(rows){
  const panel=$('#overview');
  if(!panel.clientWidth)return;
  if(!window.L){panel.textContent='Overview unavailable. Use the station list below.';return;}
  if(!overview){
    overview=L.map(panel,{scrollWheelZoom:true,zoomAnimation:false,fadeAnimation:false,markerZoomAnimation:false});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
    }).addTo(overview);
    pins=L.layerGroup().addTo(overview);
    overview.on('zoomend',positionPins);
  }
  overview.invalidateSize();
  markers.clear();pins.clearLayers();
  const key=[center.lat,center.lng,$('#radius').value,...[...rows,...otherRows].map(s=>s.id).sort()].join(',');
  if(key!==boundsKey){
    overview.fitBounds([center,...rows,...otherRows],{padding:[40,34],maxZoom:14,animate:false});
    boundsKey=key;
  }
  L.circleMarker(center,{radius:6,color:'white',fillColor:'#2563eb',fillOpacity:1}).bindTooltip('Search center').addTo(pins);
  for(const s of rows){
    const [kind,label]=pinRate(s);
    const title=s.name+' · '+(kind==='old'?'Saved rate ':kind==='none'?'Unavailable ':isLow()?'24h low ':'Current rate ')+label;
    const book=s.book;
    const checked=book?.updated?'<br>'+esc(freshnessLabel(s,book)):'';
    const marker=L.marker(s,{title,alt:title,zIndexOffset:selectedId===String(s.id)?10000:0,riseOnHover:true,icon:L.divIcon({className:'pin '+kind+(selectedId===String(s.id)?' picked':''),html:esc(label),iconSize:[Math.max(44,label.length*7+8),23]})})
      .bindTooltip(esc(s.name)+'<br>'+esc(title.slice(s.name.length+3))+(kind==='none'?'':' / kWh')+checked).on('click',()=>details(s.id)).addTo(pins);markers.set(String(s.id),marker);
  }
  for(const s of otherRows){
    const label='EV'+s.number;
    const title=label+' · '+s.network+' · '+(s.address||s.name);
    const marker=L.marker(s,{zIndexOffset:selectedId===s.id?10000:0,
      icon:L.divIcon({className:'pin network'+(selectedId===s.id?' picked':''),html:label,iconSize:[46,23]})})
      .on('click',()=>focusStop(s.id)).addTo(pins);
    marker.getElement().setAttribute('aria-label',title);
    markers.set(s.id,marker);
  }
  if(favoriteCenter&&!markers.has(favoriteCenter.id)){
    const s=favoriteCenter;
    const title='Saved · '+s.name;
    const network=s.id.startsWith('network:');
    const marker=L.marker(s,{icon:L.divIcon({className:'pin network'+(selectedId===s.id?' picked':''),html:network?'EV'+(otherRows.length+1):'★ Saved',iconSize:[network?46:64,23]})})
      .on('click',()=>focusStop(s.id)).addTo(pins);
    if(!network)marker.bindTooltip(esc(title)+'<br>'+esc(s.address),{className:'network-tip'});
    marker.getElement().setAttribute('aria-label',title);
    markers.set(s.id,marker);
  }
  positionPins();
}
// Prefer the closest free position to the station, with a line back to its coordinates.
const offsets=[];
for(let x=-108;x<=108;x+=18)for(let y=-125;y<=125;y+=25)offsets.push([x,y]);
offsets.sort(([x,y],[a,b])=>x*x+y*y-a*a-b*b);
function positionPins(){
  const used=[];
  for(const m of pins.getLayers()){
    if(!(m instanceof L.Marker))continue;
    const el=m.getElement(), p=overview.latLngToContainerPoint(m.getLatLng()), w=el.offsetWidth;
    let x=0,y=0;
    const size=overview.getSize();
    for(const [dx,dy] of offsets){
      if(p.y+dy<13||p.y+dy>size.y-13||p.x+dx<w/2||p.x+dx>size.x-w/2)continue;
      if(used.every(q=>Math.abs(q.x-p.x-dx)>=(w+q.w)/2+2||Math.abs(q.y-p.y-dy)>=25)){x=dx;y=dy;break;}
    }
    used.push({x:p.x+x,y:p.y+y,w});
    el.style.marginTop=(y-11)+'px';
    el.style.marginLeft=(x-w/2)+'px';
    el.replaceChildren(el.firstChild);
    if(x||y){
      const line=document.createElement('span');
      const length=Math.hypot(x,y);
      const edge=Math.min(Math.abs(w/2*length/x),Math.abs(11*length/y));
      line.style.cssText='position:absolute;pointer-events:none;border-top:1px solid #263936;transform-origin:left;left:calc(50% - '+x+'px);top:calc(50% - '+y+'px);width:'+(length-edge)+'px;transform:rotate('+Math.atan2(y,x)+'rad)';
      el.append(line);
    }
  }
}
if(window.ResizeObserver)new ResizeObserver(([entry])=>{
  if(entry.contentRect.width&&(stations.length||otherRows.length)){
    if(!selectedId)boundsKey='';
    drawMap(ranked());if(selectedId&&overview)centerMarker(overview,markers,selectedId);
  }
}).observe($('#overview'));
$('#mapMode').onclick=()=>{selectedId='';document.querySelector('#cards .selected,#alternatives .selected')?.classList.remove('selected');boundsKey='';drawMap(ranked());};
function drawMap(a){
  const rows=a.filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng));
  $('#mapKey').textContent=rows.length+(otherRows.length?' Tesla · EV1–EV'+otherRows.length+' other networks':' stops')+' · '+(isLow()?'24h low':'Now')+' / kWh · Green: recent · Orange: saved';
  drawOverview(rows);
  if(initialId&&(favoriteCenter?.id===initialId||rows.some(s=>String(s.id)===initialId))){
    const id=initialId;initialId=null;requestAnimationFrame(()=>focusStop(id));
  }
}
$('#mapToggle').onclick=()=>{const visible=$('.mapwrap').classList.toggle('show');$('#mapToggle').setAttribute('aria-expanded',String(visible));$('#mapToggle').textContent=visible?'Hide map':'Show map';if(visible)drawMap(ranked());};
const modalEl=$('#modal');
function lockScroll(on){document.body.classList.toggle('modal-open',!!on);}
function modal(title,body){
 $('#modalTitle').textContent=title;
 $('#modalBody').innerHTML=body;
 $('#modalBody').scrollTop=0;
 lockScroll(true);
 if(typeof modalEl.showModal==='function')modalEl.showModal();
 else modalEl.setAttribute('open','');
 requestAnimationFrame(()=>{$('#modalBody').focus?.();});
}
function closeModal(){if(modalEl.open)modalEl.close();lockScroll(false);}
$('.close').onclick=closeModal;
modalEl.addEventListener('close',()=>lockScroll(false));
modalEl.addEventListener('cancel',()=>lockScroll(false));
modalEl.addEventListener('click',e=>{if(e.target===modalEl)closeModal();});

function about(){modal('Compare charging times','<p>Cheapest now compares the current scheduled price. Lowest in 24h finds the minimum at each station over the next 24 hours. Earliest ranks the first time each station reaches its own minimum.</p><p>Times use the station’s time zone. Travel time and extra fees are excluded. Confirm the price in Tesla before plugging in.</p>');}
function scoutHelp(){modal('Daily Tesla rates','<p>Our <a href="https://tesla-supercharger-price-api.vercel.app/">price API</a> supplies Kilowatt Index observations. Variable rates are ranges only. European coverage includes <a href="https://github.com/Niek/tesla-superchargers" target="_blank" rel="noopener noreferrer">Niek’s Tesla Superchargers dataset</a>. We check it daily and keep the original observation date. Member rates may fall back to the standard rate in that dataset.</p><p>Locations refresh automatically each day. Pricing depends on available verified sources. Searches share saved schedules. Only complete per-kWh schedules checked within 24 hours qualify. Rates up to seven days old show a last-known range. Older schedules are historical. Dynamic, tiered and weekday-specific prices are excluded.</p>');}
function details(id){const s=ranked().find(x=>x.id===id);if(!s)return;const p=s.p,e=s.e;modal(s.name,`<p class="modaltext">${esc(s.address)} · ${s.d.toFixed(1)} miles straight-line<br>${s.power?'Up to '+s.power+' kW · ':''}${s.stalls||'Unknown'} installed stalls. Live stall availability is not provided.</p>${e?`<span class="badge">${esc(p.source)}</span><p class="modaltext">Now: <b>${money(e.current,p.currency)}/kWh</b> · Lowest in 24h: <b>${money(e.low,p.currency)}/kWh</b><br>Best start: ${e.current===e.low?'Now':esc(zoneTime(e.start,p.zone))}<br>All times in ${esc(p.zone)}. ${p.updated?'Schedule retrieved '+esc(new Date(p.updated).toLocaleString())+'.':''}</p><div class="timeline" aria-label="Hourly reported price for the next 24 hours">${e.points.map((v,i)=>'<div class="'+(v===e.low?'low':'')+'" style="height:'+Math.max(6,v/Math.max(...e.points,.01)*100)+'%" title="'+esc(zoneTime(new Date(Date.now()+i*3600000),p.zone))+' · '+money(v,p.currency)+'"></div>').join('')}</div><div class="timeline-labels"><span>Now</span><span>+12 hours</span><span>+24 hours</span></div><table><thead><tr><th>Local time window</th><th>${esc(p.currency)} / kWh</th></tr></thead><tbody>${p.schedule.map(w=>'<tr><td>'+esc(w.from)+' – '+esc(w.to)+'</td><td>'+money(w.rate,p.currency)+'</td></tr>').join('')}</tbody></table><p class="small">Estimated ${Number($('#energy').value)||40} kWh: ${money(e.current*(Number($('#energy').value)||40),p.currency)} now / ${money(e.low*(Number($('#energy').value)||40),p.currency)} at lowest rate. Energy only.</p>`:'<div class="empty">'+esc(s.priceReason||'No comparable daily price schedule is available for this station.')+historyFor(s)+'</div>'}<div class="modal-actions">${saveControl(s)}<a class="secondary" href="/station/${encodeURIComponent(s.id)}">Station page</a><a class="primary" href="https://www.google.com/maps/dir/?api=1&destination=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noopener noreferrer">Google Maps directions ↗</a><a class="secondary" href="${esc(teslaMapUrl(s.teslaId||s.id))}" target="_blank" rel="noopener noreferrer">Verify on Tesla ↗</a>${(p||s.history?.[currentType()])?.via==='price-api'?'<a class="secondary" target="_blank" rel="noreferrer" href="https://kilowattindex.com/site/'+encodeURIComponent(s.id)+'/">Kilowatt Index ↗</a>':''}${(p||s.history?.[currentType()])?.via==='niek'?'<a class="secondary" href="https://github.com/Niek/tesla-superchargers" target="_blank" rel="noopener noreferrer">Niek dataset ↗</a>':''}</div><p class="modaltext">Rates can change before you plug in. Confirm pricing in Tesla.</p>`);}
async function syncStatus(){
 const label=$('#syncStatus');
 try{
  const {message,priceImport}=await getJSON('/api/status');
  if(!priceImport){label.textContent=message;return;}
  const format=new Intl.DateTimeFormat(undefined,{dateStyle:'medium',timeStyle:'short'});
  const newest=new Date(priceImport.newest);
  const imported=new Date(priceImport.checkedAt);
  label.textContent=Number.isFinite(+newest)&&Number.isFinite(+imported)
   ? 'Latest Kilowatt Index price check '+format.format(newest)+' · Website last imported '+format.format(imported)+' (your local time). Station cards show their own price dates.'
   : message;
 }catch{label.textContent='Daily sync status unavailable.';}
}
$('#about').onclick=$('#aboutMobile').onclick=$('#explain').onclick=about;
$('#scoutHelp').onclick=scoutHelp;
$('#dataInfo').onclick=()=>modal('Data & privacy','<p>Typed searches are sent to our location search service for suggestions. GPS is optional. Nearby searches use coordinates to find stations. OpenStreetMap serves the map tiles.</p><p>Prices come from published schedules and saved observations. Check Tesla for live pricing.</p>');
document.addEventListener('visibilitychange',()=>{
 if(!document.hidden&&stations.length)render();
});
const bootQuery=new URLSearchParams(location.search).get('q');
const favorite=getFavorite(new URLSearchParams(location.search).get('favorite'));
if(favorite){
 initialId=favorite.id;
 selectLocation({...favorite,favorite});
}else if(bootQuery&&bootQuery.trim().length>=2){
 $('#location').value=bootQuery.trim().slice(0,200);
 $('#search').requestSubmit();
}else load();
syncStatus();
setInterval(()=>{if(!document.hidden){load();syncStatus();}},900000);
setInterval(()=>{if(!document.hidden)render()},60000);
