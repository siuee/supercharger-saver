const form=document.querySelector('#filters');
let version=0,timer,controller;
async function search(){
 const current=++version;
 controller?.abort();
 controller=new AbortController();
 const params=new URLSearchParams(new FormData(form));
 for(const k of ['country','q'])if(!params.get(k).trim())params.delete(k);
 if(params.get('show')==='priced')params.delete('show');
 const path='/world.html'+(params.size?'?'+params:'');
 const count=document.querySelector('#count');
 count.textContent='Searching…';
 try{
  const r=await fetch(path,{signal:controller.signal});
  if(!r.ok)throw Error();
  const parsed=new DOMParser().parseFromString(await r.text(),'text/html');
  if(current!==version)return;
  for(const selector of ['#list','#results','footer','#summary']){
   document.querySelector(selector).replaceWith(parsed.querySelector(selector));
  }
  document.title=parsed.title;
  history.replaceState(null,'',path);
 }catch{
  if(version===current)count.textContent='Search failed. Previous results are shown. Press Search to retry.';
 }
}
form.oninput=e=>{
 clearTimeout(timer);
 version++;
 controller?.abort();
 timer=setTimeout(search,e.target.type==='search'?300:0);
};
form.onsubmit=e=>{e.preventDefault();clearTimeout(timer);search();};
