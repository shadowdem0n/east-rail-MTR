import {stations,normalize,predict} from './model.mjs';
import {assets} from './assets.mjs';
const endpoint='https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=EAL&sta=';
const step=15000;
let pending, local=[];
function json(data,status=200){return Response.json(data,{status,headers:{'cache-control':'no-store','x-content-type-options':'nosniff'}});}
async function observe(){
  const requestTime=Date.now();
  const data=await Promise.all(stations.map(async s=>{
    try{
      const r=await fetch(endpoint+s,{signal:AbortSignal.timeout(6000)});
      if(!r.ok)throw Error('upstream '+r.status);
      return await r.json();
    }catch{return null;}
  }));
  return {at:requestTime,feeds:Object.fromEntries(stations.map((s,i)=>[s,normalize(data[i],s,requestTime)]))};
}
async function snapshot(env){
  const now=Date.now(), bucket=Math.floor(now/step);
  local=local.filter(x=>x.at>=now-15*60000);
  let latest=local.at(-1);
  if(latest&&Math.floor(latest.at/step)===bucket)return latest;
  if(pending)return pending;
  pending=(async()=>{
    if(env.DB){
      const row=await env.DB.prepare('SELECT payload FROM observations WHERE bucket=?').bind(bucket).first().catch(()=>null);
      if(row){
        latest=JSON.parse(row.payload);
        local.push(latest);
        return latest;
      }
    }
    const next=await observe();
    local.push(next);
    if(env.DB && Object.values(next.feeds).some(f=>f.fresh)){
      const writes=[env.DB.prepare('INSERT OR IGNORE INTO observations (bucket,payload) VALUES (?,?)').bind(bucket,JSON.stringify(next))];
      if(bucket%240===0)writes.push(env.DB.prepare('DELETE FROM observations WHERE bucket < ?').bind(bucket-7*86400000/step));
      await env.DB.batch(writes).catch(e=>console.error('history write',String(e)));
    }
    return next;
  })();
  try{return await pending}finally{pending=undefined;}
}
async function forecast(env){
  const data=await snapshot(env);
  let history=local,durable=false;
  if(env.DB){
    try{
      const records=await env.DB.prepare('SELECT payload FROM observations WHERE bucket>=? AND bucket<? ORDER BY bucket').bind(
        Math.floor((data.at-15*60000)/step),Math.floor(data.at/step)).all();
      history=records.results.map(x=>JSON.parse(x.payload));
      durable=true;
    }catch(e){console.error('history read',String(e))}
  }
  return {...predict(data,history),durable};
}
export default {
  async fetch(request,env={}){
    const path=new URL(request.url).pathname;
    if(request.method!=='GET'&&request.method!=='HEAD')return new Response('Method not allowed',{status:405,headers:{allow:'GET, HEAD'}});
    if(path==='/api/trains'){
      try{return json(await forecast(env))}catch{return json({live:false,trains:[],message:'暫未取得列車資訊。'},503);}
    }
    if(path==='/api/health')return json({ok:true,storage:!!env.DB,version:'1.0.0'});
    const a=assets[path==='/'?'/index.html':path];
    if(!a)return new Response('Not found',{status:404});
    const [type,body,binary]=a;
    return new Response(request.method==='HEAD'?null:binary?Uint8Array.from(atob(body),x=>x.charCodeAt(0)):body,{headers:{
      'content-type':type,'cache-control':path==='/sw.js'||path==='/'||path==='/index.html'?'no-cache':'public, max-age=60',
      'x-content-type-options':'nosniff','referrer-policy':'no-referrer',
      'content-security-policy':"default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self'; worker-src 'self'; manifest-src 'self'; base-uri 'none'; form-action 'none'"
    }});
  },
  async scheduled(_controller,env,ctx){
    // Optional standalone Cloudflare deployment: ticks collect four snapshots a minute.
    ctx.waitUntil((async()=>{
      const start=Date.now();
      for(let i=0;i<4;i++){
        const delay=i*step-(Date.now()-start);
        if(delay>0)await new Promise(resolve=>setTimeout(resolve,delay));
        await snapshot(env);
      }
    })());
  }
};
