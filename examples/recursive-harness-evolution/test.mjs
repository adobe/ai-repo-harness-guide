import {mkdirSync,mkdtempSync,rmSync,symlinkSync,writeFileSync} from "node:fs";
import {tmpdir} from "node:os";
import {dirname,join} from "node:path";
import {fileURLToPath} from "node:url";
import {scanHarness,lineBudget,withTokens,autoLoadedTokens} from "./inventory.mjs";
import {assert,inventory,validatePolicy,validateTasks,benchmark,regressionGate,diagnostics,optimize,fixture} from "./optimizer.mjs";
function runTests(){
 let count=0;
 const test=(name,fn)=>{fn();count++;};
 const throws=(f)=>{let rejected=false;try{f()}catch{rejected=true}assert(rejected,"Expected rejection")};
 test("determinism and improvement",()=>{const a=optimize(fixture()),b=optimize(fixture());assert(JSON.stringify(a)===JSON.stringify(b),"Not deterministic");assert(a.gatePassed&&a.approvalRequired&&a.history.length===18&&a.holdout.candidate.score>a.holdout.baseline.score,"No improvement");assert(a.diff.removed.includes("legacy")&&a.candidate.includes("invariants"),"Invalid diff")});
 test("missing mandatory context",()=>{const f=fixture();f.baseline=["entry"];throws(()=>optimize(f))});
 test("over budget",()=>{const f=fixture();f.budget=200;throws(()=>optimize(f))});
 test("overlapping holdout",()=>{const f=fixture();f.holdout=f.train;throws(()=>optimize(f))});
 test("per-task regression",()=>{const f=fixture();const docs=inventory(f.records);const a=benchmark(["invariants","entry","architecture","verification","examples"],docs,f.train,f.adapters,1000);const b=benchmark(["invariants","entry","architecture"],docs,f.train,f.adapters,1000);assert(regressionGate(a,b).some(r=>r.includes("task regression")),"Regression not detected")});
 test("cross-agent holdout veto",()=>{const f=fixture();const old=f.adapters[1].evaluate;f.adapters[1].evaluate=input=>input.task.id.startsWith("heldout-")&&input.context.includes("architecture")?{...old(input),invariants:false}:old(input);const r=optimize(f);assert(!r.gatePassed&&r.regressions.length>0,"Veto missed")});
 test("iteration limit",()=>{const f=fixture();f.iterations=3;assert(optimize(f).history.length===3,"Budget ignored")});
 test("invalid adapter output",()=>{const f=fixture();f.adapters[0].evaluate=()=>({correct:true});throws(()=>optimize(f))});
 // Exact expectations use a harness written here, so edits to this repository cannot invalidate them.
 test("scan of a harness at the canonical locations",()=>{
  const root=mkdtempSync(join(tmpdir(),"harness-"));
  const write=(path,text)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),text)};
  try{
   write("AGENTS.md","# Root\n".repeat(201));write("CLAUDE.md","@AGENTS.md\n@INVARIANTS.md\n");write("INVARIANTS.md","rule\n");
   write("service/AGENTS.md","module\n");write("node_modules/pkg/AGENTS.md","ignored\n");
   write("plugin/skills/build/SKILL.md","skill\n".repeat(101));write("plugin/skills/build/references/prompt.md","prompt\n");
   mkdirSync(join(root,".agents/skills"),{recursive:true});symlinkSync("../../plugin/skills/build",join(root,".agents/skills/build"));
   const records=scanHarness(root);
   assert(JSON.stringify(records.map(r=>[r.path,r.required]))===JSON.stringify([["AGENTS.md",true],["CLAUDE.md",true],["INVARIANTS.md",true],["service/AGENTS.md",false],[".agents/skills/build/SKILL.md",false],[".agents/skills/build/references/prompt.md",false]]),"Unexpected scan");
   assert(JSON.stringify(lineBudget(records))===JSON.stringify([{path:"AGENTS.md",lines:201,limit:200},{path:".agents/skills/build/SKILL.md",lines:101,limit:100}]),"Line budget missed");
   throws(()=>withTokens(records,{"AGENTS.md":10}));
   const inv=withTokens(records,Object.fromEntries(records.map((r,i)=>[r.path,100+i])));
   assert(autoLoadedTokens(inv)===303,"Auto-loaded total");
   const tasks=p=>[{id:p+"1",category:"build",requiredContext:[".agents/skills/build/SKILL.md"]}];
   const adapters=["a","b"].map(name=>({name,evaluate:({context,task})=>{const ok=task.requiredContext.every(id=>context.includes(id));return {correct:ok,verified:ok,invariants:true,tokens:context.length}}}));
   const r=optimize({records:inv,baseline:inv.filter(d=>d.required).map(d=>d.id),train:tasks("t"),holdout:tasks("h"),adapters,budget:1000,iterations:3});
   assert(r.gatePassed&&r.diff.added.includes(".agents/skills/build/SKILL.md"),"Scanned inventory not usable");
  }finally{rmSync(root,{recursive:true,force:true})}
 });
 // This repository's own harness is checked for invariants only, never for exact content.
 test("scan of this repository",()=>{
  const records=scanHarness(fileURLToPath(new URL("../../",import.meta.url)));
  assert(records.some(r=>r.path==="AGENTS.md"&&r.required)&&records.some(r=>r.tags[0]==="skill"),"Harness not found");
  assert(records.every(r=>r.lines>0&&r.bytes>0)&&new Set(records.map(r=>r.id)).size===records.length,"Invalid records");
 });
 return count;
}
console.log(runTests()+" checks passed");
