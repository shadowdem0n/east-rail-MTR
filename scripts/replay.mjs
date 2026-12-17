import {readFile} from 'node:fs/promises';
import {normalize,predict,stations} from '../worker/model.mjs';
const file=process.argv[2];
if(!file)throw Error('Usage: node scripts/replay.mjs snapshots.jsonl');
const input=(await readFile(file,'utf8')).trim().split('\n').map(JSON.parse).sort((a,b)=>a.at-b.at);
const distribution={}, verdicts={}, unique={};
for(const s of stations){distribution[s]={};unique[s]=new Set();}
const history=[];
let total=0;
for(const {at,data} of input){
 const feeds=Object.fromEntries(stations.map(s=>[s,normalize(data[s],s,at)]));
 for(const s of stations){
  const f=feeds[s];if(!f.fresh||unique[s].has(f.ts))continue;
  unique[s].add(f.ts);
  for(const a of f.services){const k=a.type||'missing';distribution[s][k]=(distribution[s][k]||0)+1;}
 }
 const current={at,feeds};
 for(const t of predict(current,history).trains){const k=t.origin??'unknown';verdicts[k]=(verdicts[k]??0)+1;total++;}
 history.push(current);
 while(history.length&&history[0].at<at-900000)history.shift();
}
console.log(JSON.stringify({start:new Date(input[0].at),end:new Date(input.at(-1).at),snapshots:input.length,uniqueFeedUpdates:Object.fromEntries(stations.map(s=>[s,unique[s].size])),downRowsByTimeType:distribution,forecastRows:total,verdicts,groundTruth:false},null,2));
