import {readFileSync} from "node:fs";
import {resolve} from "node:path";
import {fileURLToPath} from "node:url";
import {scanHarness,lineBudget,withTokens,autoLoadedTokens} from "./inventory.mjs";

// node demo.mjs [repository] [tokens.json]
const root=resolve(process.argv[2]??fileURLToPath(new URL("../../",import.meta.url)));
const records=scanHarness(root);
const report={root,files:records,overLineBudget:lineBudget(records)};
if(process.argv[3]){
 const inventory=withTokens(records,JSON.parse(readFileSync(process.argv[3],"utf8")));
 report.inventory=inventory;
 report.autoLoadedTokens=autoLoadedTokens(inventory);
}
console.log(JSON.stringify(report,null,2));
