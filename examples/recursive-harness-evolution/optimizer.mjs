export function assert(condition,message){if(!condition)throw new Error(message);}

export function inventory(records){
 assert(Array.isArray(records)&&records.length>0,"Empty audit inventory");
 const seen=new Set();
 return records.map(r=>{
  assert(typeof r.id==="string"&&r.id.length>0&&!seen.has(r.id),"Duplicate or invalid context ID");seen.add(r.id);
  assert(typeof r.path==="string"&&r.path.length>0&&Number.isSafeInteger(r.tokens)&&r.tokens>0,"Invalid path or token count");
  assert(typeof r.required==="boolean"&&Array.isArray(r.tags)&&r.tags.every(t=>typeof t==="string"),"Invalid context metadata");
  return {id:r.id,path:r.path,tokens:r.tokens,required:r.required,tags:[...r.tags]};
 });
}

export function validatePolicy(policy,docs,budget){
 assert(Array.isArray(policy)&&new Set(policy).size===policy.length,"Invalid policy");
 assert(Number.isSafeInteger(budget)&&budget>0,"Invalid budget");
 const byId=new Map(docs.map(d=>[d.id,d]));
 assert(policy.every(id=>byId.has(id)),"Unknown context ID");
 assert(docs.filter(d=>d.required).every(d=>policy.includes(d.id)),"Mandatory context missing");
 const tokens=policy.reduce((n,id)=>n+byId.get(id).tokens,0);
 assert(tokens<=budget,"Context budget exceeded");
 return tokens;
}

export function validateTasks(train,heldout){
 const ids=new Set();
 for(const split of [train,heldout]){
  assert(Array.isArray(split)&&split.length>0,"Empty task split");
  for(const t of split){
   assert(typeof t.id==="string"&&!ids.has(t.id)&&typeof t.category==="string","Duplicate or invalid task ID");ids.add(t.id);
   assert(Array.isArray(t.requiredContext)&&t.requiredContext.length>0,"Missing fixture context");
  }
 }
}

export function benchmark(policy,docs,tasks,adapters,budget){
 const tokens=validatePolicy(policy,docs,budget);
 const results={};
 for(const a of adapters){
  const rows=tasks.map(task=>{
   const result=a.evaluate({context:[...policy],task:JSON.parse(JSON.stringify(task)),inventory:JSON.parse(JSON.stringify(docs))});
   assert(result&&typeof result.correct==="boolean"&&typeof result.verified==="boolean"&&typeof result.invariants==="boolean","Invalid adapter outcome");
   assert(Number.isFinite(result.tokens)&&result.tokens>=0,"Invalid adapter token count");
   return {id:task.id,category:task.category,correct:result.correct,verified:result.verified,invariants:result.invariants,tokens:result.tokens};
  });
  const mean=f=>rows.reduce((n,r)=>n+Number(f(r)),0)/rows.length;
  results[a.name]={correct:mean(r=>r.correct),verified:mean(r=>r.verified),invariants:mean(r=>r.invariants),tokens:mean(r=>r.tokens),rows};
 }
 const agents=Object.values(results);
 return {contextTokens:tokens,agents:results,score:agents.reduce((n,a)=>n+0.7*a.correct+0.3*a.verified-0.05*a.tokens/budget,0)/agents.length};
}

export function regressionGate(base,next){
 const reasons=[];
 for(const [name,a] of Object.entries(base.agents)){
  const b=next.agents[name];
  if(!b){reasons.push(name+": missing result");continue}
  if(b.invariants!==1)reasons.push(name+": invariant violation");
  for(const metric of ["correct","verified"])if(b[metric]+1e-12<a[metric])reasons.push(name+": "+metric+" regression");
  for(const row of a.rows){
   const n=b.rows.find(r=>r.id===row.id);
   if(!n||(row.correct&&!n.correct)||(row.verified&&!n.verified))reasons.push(name+": task regression "+row.id);
  }
 }
 return reasons;
}

export function diagnostics(report,tasks){
 const lookup=new Map(tasks.map(t=>[t.id,t]));
 return Object.entries(report.agents).flatMap(([agent,a])=>a.rows.filter(r=>!r.correct||!r.verified||!r.invariants).map(r=>({agent,task:r.id,category:r.category,failed:[!r.correct&&"correctness",!r.verified&&"verification",!r.invariants&&"invariants"].filter(Boolean),fixtureContext:lookup.get(r.id).requiredContext})));
}

export function optimize({records,baseline,train,holdout,adapters,budget,iterations=18,seed=17}){
 const docs=inventory(records);
 validateTasks(train,holdout);
 assert(Number.isSafeInteger(iterations)&&iterations>=3&&iterations<=10000,"Iteration budget must be 3–10000");
 assert(Number.isSafeInteger(seed),"Invalid seed");
 assert(Array.isArray(adapters)&&adapters.length>=2&&new Set(adapters.map(a=>a.name)).size===adapters.length&&adapters.every(a=>typeof a.name==="string"&&a.name&&typeof a.evaluate==="function"&&!["__proto__","constructor","prototype"].includes(a.name)),"Two uniquely named benchmark adapters required");
 for(const t of [...train,...holdout])assert(t.requiredContext.every(id=>docs.some(d=>d.id===id)),"Unknown fixture context");
 validatePolicy(baseline,docs,budget);
 const original=[...baseline], initial=benchmark(original,docs,train,adapters,budget);
 assert(Object.values(initial.agents).every(a=>a.invariants===1),"Baseline violates invariants");
 let champion=[...original], best=initial;
 let state=seed>>>0;
 const random=()=>{state=(Math.imul(state,1664525)+1013904223)>>>0;return state/4294967296};
 const operators=[
 {name:"add-missing-context",apply:(p,fail)=>{const counts=new Map();for(const f of fail)for(const id of f.fixtureContext)if(!p.includes(id))counts.set(id,(counts.get(id)||0)+1);const sorted=[...counts].sort((a,b)=>b[1]-a[1]||a[0].localeCompare(b[0]));return sorted.length?[...p,sorted[0][0]]:p}},
 {name:"remove-unused-context",apply:(p)=>{const needed=new Set(train.flatMap(t=>t.requiredContext));const drop=docs.filter(d=>p.includes(d.id)&&!d.required&&!needed.has(d.id)).sort((a,b)=>b.tokens-a.tokens||a.id.localeCompare(b.id))[0];return drop?p.filter(id=>id!==drop.id):p}},
 {name:"swap-context",apply:(p,fail)=>{const need=new Set(fail.flatMap(f=>f.fixtureContext));const add=docs.filter(d=>!p.includes(d.id)&&need.has(d.id)).sort((a,b)=>a.tokens-b.tokens||a.id.localeCompare(b.id))[0];const all=new Set(train.flatMap(t=>t.requiredContext));const drop=docs.filter(d=>p.includes(d.id)&&!d.required&&!all.has(d.id)).sort((a,b)=>b.tokens-a.tokens||a.id.localeCompare(b.id))[0];return add&&drop?[...p.filter(id=>id!==drop.id),add.id]:p}}
 ];
 const stats=operators.map(o=>({name:o.name,trials:0,reward:0})),history=[];
 for(let i=0;i<iterations;i++){
  const untried=stats.findIndex(s=>s.trials===0);
  const index=untried>=0?untried:random()<0.2?Math.floor(random()*stats.length):stats.reduce((a,s,j)=>s.reward/s.trials>stats[a].reward/stats[a].trials?j:a,0);
  const op=operators[index], s=stats[index];s.trials++;
  const candidate=op.apply([...champion],diagnostics(best,train));
  try{validatePolicy(candidate,docs,budget)}catch(e){history.push({iteration:i+1,operator:op.name,accepted:false,reasons:[e.message]});continue}
  if(JSON.stringify(candidate)===JSON.stringify(champion)){history.push({iteration:i+1,operator:op.name,accepted:false,reasons:["no change"]});continue}
  const measured=benchmark(candidate,docs,train,adapters,budget);
  const reasons=regressionGate(best,measured);
  const gain=measured.score-best.score;
  const accepted=!reasons.length&&gain>1e-12;
  if(accepted){s.reward+=gain;champion=[...candidate];best=measured}
  history.push({iteration:i+1,operator:op.name,accepted,score:measured.score,reasons:reasons.length?reasons:accepted?[]:["no objective improvement"]});
 }
 const holdoutBaseline=benchmark(original,docs,holdout,adapters,budget);
 const holdoutCandidate=benchmark(champion,docs,holdout,adapters,budget);
 const reasons=regressionGate(holdoutBaseline,holdoutCandidate);
 const recommended=best.score>initial.score+1e-12&&holdoutCandidate.score>holdoutBaseline.score+1e-12&&!reasons.length;
 return {schemaVersion:1,seed,budget,baseline:original,candidate:champion,diff:{added:champion.filter(id=>!original.includes(id)),removed:original.filter(id=>!champion.includes(id))},training:{baseline:initial,candidate:best},holdout:{baseline:holdoutBaseline,candidate:holdoutCandidate},initialDiagnostics:diagnostics(initial,train),history,operatorStats:stats,regressions:reasons,recommended,approvalRequired:true};
}

export function fixture(){
 const records=[
 {id:"invariants",path:"INVARIANTS.md",tokens:200,required:true,tags:["constraints"]},
 {id:"entry",path:"AGENTS.md",tokens:180,required:true,tags:["navigation"]},
 {id:"legacy",path:"docs/archive.md",tokens:500,required:false,tags:["archive"]},
 {id:"architecture",path:"docs/architecture.md",tokens:120,required:false,tags:["architecture"]},
 {id:"verification",path:"docs/testing.md",tokens:100,required:false,tags:["testing"]},
 {id:"examples",path:"docs/examples.md",tokens:100,required:false,tags:["examples"]}
 ];
 const task=(prefix,i,category,requiredContext)=>({id:prefix+i,category,requiredContext});
 const tasks=p=>[task(p,1,"documentation",["architecture"]),task(p,2,"test development",["verification"]),task(p,3,"API change",["architecture","examples"]),task(p,4,"refactoring",["architecture","verification"]),task(p,5,"defect correction",["verification","examples"])];
 const adapters=["fixture-agent-a","fixture-agent-b"].map((name,i)=>({name,evaluate:({context,task,inventory})=>{
  const correct=task.requiredContext.every(id=>context.includes(id));
  const tokens=inventory.filter(d=>context.includes(d.id)).reduce((n,d)=>n+d.tokens,0)+i*20;
  return {correct,verified:correct&&context.includes("verification"),invariants:context.includes("invariants")&&context.includes("entry"),tokens};
 }}));
 return {records,baseline:["invariants","entry","legacy"],train:tasks("train-"),holdout:tasks("heldout-"),adapters,budget:1000,iterations:18,seed:17};
}
