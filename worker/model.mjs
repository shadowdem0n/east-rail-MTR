export const stations = ['SHS','LOW','LMC'];
const MIN=60000;
export const windows = {LOW:{min:2,max:6,center:4},LMC:{min:4,max:10,center:7}};
export function hkTime(s){
  if(typeof s!=='string'||!/^\d{4}-\d\d-\d\d \d\d:\d\d:\d\d$/.test(s))return NaN;
  return Date.parse(s.replace(' ','T')+'+08:00');
}
export function normalize(raw,sta,now){
  const d=raw?.data?.['EAL-'+sta];
  const ts=hkTime(d?.curr_time??raw?.curr_time);
  const normal=raw?.status===1&&!!d;
  const fresh=normal&&Number.isFinite(ts)&&ts<=now+30000&&ts>=now-90000;
  return {fresh,ts:Number.isFinite(ts)?ts:null,delay:raw?.isdelay==='Y',
    message:typeof raw?.message==='string'?raw.message.slice(0,200):'',
    services:(Array.isArray(d?.DOWN)?d.DOWN:[]).map(x=>({at:hkTime(x.time),type:String(x.timeType??x.timetype??'').toUpperCase(),dest:x.dest,plat:String(x.plat??''),route:x.route??''})).filter(x=>Number.isFinite(x.at)&&/^[A-Z]{3}$/.test(x.dest)).sort((a,b)=>a.at-b.at).slice(0,4)};
}
function tracks(history){
  const all=[];
  for(const sta of ['LOW','LMC']){
    let prev=null, active=[];
    for(const snap of history){
      const f=snap.feeds[sta];
      if(!f?.fresh||f.delay||f.ts===prev)continue;
      prev=f.ts;
      const edges=[];
      const seen=f.services.filter(t=>t.type==='D'&&t.at>=f.ts-20000);
      for(let i=0;i<active.length;i++)for(let j=0;j<seen.length;j++){
        const a=active[i],b=seen[j]; const diff=Math.abs(a.at-b.at);
        if(f.ts-a.last<=95000&&a.dest===b.dest&&a.plat===b.plat&&a.route===b.route&&diff<=70000)edges.push({i,j,diff});
      }
      edges.sort((a,b)=>a.diff-b.diff);
      const used=new Set(),linked=new Set();
      for(const e of edges){
        if(used.has(e.i)||linked.has(e.j))continue;
        // If two old tracks can explain the same new timestamp, do not accumulate false confidence.
        if(edges.some(x=>x!==e&&x.j===e.j&&x.diff<e.diff+20000))continue;
        const a=active[e.i],b=seen[e.j];
        Object.assign(a,{at:b.at,last:f.ts,n:a.n+1,near:a.near||(b.at-f.ts<=75000)});
        used.add(e.i);linked.add(e.j);
      }
      const next=active.filter((_,i)=>used.has(i));
      for(let j=0;j<seen.length;j++)if(!linked.has(j)){
        const b=seen[j];
        const a={...b,sta,last:f.ts,first:f.ts,n:1,near:b.at-f.ts<=75000};
        next.push(a);all.push(a);
      }
      active=next;
    }
  }
  const latest=history.at(-1);
  return all.filter(x=>x.n>=2 && (x.last===latest.feeds[x.sta]?.ts||x.near) && x.at>=latest.at-11*MIN && (x.at>=latest.at-90000||x.near));
}
function offsets(history){
  // Only use mutually isolated pairs observed retrospectively as weak calibration;
  // never treat these pseudo-labels as measured ground truth.
  const vals={LOW:[],LMC:[]}, used=new Set();
  for(const snap of history){
    for(const t of snap.feeds.SHS?.services??[]){
      if(!snap.feeds.SHS?.fresh||snap.feeds.SHS.delay||t.type!=='A'||Math.abs(t.at-snap.at)>90000)continue;
      const matches=[];
      for(const src of ['LOW','LMC']){
        const w=windows[src];
        for(const p of history){
          const f=p.feeds[src];
          if(!f?.fresh||f.delay||p.at>snap.at||p.at<snap.at-11*MIN)continue;
          for(const u of f.services){
            if(u.type!=='D'||u.dest!==t.dest||u.route!==t.route||Math.abs(u.at-f.ts)>30000)continue;
            const run=(t.at-u.at)/MIN;
            if(run>=w.center-1&&run<=w.center+1&&!matches.some(m=>m.src===src&&Math.abs(m.at-u.at)<70000))matches.push({src,at:u.at,run});
          }
        }
      }
      if(matches.length!==1)continue;
      const m=matches[0],id=m.src+':'+Math.round(m.at/(2*MIN));
      if(!used.has(id)){used.add(id); vals[m.src].push(m.run)}
    }
  }
  return Object.fromEntries(Object.entries(vals).map(([k,v])=>[k,v.length>=5?v.sort((a,b)=>a-b)[Math.floor(v.length/2)]:windows[k].center]));
}
function stableD(row,history){
  const recent=history.slice(-6);
  const points=recent.filter(s=>s.feeds.SHS?.fresh&&s.feeds.SHS.services.some(t=>t.type==='D'&&t.dest===row.dest&&t.plat===row.plat&&Math.abs(t.at-row.at)<=45000));
  return new Set(points.map(s=>s.feeds.SHS.ts)).size>=3&&points.at(-1)?.at-points[0]?.at>=25000;
}
function covered(row,src,history,now){
  const w=windows[src];
  const lo=row.at-w.max*MIN-30000,hi=row.at-w.min*MIN+30000;
  const end=Math.min(hi,now);
  const good=history.filter(x=>x.feeds[src]?.fresh&&!x.feeds[src].delay);
  if(hi>now){
    const recent=good.at(-1);
    if(!recent||recent.at<now-45000||!recent.feeds[src].services.some(t=>t.at>hi))return false;
  }
  if(lo>=now)return true;
  const points=good.map(x=>x.at).filter(at=>at>=lo-40000&&at<=end+40000);
  return !!points.length&&points[0]<=lo+15000&&points.at(-1)>=end-15000&&points.every((x,i)=>!i||x-points[i-1]<=45000);
}
export function predict(current,previous=[],options={}){
  const history=[...previous.filter(x=>x.at<current.at&&x.at>=current.at-15*MIN),current].sort((a,b)=>a.at-b.at);
  const shs=current.feeds.SHS;
  const result={asOf:shs?.ts??null,generated:current.at,live:!!shs?.fresh,delay:!!shs?.delay,
    message:shs?.message||'',observations:history.length,
    feeds:Object.fromEntries(stations.map(s=>[s,!!current.feeds[s]?.fresh])),trains:[]};
  if(!shs?.fresh)return result;
  const rows=shs.services.filter(t=>t.at>=current.at-30000);
  const centers=offsets(history);
  const upstream=tracks(history);
  const fresh=stations.every(s=>current.feeds[s]?.fresh&&!current.feeds[s]?.delay)&&Math.max(...stations.map(s=>current.feeds[s]?.ts))-Math.min(...stations.map(s=>current.feeds[s]?.ts))<=35000;
  const opts=rows.map(t=>upstream.flatMap((p,i)=>{
    const w=windows[p.sta], delta=(t.at-p.at)/MIN;
    if(p.dest!==t.dest||p.route!==t.route||delta<w.min||delta>w.max)return [];
    return [{i,src:p.sta,score:Math.abs(delta-centers[p.sta]),n:p.n}];
  }).sort((a,b)=>a.score-b.score));
  result.trains=rows.map((row,j)=>{
    const e=opts[j],best=e[0]; let origin=null, reason='insufficient';
    if(fresh&&row.type==='A'&&best&&best.score<=0.9&&(!e[1]||e[1].score-best.score>=1.1)
      &&opts.every((others,k)=>k===j||!others.some(x=>x.i===best.i&&x.score<=best.score+0.8))){
      origin=best.src;reason='matched';
    } else if(fresh&&row.type==='D'&&options.allowLocal!==false&&stableD(row,history)&&
      !e.length&&['LOW','LMC'].every(s=>covered(row,s,history,current.at))
      &&!history.some(s=>['LOW','LMC'].some(sta=>s.feeds[sta]?.fresh&&s.feeds[sta].services.some(t=>{
        const w=windows[sta],run=(row.at-t.at)/MIN;
        return t.dest===row.dest&&t.route===row.route&&run>=w.min&&run<=w.max;
      })))){
      origin='SHS';reason='localDeparture';
    }
    return {at:row.at,dest:row.dest,platform:row.plat,timeType:row.type,origin,certainty:origin?'inferred':'unknown',reason};
  }).filter(t=>t.dest==='ADM').slice(0,4);
  return result;
}
