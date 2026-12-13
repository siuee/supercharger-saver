import {gunzipSync} from 'node:zlib';
import {getSyncState,sql} from '../lib/db.js';
import {cached} from '../lib/service.js';
import {tilesFor,closest} from '../lib/alternatives.js';

export default async function alternatives(req,res){
 res.setHeader('Content-Type','application/json; charset=utf-8');
 res.setHeader('Cache-Control','private, no-store');
 res.setHeader('X-Content-Type-Options','nosniff');
 function fail(code,error){res.statusCode=code;res.end(JSON.stringify({error}));}
 if(req.method!=='GET')return fail(405,'GET required');
 const q=new URL(req.url,'https://localhost').searchParams;
 const page=Number(q.get('page')||1);
 const lat=Number(q.get('lat')),lng=Number(q.get('lng')),radius=Number(q.get('radius')),power=Number(q.get('power'));
 if(!Number.isSafeInteger(page)||page<1||page>10000||!q.get('lat')?.trim()||!q.get('lng')?.trim()||!(Math.abs(lat)<=90&&Math.abs(lng)<=180)||![10,25,50,100].includes(radius)||![0,150,250].includes(power))return fail(400,'Invalid location or filter');
 try{
  const meta=await cached('ev-public',60000,()=>getSyncState('ev-public'));
  if(!meta?.keys?.length||!(Date.now()-Date.parse(meta.built)<3*86400000))return fail(503,'Other network data is overdue for a refresh.');
  const keys=tilesFor(meta.keys,{lat,lng},radius);
  const rows=[];
  if(keys.length){
   const db=sql();
   const blocks=await db`SELECT value FROM sync_state WHERE key=ANY(${keys}::text[])`;
   if(blocks.length!==keys.length)throw Error('Incomplete data');
   for(const {value} of blocks){
    const list=JSON.parse(gunzipSync(Buffer.from(value.compressed,'base64')));
    for(const entry of list)if(!power||entry.power>=power)rows.push(entry);
   }
  }
  const all=closest(rows,{lat,lng},radius);
  res.end(JSON.stringify({built:meta.built,total:all.length,page,stations:all.slice((page-1)*5,page*5)}));
 }catch{fail(503,'Other networks are temporarily unavailable.');}
}
