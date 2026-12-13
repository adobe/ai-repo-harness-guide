import {optimize,fixture} from "./optimizer.mjs";
console.log(JSON.stringify(optimize(fixture()),null,2));
