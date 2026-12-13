import {assert,inventory,validatePolicy,validateTasks,benchmark,regressionGate,diagnostics,optimize,fixture} from "./optimizer.mjs";
function runTests(){
 let count=0;
 const test=(name,fn)=>{fn();count++;};
 const throws=(f)=>{let rejected=false;try{f()}catch{rejected=true}assert(rejected,"Expected rejection")};
 test("determinism and improvement",()=>{const a=optimize(fixture()),b=optimize(fixture());assert(JSON.stringify(a)===JSON.stringify(b),"Not deterministic");assert(a.recommended&&a.approvalRequired&&a.history.length===18&&a.holdout.candidate.score>a.holdout.baseline.score,"No improvement");assert(a.diff.removed.includes("legacy")&&a.candidate.includes("invariants"),"Invalid diff")});
 test("missing mandatory context",()=>{const f=fixture();f.baseline=["entry"];throws(()=>optimize(f))});
 test("over budget",()=>{const f=fixture();f.budget=200;throws(()=>optimize(f))});
 test("overlapping holdout",()=>{const f=fixture();f.holdout=f.train;throws(()=>optimize(f))});
 test("per-task regression",()=>{const f=fixture();const docs=inventory(f.records);const a=benchmark(["invariants","entry","architecture","verification","examples"],docs,f.train,f.adapters,1000);const b=benchmark(["invariants","entry","architecture"],docs,f.train,f.adapters,1000);assert(regressionGate(a,b).some(r=>r.includes("task regression")),"Regression not detected")});
 test("cross-agent holdout veto",()=>{const f=fixture();const old=f.adapters[1].evaluate;f.adapters[1].evaluate=input=>input.task.id.startsWith("heldout-")&&input.context.includes("architecture")?{...old(input),invariants:false}:old(input);const r=optimize(f);assert(!r.recommended&&r.regressions.length>0,"Veto missed")});
 test("iteration limit",()=>{const f=fixture();f.iterations=3;assert(optimize(f).history.length===3,"Budget ignored")});
 test("invalid adapter output",()=>{const f=fixture();f.adapters[0].evaluate=()=>({correct:true});throws(()=>optimize(f))});
 return count;
}
console.log(runTests()+" checks passed");
