import test from 'node:test';
import assert from 'node:assert/strict';
import {normalize,hkTime,predict,stations} from '../worker/model.mjs';
const minute=60000, at=hkTime('2026-12-17 21:00:00');
const row=(m,type='A',dest='ADM',plat='2')=>({at:at+m*minute,type,dest,plat,route:''});
const snap=(s,shs=[],low=[],lmc=[],over={})=>{
 const feeds=Object.fromEntries(stations.map((k,i)=>[k,{fresh:true,delay:false,ts:at+s*1000,services:[shs,low,lmc][i],...(over[k]??{})}]));
 return {at:at+s*1000,feeds};
};
test('official local time and camelCase/lowercase fields, not source',()=>{
 const stamp='2026-12-17 21:00:00';
 const raw={status:1,curr_time:stamp,data:{'EAL-SHS':{DOWN:[{time:stamp,dest:'ADM',timeType:'D',source:'-'},{time:stamp,dest:'ADM',timetype:'A'}]}}};
 assert.equal(new Date(at).toISOString(),'2026-12-17T13:00:00.000Z');
 assert.deepEqual(normalize(raw,'SHS',at).services.map(t=>t.type),['D','A']);
 assert.equal(normalize(raw,'SHS',at+2*minute).fresh,false);
});
test('isolated repeatedly observed LOW or LMC match is inferred, never confirmed',()=>{
 for(const [origin,low,lmc] of [['LOW',[row(2,'D')],[]],['LMC',[],[row(-1,'D')]]]){
   const prev=origin==='LOW'?snap(-75,[],low,lmc):snap(-90,[],low,lmc);
   const hist=origin==='LOW'?[prev,snap(-30,[],low,lmc)]:[prev,snap(-65,[],low,lmc)];
   const r=predict(snap(0,[row(6)],origin==='LOW'?low:[],[]),hist);
   assert.equal(r.trains[0].origin,origin);
   assert.equal(r.trains[0].certainty,'inferred');
 }
});
test('cold start, branch ambiguity, clock skew, and delay abstain',()=>{
 assert.equal(predict(snap(0,[row(6)],[row(2,'D')])).trains[0].origin,null);
 const a=snap(-75,[],[row(2,'D')],[row(-1,'D')]),b=snap(-60,[],[row(2,'D')],[row(-1,'D')]);
 assert.equal(predict(snap(0,[row(6)],[row(2,'D')]),[a,b]).trains[0].origin,null);
 const missing=predict(snap(0,[row(6)],[row(2,'D')],[],{LMC:{fresh:false}}),[a]);
 assert.equal(missing.trains[0].origin,null);
 const delay=predict(snap(0,[row(6)],[row(2,'D')],[],{SHS:{delay:true}}),[a]);
 assert.equal(delay.trains[0].origin,null);
});
test('do not use D alone or missing matches to mark local',()=>{
 assert.equal(predict(snap(0,[row(6,'D')])).trains[0].origin,null);
 const hist=[];
 for(let sec=-600;sec<0;sec+=15)hist.push(snap(sec,[row(2,'D')],[row(15,'D')],[row(18,'D')]));
 const r=predict(snap(0,[row(2,'D')],[row(15,'D')],[row(18,'D')]),hist);
 assert.equal(r.trains[0].origin,'SHS');
 assert.equal(r.trains[0].certainty,'inferred');
 assert.equal(predict(snap(0,[row(2,'D')],[row(15,'D')],[row(18,'D')]),hist,{allowLocal:false}).trains[0].origin,null);
});
test('filter non-ADM and expired rows; stale station shows no live services',()=>{
 const d=predict(snap(0,[row(-1),row(1,'A','HUH'),row(2),row(3)]));
 assert.deepEqual(d.trains.map(x=>x.at),[row(2).at,row(3).at]);
 assert.deepEqual(predict(snap(0,[row(2)],[],[],{SHS:{fresh:false}})).trains,[]);
});
