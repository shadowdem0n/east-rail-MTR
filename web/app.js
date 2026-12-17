'use strict';
const list=document.querySelector('#trains'), stamp=document.querySelector('#stamp'), button=document.querySelector('#refresh'), notice=document.querySelector('#notice');
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Hong_Kong',hour:'2-digit',minute:'2-digit',hourCycle:'h23'});
const names={SHS:'疑似上水始發',LOW:'推測羅湖始發',LMC:'推測落馬洲始發'};
let state=null,busy=false,lastError='',latest=0,timer;
function add(node,tag,text,cls){
  const x=document.createElement(tag);x.textContent=text;if(cls)x.className=cls;node.append(x);return x;
}
function render(){
  const fresh=state?.live&&!lastError&&Date.now()-state.generated<105000;
  const msg=lastError||(!state?'':!fresh?'暫無可用的即時預報，請查看月台資訊。':state.delay?'港鐵提示列車服務延誤，暫停判斷來源。':Object.values(state.feeds).some(x=>!x)?'有車站資料暫缺，來源可能顯示未知。':!state.trains.length?'港鐵目前沒有提供往金鐘的班次。':'');
  stamp.textContent=state&&fresh?'香港時間 '+fmt.format(state.asOf)+' 更新 · 15 秒自動刷新':lastError?'未能更新 · 將自動重試':state?'等待港鐵預報':'正在讀取港鐵資料…';
  notice.textContent=msg;notice.hidden=!msg;
  list.replaceChildren();
  for(let i=0;i<4;i++){
    const t=fresh?state.trains.filter(x=>x.at>=Date.now()-30000)[i]:null;
    const item=add(list,'li','',t?'train':'train placeholder');
    if(t?.origin==='SHS')item.classList.add('local');
    const time=add(item,'div','','clock'), source=add(item,'div','','from'), eta=add(item,'div','','eta');
    add(time,'b',t?fmt.format(t.at):'—');
    add(time,'span',t?(t.timeType==='D'?'預計開出':t.timeType==='A'?'預計到站':'預計時間'):'');
    add(source,'b',t?(names[t.origin]||'來源未知'):'暫無班次');
    add(source,'span',t?(t.platform?t.platform+' 號月台':'往金鐘'):'');
    if(t){
      const min=Math.ceil((t.at-Date.now())/60000);
      if(min<=0)eta.textContent=t.timeType==='D'?'即將開出':'即將到站';
      else{eta.textContent=min+' ';add(eta,'small','分鐘');}
    }
  }
}
async function refresh(){
  if(busy||document.hidden)return;
  busy=true;button.disabled=true;
  const control=new AbortController(), timeout=setTimeout(()=>control.abort(),10000);
  try{
    const r=await fetch('./api/trains',{cache:'no-store',signal:control.signal});
    if(!r.ok)throw Error('http');
    const next=await r.json();
    if(!Array.isArray(next.trains)||!Number.isFinite(next.generated))throw Error('format');
    state=next;lastError='';latest=Date.now();
  }catch{lastError=navigator.onLine?'暫未連上即時服務，請稍後重試。':'目前離線，無法顯示即時班次。';}
  finally{clearTimeout(timeout);busy=false;button.disabled=false;render();}
}
button.addEventListener('click',refresh);
window.addEventListener('online',refresh);
window.addEventListener('offline',()=>{lastError='目前離線，無法顯示即時班次。';render()});
document.addEventListener('visibilitychange',()=>{if(!document.hidden){render();refresh()}});
render();refresh();
timer=setInterval(()=>{if(!document.hidden){if(Date.now()-latest>=14500)refresh();else render()}},15000);
if('serviceWorker' in navigator)navigator.serviceWorker.register('./sw.js').catch(()=>{});
if(matchMedia('(display-mode: standalone)').matches||navigator.standalone)document.querySelector('#install').hidden=true;
