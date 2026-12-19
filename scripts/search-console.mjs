import {createSign} from 'node:crypto';
import {appendFileSync} from 'node:fs';
const site='https://supercharger-saver.vercel.app/';
const write=text=>appendFileSync(process.env.GITHUB_STEP_SUMMARY,text+'\n');
const encode=data=>Buffer.from(JSON.stringify(data)).toString('base64url');
async function monitor(){
 const account=JSON.parse(process.env.SEARCH_CONSOLE_READER);
 const now=Math.floor(Date.now()/1000);
 const audience='https://oauth2.googleapis.com/token';
 const unsigned=encode({alg:'RS256',typ:'JWT'})+'.'+encode({
  iss:account.client_email,scope:'https://www.googleapis.com/auth/webmasters.readonly',
  aud:audience,iat:now,exp:now+900
 });
 const signature=createSign('RSA-SHA256').update(unsigned).sign(account.private_key,'base64url');
 const response=await fetch(audience,{method:'POST',redirect:'error',signal:AbortSignal.timeout(15000),
  body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:unsigned+'.'+signature})});
 if(!response.ok)throw Error();
 const token=(await response.json()).access_token;
 const base='https://www.googleapis.com/webmasters/v3/sites/'+encodeURIComponent(site);
 async function read(path,params){
  const result=await fetch(base+path,{method:params?'POST':'GET',body:params?JSON.stringify(params):undefined,
   headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},redirect:'error',signal:AbortSignal.timeout(20000)});
  if(!result.ok)throw Error();
  return result.json();
 }
 const date=days=>new Date(Date.now()-days*86400000).toISOString().slice(0,10);
 const stats=await read('/searchAnalytics/query',{startDate:date(30),endDate:date(3)});
 const summary=stats.rows?.[0];
 write('## Google Search Console');
 write(summary?'28 days through '+date(3)+' · '+summary.clicks+' clicks · '+summary.impressions+' impressions':'No search performance rows returned.');
 const maps=(await read('/sitemaps')).sitemap||[];
 for(const file of ['sitemap-index.xml','sitemap.xml','locations.xml','stations.xml']){
  const row=maps.find(s=>s.path===site+file);
  if(!row&&file==='sitemap-index.xml')console.warn('::warning::Search Console has no record for '+file);
  else if(!row)continue;
  else{
   write(file+' · errors '+Number(row.errors||0)+' · warnings '+Number(row.warnings||0));
   if(Number(row.errors)>0)process.exitCode=1;
  }
 }
}
if(process.env.SEARCH_CONSOLE_READER){
 try{await monitor();}catch{console.error('Search Console unavailable. Check reader permission and API access.');process.exitCode=1;}
}else write('Search Console reader is not connected. Only public site checks ran.');
