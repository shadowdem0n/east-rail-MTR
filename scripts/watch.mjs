import {appendFile} from 'node:fs/promises';
const n=Number(process.argv[2]||60);
for(let i=0;i<n;i++){
 const start=Date.now();
 const data=Object.fromEntries(await Promise.all(['SHS','LOW','LMC'].map(async s=>[s,await fetch('https://rt.data.gov.hk/v1/transport/mtr/getSchedule.php?line=EAL&sta='+s,{signal:AbortSignal.timeout(8000),cache:'no-store'}).then(r=>r.json()).catch(()=>null)])));
 await appendFile(process.argv[3]||'/tmp/east-rail-samples.jsonl',JSON.stringify({at:start,data})+'\n');
 if(i%10===0) console.log(new Date(start).toISOString(),Object.entries(data).map(([s,d])=>s+':'+(d?.data?.['EAL-'+s]?.DOWN??[]).map(x=>x.timeType).join('')).join(' '));
 if(i+1<n) await new Promise(r=>setTimeout(r,Math.max(0,15000-(Date.now()-start))));
}
