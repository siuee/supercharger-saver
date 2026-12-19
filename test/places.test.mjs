import test from 'node:test';
import assert from 'node:assert/strict';
import {geography,placePage,relatives,nearby} from '../lib/places.js';
const rows=[
 {name:'Story Rd',city:'Irving',state:'TX',country:'USA',id:'45386',lat:32.81,lng:-96.94},
 {name:'Park & Ride',city:'Dallas',state:'TX',country:'USA',id:'abc',lat:32.8,lng:-96.8},
 {name:'Central',city:'東京都',country:'Japan',id:'xyz',lat:35,lng:139},
 {name:'Park',city:'São Paulo',country:'Brazil',id:'z',lat:-23,lng:-46}
].map(s=>({...s,sources:[],books:{}}));
const tree=geography({rows});
test('country, state, city and station routes are linked and unique',()=>{
 const station=tree.nodes.get('/station/45386');
 assert.deepEqual(relatives(station).map(x=>x.name),['Worldwide','USA','TX','Irving']);
 assert.equal(station.parent.path,'/superchargers/usa/tx/irving');
 assert.equal(nearby(tree,station.station).length,1);
 assert.ok(tree.nodes.has('/superchargers/brazil/city-sao-paulo'));
 for(const n of tree.nodes.values()){
  const html=placePage(tree,n,n.station?n.rows:[]);
  assert.ok(html.includes('rel="canonical"'));
  assert.equal(html.split('<h1>').length,2);
  assert.ok(!html.includes('undefined'));
  for(const child of n.children.values())assert.ok(html.includes(encodeURI(child.path)));
 }
});

import {locationsXml,structured} from '../lib/places.js';
test('sitemap, breadcrumbs and geography derive from the same tree',()=>{
 const xml=locationsXml(tree);
 assert.ok(xml.includes('?>'+String.fromCharCode(10)+'<urlset'));
 const stations=locationsXml(tree,true);
 assert.equal(xml.split('<loc>').length+stations.split('<loc>').length-2,tree.nodes.size-1);
 for(const n of tree.nodes.values()){
  if(n.parent){
   assert.ok((n.station?stations:xml).includes(encodeURI(n.path)+'</loc>'));
   assert.ok(!(n.station?xml:stations).includes(encodeURI(n.path)+'</loc>'));
  }
  const html=placePage(tree,n,n.station?n.rows:[]);
  const graph=JSON.parse(html.split('application/ld+json">')[1].split('</script>')[0])['@graph'];
  assert.equal(graph[0].itemListElement.at(-1).item,'https://supercharger-saver.vercel.app'+encodeURI(n.path));
  assert.equal(graph[1]['@type'],n.station?'Place':'CollectionPage');
 }
 assert.ok(!structured([{name:'A < B'}]).includes('A < B'));
});

test('station-only sitemap excludes regional pages and contains each station once',()=>{
 const xml=locationsXml(tree,true);
 const paths=Array.from(xml.matchAll(/<loc>([^<]+)<\/loc>/g),m=>new URL(m[1]).pathname);
 assert.deepEqual(paths.sort(),rows.map(s=>'/station/'+s.id).sort());
});
