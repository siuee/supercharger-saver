import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
const read=f=>readFileSync('public/'+f,'utf8');
const base='https://supercharger-saver.vercel.app';
const sitemap=read('sitemap.xml');
for(const file of ['index.html','world.html']){
 test(file+' is discoverable and has accurate metadata',()=>{
  const html=file==='world.html'?readFileSync('views/world.html','utf8'):read(file),url=base+'/'+(file==='index.html'?'':file);
  assert.ok(sitemap.includes('<loc>'+url+'</loc>'));
  assert.ok(html.includes('rel="canonical" href="'+url+'"'));
  assert.equal(html.split('<h1>').length,2);
  assert.doesNotMatch(html,/noindex/i);
  for(const tag of ['description','og:title','og:description','og:image','twitter:card'])assert.ok(html.includes('"'+tag+'" content="'));
  const schema=JSON.parse(html.split('application/ld+json">')[1].split('</script>')[0]);
  for(const question of schema['@graph']?.find(x=>x['@type']==='FAQPage')?.mainEntity||[]){
   assert.ok(html.includes('<summary>'+question.name+'</summary>'));
   assert.ok(html.includes('<p>'+question.acceptedAnswer.text+'</p>'));
  }
 });
}
test('canonical homepage redirect and sitemap discovery',()=>{
 assert.ok(read('robots.txt').includes('Sitemap: '+base+'/sitemap-index.xml'));
 const maps=Array.from(read('sitemap-index.xml').matchAll(/<loc>([^<]+)<\/loc>/g),m=>m[1]);
 assert.deepEqual(maps,['sitemap.xml','locations.xml','stations.xml'].map(file=>base+'/'+file));
 for(const rule of JSON.parse(readFileSync('vercel.json')).headers)assert.deepEqual(Object.keys(rule).sort(),['headers','source']);
 assert.ok(JSON.parse(readFileSync('vercel.json')).redirects.some(r=>r.source==='/index.html'&&r.destination==='/'&&r.permanent));
});
