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

import {movedPath} from '../lib/places.js';
import {prepareIndex} from '../lib/browse.js';
test('a city page that gains or loses its region redirects to the current address',()=>{
 const at=(city,state,country,id)=>({name:city+' '+id,city,state,country,id,address:'',lat:0,lng:0,sources:[],books:{}});
 const index=prepareIndex([
  at('Eidsvoll Verk','','Norway','1'),at('Red Hill','QLD','Australia','2'),at('Logan','','United States','3'),
  at('Paris','KY','USA','4'),at('Springfield','IL','USA','5'),at('Springfield','MO','USA','6'),
  at('City of Industry','CA','USA','7'),at('東京都','','Japan','8')
 ]);
 const moved=path=>movedPath(geography(index),'/superchargers'+path);
 assert.equal(moved('/norway/akershus/eidsvoll-verk'),'/superchargers/norway/city-eidsvoll-verk');
 assert.equal(moved('/australia/city-red-hill'),'/superchargers/australia/qld/red-hill');
 assert.equal(moved('/usa/ut/logan'),'/superchargers/usa/city-logan');
 assert.equal(moved('/japan/tokyo/東京都'),'/superchargers/japan/city-東京都');
 assert.equal(moved('/united-states'),'/superchargers/usa');
 assert.equal(moved('/united-states/city-logan'),'/superchargers/usa/city-logan');
 assert.equal(moved('/usa/tx/paris'),null,'a different state is a different city');
 assert.equal(moved('/usa/city-springfield'),null,'two matches are ambiguous');
 assert.equal(moved('/usa/ca'),null);
 assert.equal(moved('/norway/city-nowhere'),null);
 assert.equal(moved('/norway/a/b/c'),null);
 assert.equal(movedPath(geography(index),'/station/999'),null);
});
test('one country has one directory whatever the feed calls it',()=>{
 const index=prepareIndex([{name:'B',country:'USA',id:'1',sources:[]},{name:'A',country:'United States',id:'2',sources:[]}]);
 assert.deepEqual(index.countries,['USA']);
 assert.deepEqual(index.rows.map(s=>s.id),['1','2']);
 assert.ok(index.rows[1].words.includes('united states'));
});
