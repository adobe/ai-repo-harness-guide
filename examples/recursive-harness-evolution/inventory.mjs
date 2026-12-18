import {readFileSync,readdirSync,statSync,existsSync} from "node:fs";
import {join,relative,sep} from "node:path";

const SKIP=new Set(["node_modules",".git",".venv","dist","build"]);
const read=(root,path)=>readFileSync(join(root,path),"utf8");
const measure=(root,path)=>{const text=read(root,path);return {lines:text.split("\n").length-(text.endsWith("\n")?1:0),bytes:Buffer.byteLength(text)}};

function nestedAgents(root,dir="",found=[]){
 for(const entry of readdirSync(join(root,dir),{withFileTypes:true})){
  if(!entry.isDirectory()||entry.name.startsWith(".")||SKIP.has(entry.name))continue;
  const path=join(dir,entry.name);
  if(existsSync(join(root,path,"AGENTS.md")))found.push(join(path,"AGENTS.md"));
  nestedAgents(root,path,found);
 }
 return found;
}

// Lists the harness files at the guide's canonical locations. Auto-loaded files
// (root AGENTS.md, CLAUDE.md and what it @-references) are marked required.
export function scanHarness(root){
 const records=[],seen=new Set();
 const add=(path,required,tags)=>{
  const id=path.split(sep).join("/");
  if(seen.has(id)||!existsSync(join(root,path)))return;
  seen.add(id);records.push({id,path:id,...measure(root,path),required,tags});
 };
 add("AGENTS.md",true,["entry"]);
 if(existsSync(join(root,"CLAUDE.md"))){
  add("CLAUDE.md",true,["shim"]);
  for(const [,ref] of read(root,"CLAUDE.md").matchAll(/^@(\S+)$/gm))add(ref,true,[ref==="INVARIANTS.md"?"invariants":"auto-loaded"]);
 }
 add("INVARIANTS.md",false,["invariants"]);
 for(const path of nestedAgents(root))add(path,false,["module"]);
 const skills=join(".agents","skills");
 if(existsSync(join(root,skills)))for(const name of readdirSync(join(root,skills)).sort()){
  const dir=join(skills,name);
  // statSync follows the symlinks the guide uses to share a skill.
  if(!statSync(join(root,dir)).isDirectory())continue;
  add(join(dir,"SKILL.md"),false,["skill",name]);
  const refs=join(dir,"references");
  if(existsSync(join(root,refs)))for(const file of readdirSync(join(root,refs)).sort())if(file.endsWith(".md"))add(join(refs,file),false,["reference",name]);
 }
 if(!records.length)throw new Error("No harness files under "+relative(process.cwd(),root));
 return records;
}

// The file size budgets of harness-inspect Q8; a repository may override them in INVARIANTS.md.
export function lineBudget(records,{agents=200,skill=100}={}){
 return records.flatMap(r=>{
  const limit=r.path.endsWith("AGENTS.md")?agents:r.tags[0]==="skill"?skill:null;
  return limit!==null&&r.lines>limit?[{path:r.path,lines:r.lines,limit}]:[];
 });
}

// Token counts are tokenizer-relative, so they are supplied, never estimated here.
export function withTokens(records,tokensByPath){
 return records.map(r=>{
  const tokens=tokensByPath[r.path];
  if(!Number.isSafeInteger(tokens)||tokens<=0)throw new Error("No token count for "+r.path);
  return {id:r.id,path:r.path,tokens,required:r.required,tags:r.tags};
 });
}

export function autoLoadedTokens(inventory){return inventory.filter(r=>r.required).reduce((n,r)=>n+r.tokens,0)}
