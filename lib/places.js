import {origin,esc,card} from './render.js';
import {normalize,countryName} from './browse.js';
import {distance} from '../public/logic.js';

const slug=text=>normalize(text).replaceAll(' ','-');
export function locationsXml(tree,stationsOnly=false){
 const urls=Array.from(tree.nodes.keys())
  .filter(path=>stationsOnly?path.startsWith('/station/'):path.startsWith('/superchargers/'))
  .sort();
 if(urls.length>50000)throw Error('Split the location sitemap before publishing');
 return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'+
  urls.map(path=>'<url><loc>'+esc(origin+encodeURI(path))+'</loc></url>').join('')+'</urlset>';
}
export function structured(nodes){
 return '<script type="application/ld+json">'+JSON.stringify({'@context':'https://schema.org','@graph':nodes}).replaceAll('<','\\u003c')+'</script>';
}

export const link=(path,label)=>'<a href="'+esc(encodeURI(path))+'">'+esc(label)+'</a>';
export function geography(index){
 const nodes=new Map();
 const root={path:'/superchargers',name:'Worldwide',children:new Map(),rows:[]};
 nodes.set(root.path,root);
 for(const s of index.rows){
  let parent=root;
  root.rows.push(s);
  for(const [kind,label] of [['country',s.country],['state',s.state],['city',s.city]]){
   if(!label||!slug(label))continue;
   const path=parent.path+'/'+(kind==='city'&&!s.state?'city-':'')+slug(label);
   if(!nodes.has(path)){
    const node={path,name:label,parent,rows:[],children:new Map(),kind};
    nodes.set(path,node);
    parent.children.set(path,node);
   }
   parent=nodes.get(path);
   parent.rows.push(s);
  }
  const path='/station/'+s.id;
  nodes.set(path,{path,name:s.name,parent,station:s,rows:[s],children:new Map()});
  parent.children.set(path,nodes.get(path));
 }
 return {root,nodes};
}
// A city page moves when a feed gains or loses its region: /norway/city-x <-> /norway/akershus/x.
// Only follow an unambiguous match, and never send one named region to another.
export function movedPath(tree,path){
 const [,base,given,...rest]=path.split('/');
 if(base!=='superchargers'||!given||rest.length>2)return null;
 const country=slug(countryName(given.replaceAll('-',' ')));
 const renamed=['/superchargers',country,...rest].join('/');
 if(renamed!==path&&tree.nodes.has(renamed))return renamed;
 const flat=rest.length===1&&rest[0].startsWith('city-');
 if(!flat&&rest.length!==2)return null;
 const city=flat?rest[0].slice(5):rest[1];
 const matches=[...tree.nodes.values()].filter(n=>n.kind==='city'&&slug(n.name)===city&&n.path.startsWith('/superchargers/'+country+'/'));
 if(matches.length!==1||(!flat&&matches[0].parent.kind==='state'))return null;
 return matches[0].path;
}
export function shell(path,title,description,content,extra=''){
 const url=origin+encodeURI(path);
 const name=esc(title)+' | Supercharger Saver';
 return `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>${name}</title><meta name="description" content="${esc(description)}">
<link rel="canonical" href="${url}"><link rel="icon" href="/icon.svg">
<meta property="og:url" content="${url}"><meta property="og:title" content="${name}">
<meta property="og:description" content="${esc(description)}"><meta property="og:type" content="website">
<meta property="og:image" content="${origin}/og.jpg"><meta name="twitter:card" content="summary_large_image">
<link rel="stylesheet" href="/saver.css">${extra}<link rel="stylesheet" href="/navigation.css"><script type="module" src="/directory-cards.js"></script><script type="module" src="/favorites.js"></script></head>
<body><header class="site-header"><a class="logo" href="/"><svg width="32" height="32" viewBox="0 0 32 32" aria-hidden="true"><rect width="32" height="32" rx="10" fill="#124237"/><path fill="#cbfa73" d="M19 3 7 18h8l-2 11 12-16h-8z"/></svg>Supercharger Saver</a><nav aria-label="Main"><a href="/">Nearby</a><a href="/world.html">Worldwide</a><a href="/trip.html">Trip planner</a></nav></header>
<main class="place">${content}<footer><a href="/guides/charging-cost.html">Charging calculator</a><a href="/superchargers">Worldwide directory</a><a href="/">Nearby search</a></footer></main></body></html>`;
}
export function relatives(node){
 const parents=[];
 for(let p=node.parent;p;p=p.parent)parents.unshift(p);
 return parents;
}
export function nearby(tree,s){
 return tree.root.rows.filter(r=>r.id!==s.id).map(r=>({r,d:distance(r,s)}))
  .filter(x=>x.d<=100).sort((a,b)=>a.d-b.d).slice(0,5);
}
export function placePage(tree,node,stations=[]){
 const s=node.station,parents=relatives(node);
 const region=[node,...parents.slice(1).reverse()].map(n=>n.name).join(', ');
 const title=s?s.name+' Supercharger rates · '+s.id:node.parent?'Tesla Superchargers in '+region:'Tesla Superchargers worldwide';
 const priced=node.rows.filter(r=>r.sources.length).length;
 const description=s?'Check charging rates and local time windows for '+s.name+' at '+(s.address||s.country)+'. Compare nearby Tesla Superchargers.':
  'Explore '+node.rows.length+' Tesla Supercharger locations in '+region+', including '+priced+' with saved prices. Check station schedules and directions.';
 const trail=[{name:'Home',path:'/'},...parents,node];
 const crumbs='<nav class="crumbs" aria-label="Breadcrumb">'+trail.map(n=>n===node?'<span aria-current="page">'+esc(n.name)+'</span>':link(n.path,n.name)).join(' / ')+'</nav>';
 const schema=[{'@type':'BreadcrumbList',itemListElement:trail.map((n,i)=>({
  '@type':'ListItem',position:i+1,name:n.name,item:origin+encodeURI(n.path)
 }))}];
 if(s)schema.push({'@type':'Place',name:s.name,url:origin+encodeURI(node.path),address:s.address||s.country,
  geo:{'@type':'GeoCoordinates',latitude:s.lat,longitude:s.lng},description});
 else schema.push({'@type':'CollectionPage',name:title,url:origin+encodeURI(node.path),description,
  mainEntity:{'@type':'ItemList',itemListElement:[...node.children.values()].sort((a,b)=>a.name.localeCompare(b.name)).map((n,i)=>({
    '@type':'ListItem',position:i+1,name:n.name,url:origin+encodeURI(n.path)
  }))}});
 let body=crumbs+'<h1>'+esc(title)+'</h1><p>'+esc(description)+'</p>';
 if(s){
  const close=nearby(tree,s);
  body+='<p>Rates are per kWh. Expand a schedule for station local times. Confirm the session price with Tesla before charging.</p>'+card(stations[0],true);
  if(close.length)body+='<h2>Nearby alternatives</h2><ul>'+close.map(({r,d})=>'<li>'+link('/station/'+r.id,r.name)+' · '+d.toFixed(1)+' mi straight-line</li>').join('')+'</ul>';
 }else{
  const children=[...node.children.values()].sort((a,b)=>a.name.localeCompare(b.name));
  body+='<h2>Browse locations</h2><ul class="places">'+children.map(c=>'<li>'+link(c.path,c.name)+(c.station?' · '+esc(c.station.address||c.station.id):' · '+c.rows.length)+'</li>').join('')+'</ul>';
  if(stations.length)body+='<h2>Published charging schedules</h2>'+stations.map(row=>card(row)).join('');
 }
 return shell(node.path,title,description,body,structured(schema));
}
