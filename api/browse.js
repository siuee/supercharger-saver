import {getIndex,hydrate,browse} from '../lib/browse.js';
import {worldPage} from '../lib/render.js';
export default async function handler(req,res){
 res.setHeader('Content-Type','text/html; charset=utf-8');
 res.setHeader('Cache-Control','no-store');
 if(!['GET','HEAD'].includes(req.method)){res.statusCode=405;return res.end();}
 try{
  const params=new URL(req.url,'https://localhost').searchParams;
  const result=browse(await getIndex(),params);
  if(!result){res.statusCode=404;return res.end('<a href="/world.html">Return to the station directory</a>');}
  const html=worldPage(result,await hydrate(result.rows));
  if(!result.q)res.setHeader('Vercel-CDN-Cache-Control','public, s-maxage=60, stale-while-revalidate=120');
  res.end(req.method==='HEAD'?undefined:html);
 }catch{
  res.statusCode=503;
  res.setHeader('Retry-After','60');
  res.end('Directory temporarily unavailable. <a href="/world.html">Retry</a> or <a href="/">find nearby stations</a>.');
 }
}
