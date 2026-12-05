// Development only (not shipped): prints the listing's sampleData, the made-up bills and names of dev/src/js/sample.mjs
// as the app stores them.
//
//   node dev/make-sample-data.mjs

import { sampleBills, samplePeople } from "./src/js/sample.mjs";

console.log(JSON.stringify({ bill: sampleBills(), person: samplePeople() }, null, 2));
