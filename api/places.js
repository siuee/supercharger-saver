import {getIndex,hydrate} from '../lib/browse.js';
import {geography,placePage,locationsXml} from '../lib/places.js';
const trees=new WeakMap();
export default async function places(req,res){
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 if(!['GET','HEAD'].includes(req.method)){res.statusCode=405;return res.end();}
 try{
  const path='/'+new URL(req.url,'https://localhost').searchParams.get('path');
  const index=await getIndex();
  if(!trees.has(index))trees.set(index,geography(index));
  const tree=trees.get(index),node=tree.nodes.get(path);
  if(path==='/locations.xml'||path==='/stations.xml'){
   res.setHeader('Content-Type','application/xml; charset=utf-8');
   res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=3600');
   return res.end(req.method==='HEAD'?undefined:locationsXml(tree,path==='/stations.xml'));
  }
  const canonical=path.replace(/^\/superchargers\/united-states(?=\/|$)/,'/superchargers/usa').replace(/^\/superchargers\/czech-republic(?=\/|$)/,'/superchargers/czechia');
  if(canonical!==path&&tree.nodes.has(canonical)){res.statusCode=308;res.setHeader('Location',encodeURI(canonical));return res.end()}
  if(!node){res.statusCode=404;return res.end('<a href="/superchargers">Browse all Superchargers</a>');}
  const rows=node.station||node.kind==='city'?await hydrate(node.rows.slice(0,12)):[];
  const html=placePage(tree,node,rows);
  res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=120, stale-while-revalidate=120');
  res.end(req.method==='HEAD'?undefined:html);
 }catch{
  res.statusCode=503;res.setHeader('Retry-After','60');
  res.end('Station directory temporarily unavailable. <a href="/">Nearby search</a>');
 }
}
