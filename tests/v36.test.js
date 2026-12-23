import {test} from "node:test";
import assert from "node:assert/strict";
import {compactDueLabels,maintenanceDue} from "../dist/maintenance-core.js";
test("compact schedule prioritizes remaining or overdue distance",()=>{
 assert.deepEqual(compactDueLabels({remainingKm:-8430,remainingDays:null}),[{text:"Quá 8.430 km",urgent:true}]);
 assert.deepEqual(compactDueLabels({remainingKm:5000,remainingDays:60}),[{text:"Còn 5.000 km",urgent:false}]);
 assert.deepEqual(compactDueLabels({remainingKm:0,remainingDays:null}),[{text:"Còn 0 km",urgent:true}]);
});
test("date-based deadline remains visible when due even if distance remains",()=>{
 const d=maintenanceDue({last_date:"2026-01-01",interval_months:6,last_km:1000,interval_km:10000},{odometer:6000},"2026-07-10");
 assert.equal(d.status,"overdue");
 assert.deepEqual(compactDueLabels(d),[{text:"Còn 5.000 km",urgent:false},{text:"Quá 9 ngày",urgent:true}]);
 assert.deepEqual(compactDueLabels({remainingKm:null,remainingDays:60}),[{text:"Còn 60 ngày",urgent:false}]);
 assert.deepEqual(compactDueLabels({remainingKm:null,remainingDays:0}),[{text:"Đến hạn hôm nay",urgent:true}]);
 assert.deepEqual(compactDueLabels({remainingKm:null,remainingDays:null}),[]);
});
