import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
const live=process.argv.includes('--live');
const origin='https://supercharger-saver.vercel.app';
async function get(path){
 if(!live)return readFile(path==='/world.html'?'views/world.html':'public'+(path==='/'?'/index.html':path),'utf8');
 const r=await fetch(origin+path,{redirect:'error',signal:AbortSignal.timeout(30000)});
 assert.equal(r.status,200,path);
 assert.doesNotMatch(r.headers.get('x-robots-tag')||'',/noindex/i);
 return r.text();
}
const urls=xml=>Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
const pages=urls(await get('/sitemap.xml'));
const robots=await get('/robots.txt');
for(const path of ['/sitemap.xml','/locations.xml','/stations.xml'])assert.ok(robots.includes('Sitemap: '+origin+path));
if(live){
 const redirect=await fetch(origin+'/index.html',{redirect:'manual'});
 assert.equal(redirect.status,308);
 assert.equal(new URL(redirect.headers.get('location'),origin).href,origin+'/');
 const locations=urls(await get('/locations.xml'));
 assert.equal(new Set(locations).size,locations.length);
 assert.ok(locations.every(url=>url.startsWith(origin+'/station/')||url.startsWith(origin+'/superchargers/')));
 const stations=locations.filter(url=>url.includes('/station/'));
 assert.ok(stations.length>8000);
 const dedicated=urls(await get('/stations.xml'));
 assert.deepEqual(dedicated.sort(),[...stations].sort(),'Station sitemap differs from location directory');
 console.log(stations.length,'stations;',locations.length,'geographic URLs');
 pages.push(stations[0],locations.find(u=>u.includes('/superchargers/')&&u.split('/').length>=7),stations.at(-1));
}
const titles=new Set();
for(const url of pages){
 assert.equal(new URL(url).origin,origin);
 const path=new URL(url).pathname;
 if(!live&&path==='/superchargers')continue;
 const html=await get(path);
 const title=html.match(/<title>(.*?)<\/title>/)?.[1];
 assert.ok(title&&!titles.has(title),url);
 titles.add(title);
 assert.equal(html.split('<h1>').length,2,url);
 assert.ok(html.includes('rel="canonical" href="'+url+'"'),url);
 assert.doesNotMatch(html,/noindex/i);
 for(const tag of ['description','og:title','og:image','og:description'])assert.ok(html.includes('"'+tag+'" content="'),url);
 const json=html.match(/application\/ld\+json">([\s\S]+?)<\/script>/);
 assert.ok(JSON.parse(json[1])['@context'],url);
 if(live&&path==='/world.html')assert.equal(html.split('<article>').length-1,50);
 console.log('OK',path);
}
