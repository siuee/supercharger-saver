import {minuteAt,rateAt,distance,evaluate,compareEarliest,teslaMapUrl,ageLabel} from '/logic.js';
const $=s=>document.querySelector(s),esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let center={lat:32.814,lng:-96.9489},stations=[],sort='now',limit=100,request=0,checking=0,checked=0,priceTotal=0;
const money=(n,c='USD')=>n==null?'—':new Intl.NumberFormat('en-US',{style:'currency',currency:c,minimumFractionDigits:2,maximumFractionDigits:4}).format(n);
const currentType=()=>$('#rateType').value;
const zoneTime=(d,z)=>new Intl.DateTimeFormat('en-US',{timeZone:z,hour:'numeric',minute:'2-digit',timeZoneName:'short',month:'short',day:'numeric'}).format(d);
function price(s){
 const book=s.prices?.[currentType()];
 return book&&ageLabel(book.updated)==='recent'?book:null;
}
function freshnessLabel(s,p){
 return (p.via==='price-api'?'Kilowatt Index · ':p.via==='niek'?'Niek · ':'')+'Checked '+new Date(p.updated).toLocaleString([], {month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}
function cardRate(s){
 const later=sort==='later'||sort==='earliest';
 const b=s.p||s.history?.[currentType()]||s.prices?.[currentType()];
 if(!b)return '<strong>—</strong><span>Price unavailable</span>';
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
  '<span class="meta">'+esc(freshnessLabel(s,book))+' · Excluded from rankings</span><br>';
}
function historyFor(s){
 const book=s.history?.[currentType()]||s.prices?.[currentType()];
 if(!book||(!book.reference&&ageLabel(book.updated)==='recent'))return '';
 if(book.reference)return lastKnown(s);
 const rows=book.schedule.map(w=>'<li>'+esc(w.from)+' – '+esc(w.to)+' · '+money(w.rate,book.currency)+'/kWh</li>').join('');
 return '<p>'+(ageLabel(book.updated)==='last-known'?'Last known · excluded from rankings':'Historical only')+' · '+esc(freshnessLabel(s,book))+' · '+esc(book.zone)+'</p><ul>'+rows+'</ul>';
}
function comparison(priced){
 if(!priced.length)return 'No rates checked within 24 hours for this selection. Saved prices are shown for reference and excluded from rankings.';
 if(new Set(priced.map(s=>s.p.currency)).size>1)return 'Different currencies. Compare rates within each currency.';
 const winner=key=>priced.reduce((a,b)=>a.e[key]<b.e[key]||a.e[key]===b.e[key]&&a.d<=b.d?a:b);
 const now=winner('current'),later=winner('low');
 const when=later.e.current===later.e.low?'now':zoneTime(later.e.start,later.p.zone);
 return '<strong>Cheapest now</strong> · '+esc(now.name)+' · '+money(now.e.current,now.p.currency)+'/kWh<br>'+
  '<strong>Lowest in 24 hours</strong> · '+esc(later.name)+' · '+money(later.e.low,later.p.currency)+'/kWh · '+esc(when)+
  '<br>Among '+priced.length+' stops with recent Tesla rates. Times are local to each station.';
}
const evaluationCache=new Map();
function cachedEvaluation(p){if(!p)return null;const key=JSON.stringify(p)+Math.floor(Date.now()/60000);if(!evaluationCache.has(key)){if(evaluationCache.size>500)evaluationCache.clear();evaluationCache.set(key,evaluate(p));}return evaluationCache.get(key);}
function ranked(){let a=stations.filter(s=>!Number($('#power').value)||s.power>=Number($('#power').value)).map(s=>{const p=price(s);return{...s,p,e:cachedEvaluation(p),d:distance(center,s)}});return a.sort((a,b)=>{if(sort==='distance')return a.d-b.d;if(sort==='earliest')return compareEarliest(a,b);const x=sort==='now'?'current':'low';if(a.e&&b.e&&a.p.currency!==b.p.currency)return a.p.currency.localeCompare(b.p.currency);const av=a.e?.[x],bv=b.e?.[x];return(av??Infinity)-(bv??Infinity)||a.d-b.d;});}
function render(){const a=ranked(),priced=a.filter(x=>x.e),best=sort==='distance'||new Set(priced.map(s=>s.p.currency)).size>1?null:priced[0];$('#count').textContent=a.length+' stops · '+priced.length+' recent · '+a.filter(s=>!s.e&&lastKnown(s)).length+' older';$('#heading').textContent='Nearby Superchargers';$('#notice').innerHTML=comparison(priced);
$('#cards').innerHTML=a.length?a.slice(0,limit).map((s,i)=>{return `<article class="card ${best?.id===s.id?'best':''}">${best?.id===s.id?'<span class="badge">'+(sort==='earliest'?'Earliest lowest-rate start':sort==='later'?'Lowest published window':'Lowest reported rate')+'</span>':''}<div class="cardtop"><div class="charger" aria-hidden="true">ϟ</div><div class="cardtitle"><h3>${esc(s.name)}</h3><div class="meta">${esc(s.address||s.country)}<br>${s.d.toFixed(1)} mi away · ${s.power?'Up to '+s.power+' kW':'Power unknown'} · ${s.stalls?s.stalls+' stalls':'Stalls unknown'}</div></div><div class="rate">${cardRate(s)}</div></div><div class="cardbottom"><div class="window">${s.e?`◷ <b>${(sort==='later'||sort==='earliest')?'Best start: ':'Lowest: '+money(s.e.low,s.p.currency)+' · '}</b>${s.e.low===s.e.current?(sort==='earliest'?'Go now · at its lowest rate':'Available now'):esc(zoneTime(s.e.start,s.p.zone))}<br><span class="meta ${s.p.manual?'tag':''}">${esc(s.p.source)} · ${esc(freshnessLabel(s,s.p)||'Update time unknown')}</span>`:`${lastKnown(s)}<a href="${esc(teslaMapUrl(s.teslaId||s.id))}" target="_blank" rel="noopener noreferrer">Check pricing on Tesla ↗</a>`}</div><button class="detail-btn" data-id="${esc(s.id)}">${s.e?'View window':'Details & rates'} →</button></div></article>`;}).join(''):'<div class="empty"><h3>No stations in this search</h3>Try a larger radius or a lower speed filter. This catalog may not include every station.</div>';
$('#sortHelp').hidden=sort!=='earliest';$('#more').hidden=a.length<=limit;document.querySelectorAll('[data-id]').forEach(b=>b.onclick=()=>details(b.dataset.id));const e=Number($('#energy').value)||40;if(sort==='earliest'&&best){$('#insightTitle').textContent=best.e.low===best.e.current?'Go now at its lowest rate.':'Your earliest low-price stop.';$('#insightText').textContent=best.name+' · '+money(best.e.low,best.p.currency)+'/kWh · '+(best.e.low===best.e.current?'available now':zoneTime(best.e.start,best.p.zone))+'. Ranked by earliest minimum-rate start, then price and distance. Check the window before driving; travel time is not included.';}else if(best&&best.e.current>best.e.low){$('#insightTitle').textContent='A later start could save '+money((best.e.current-best.e.low)*e,best.p.currency)+'.';$('#insightText').textContent='Based on the published schedule: '+best.name+' drops to '+money(best.e.low,best.p.currency)+'/kWh. Energy-only estimate for '+e+' kWh; fees and driving costs excluded.';}else{$('#insightTitle').innerHTML='The right stop.<br>The right time.';$('#insightText').textContent='Compare reported rates across nearby stops. The 24-hour view checks each station’s local time, including overnight windows. Dynamic prices can change before arrival.';}drawMap(a);}
async function getJSON(url){const r=await fetch(url);const d=await r.json();if(!r.ok)throw Error(d.error||'Service is unavailable. Please retry.');return d;}
async function load(){const n=++request;$('#status').textContent='Finding Superchargers near your selected location…';$('#cards').classList.add('loading');try{const d=await getJSON('/api/stations?lat='+center.lat+'&lng='+center.lng+'&radius='+$('#radius').value);if(n!==request)return;stations=(d.stations||[]).map(s=>({...s,priceReason:s.reason}));limit=15;checking=0;checked=stations.length;priceTotal=stations.length;const priced=d.priced??stations.filter(s=>s.prices&&Object.keys(s.prices).length).length;$('#status').textContent=(d.pricingMessage||('Loaded '+stations.length+' nearby stops · '+priced+' with daily-cached rates.'))+' Catalog '+new Date(d.fetchedAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})+'. Distances are straight-line.';render();}catch(e){if(n!==request)return;stations=[];render();$('#status').textContent=e.message;}finally{if(n===request)$('#cards').classList.remove('loading');}}
$('#search').onsubmit=async e=>{e.preventDefault();$('#searchBtn').disabled=true;$('#suggestions').innerHTML='';$('#status').textContent='Searching for your location…';try{const d=await getJSON('/api/search?q='+encodeURIComponent($('#location').value.trim()));if(!d.length){$('#status').textContent='No location found. Try a city and state, or a full address.';return;}if(d.length===1){selectLocation(d[0]);}else{$('#status').textContent='Choose the matching location below.';$('#suggestions').innerHTML=d.map((x,i)=>'<button type="button" data-place="'+i+'">'+esc(x.name)+'</button>').join('');document.querySelectorAll('[data-place]').forEach(b=>b.onclick=()=>selectLocation(d[Number(b.dataset.place)]));}}catch(e){$('#status').textContent=e.message+' You can also use your GPS or enter latitude, longitude.';}finally{$('#searchBtn').disabled=false;}};
function selectLocation(p){center={lat:Number(p.lat),lng:Number(p.lng)};$('#location').value=p.name;$('#suggestions').innerHTML='';load();}
$('#locate').onclick=()=>{if(!navigator.geolocation){$('#status').textContent='Geolocation is unavailable. Enter a city or address.';return;}$('#locate').disabled=true;$('#status').textContent='Waiting for location permission…';navigator.geolocation.getCurrentPosition(p=>{$('#locate').disabled=false;selectLocation({lat:p.coords.latitude,lng:p.coords.longitude,name:'My current location'});},e=>{$('#locate').disabled=false;$('#status').textContent=e.code===1?'Location permission was denied. Enter your city or ZIP code instead.':'Could not determine your location. Enter your city or ZIP code instead.';},{timeout:12000,maximumAge:120000});};
$('#radius').onchange=load;$('#power').onchange=render;$('#rateType').onchange=render;$('#energy').oninput=()=>{if($('#energy').checkValidity())render();};document.querySelectorAll('[data-sort]').forEach(b=>b.onclick=()=>{sort=b.dataset.sort;document.querySelectorAll('[data-sort]').forEach(x=>{x.classList.toggle('active',x===b);x.setAttribute('aria-pressed',String(x===b))});render();});$('#more').onclick=()=>{limit+=100;render();};
let overview, pins, boundsKey='';
function pinRate(s){
  if(s.e?.current!=null)return ['',money(s.e.current,s.p.currency)];
  const b=s.history?.[currentType()]||s.prices?.[currentType()];
  if(b?.schedule?.length&&b.zone&&!b.reference){
    const rate=rateAt(b.schedule,minuteAt(new Date(),b.zone));
    if(rate!=null)return ['old','~'+money(rate,b.currency)];
  }
  return ['none','—'];
}
function drawOverview(rows){
  const panel=$('#overview');
  if(!panel.clientWidth)return;
  if(!window.L){panel.textContent='Overview unavailable. Use the station list below.';return;}
  if(!overview){
    overview=L.map(panel,{scrollWheelZoom:false});
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{
      attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',maxZoom:19
    }).addTo(overview);
    pins=L.layerGroup().addTo(overview);
    overview.on('zoomend',positionPins);
  }
  overview.invalidateSize();
  pins.clearLayers();
  const key=[center.lat,center.lng,$('#radius').value,...rows.map(s=>s.id).sort()].join(',');
  if(key!==boundsKey){
    overview.fitBounds([center,...rows],{padding:[40,34],maxZoom:14,animate:false});
    boundsKey=key;
  }
  L.circleMarker(center,{radius:6,color:'white',fillColor:'#2563eb',fillOpacity:1}).bindTooltip('Search center').addTo(pins);
  for(const s of rows){
    const [kind,label]=pinRate(s);
    const title=s.name+' · '+(kind==='old'?'Saved rate ':kind==='none'?'Unavailable ':'Current rate ')+label;
    const book=s.p||s.history?.[currentType()]||s.prices?.[currentType()];
    const checked=book?.updated?'<br>'+esc(freshnessLabel(s,book)):'';
    L.marker(s,{title,alt:title,riseOnHover:true,icon:L.divIcon({className:'pin '+kind,html:esc(label),iconSize:[Math.max(44,label.length*7+8),23]})})
      .bindTooltip(esc(s.name)+'<br>'+esc(title.slice(s.name.length+3))+(kind==='none'?'':' / kWh')+checked).on('click',()=>details(s.id)).addTo(pins);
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
$('#mapMode').onclick=()=>{boundsKey='';drawMap(ranked());};
function drawMap(a){
  const rows=a.filter(s=>Number.isFinite(s.lat)&&Number.isFinite(s.lng));
  $('#mapKey').textContent=rows.length+' stops · Green: now / kWh · Orange: saved · — unknown';
  drawOverview(rows);
}
$('#mapToggle').onclick=()=>{const visible=$('.mapwrap').classList.toggle('show');$('#mapToggle').textContent=visible?'Hide map':'Show map';if(visible)drawMap(ranked());};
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
function details(id){const s=ranked().find(x=>x.id===id);if(!s)return;const p=s.p,e=s.e;modal(s.name,`<p class="modaltext">${esc(s.address)} · ${s.d.toFixed(1)} miles straight-line<br>${s.power?'Up to '+s.power+' kW · ':''}${s.stalls||'Unknown'} installed stalls. Live stall availability is not provided.</p>${e?`<span class="badge">${esc(p.source)}</span><p class="modaltext">Now: <b>${money(e.current,p.currency)}/kWh</b> · Lowest in 24h: <b>${money(e.low,p.currency)}/kWh</b><br>Best start: ${e.current===e.low?'Now':esc(zoneTime(e.start,p.zone))}<br>All times in ${esc(p.zone)}. ${p.updated?'Schedule retrieved '+esc(new Date(p.updated).toLocaleString())+'.':''}</p><div class="timeline" aria-label="Hourly reported price for the next 24 hours">${e.points.map((v,i)=>'<div class="'+(v===e.low?'low':'')+'" style="height:'+Math.max(6,v/Math.max(...e.points,.01)*100)+'%" title="'+esc(zoneTime(new Date(Date.now()+i*3600000),p.zone))+' · '+money(v,p.currency)+'"></div>').join('')}</div><div class="timeline-labels"><span>Now</span><span>+12 hours</span><span>+24 hours</span></div><table><thead><tr><th>Local time window</th><th>${esc(p.currency)} / kWh</th></tr></thead><tbody>${p.schedule.map(w=>'<tr><td>'+esc(w.from)+' – '+esc(w.to)+'</td><td>'+money(w.rate,p.currency)+'</td></tr>').join('')}</tbody></table><p class="small">Estimated ${Number($('#energy').value)||40} kWh: ${money(e.current*(Number($('#energy').value)||40),p.currency)} now / ${money(e.low*(Number($('#energy').value)||40),p.currency)} at lowest rate. Energy only.</p>`:'<div class="empty">'+esc(s.priceReason||'No comparable daily price schedule is available for this station.')+historyFor(s)+'</div>'}<div class="modal-actions"><a class="primary" href="https://www.google.com/maps/dir/?api=1&destination=${Number(s.lat)},${Number(s.lng)}" target="_blank" rel="noopener noreferrer">Get directions →</a><a class="secondary" href="${esc(teslaMapUrl(s.teslaId||s.id))}" target="_blank" rel="noopener noreferrer">Tesla Find Us ↗</a>${(p||s.history?.[currentType()])?.via==='price-api'?'<a class="secondary" target="_blank" rel="noreferrer" href="https://kilowattindex.com/site/'+encodeURIComponent(s.id)+'/">Kilowatt Index ↗</a>':''}${(p||s.history?.[currentType()])?.via==='niek'?'<a class="secondary" href="https://github.com/Niek/tesla-superchargers" target="_blank" rel="noopener noreferrer">Niek dataset ↗</a>':''}</div><p class="modaltext">Rates can change before you plug in. Confirm pricing in Tesla.</p>`);}
async function syncStatus(){try{const d=await getJSON('/api/status');$('#syncStatus').textContent=d.message;}catch{$('#syncStatus').textContent='Daily sync status unavailable.';}}
const bootQuery=new URLSearchParams(location.search).get('q');
if(bootQuery&&bootQuery.trim().length>=2){
 $('#location').value=bootQuery.trim().slice(0,200);
 $('#search').requestSubmit();
}else load();
syncStatus();
setInterval(()=>{if(!document.hidden){load();syncStatus();}},900000);
setInterval(()=>{if(!document.hidden)render()},60000);
