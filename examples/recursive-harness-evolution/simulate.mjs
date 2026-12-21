import {optimize,fixture} from "./optimizer.mjs";
// Runs the search on the built-in simulators. The result shows the mechanics only.
console.log(JSON.stringify(optimize(fixture()),null,2));
