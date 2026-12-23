import {test} from "node:test";
import assert from "node:assert/strict";
import {findPartPlan,activePartPlans,partKey,latestPrice,previousRepairs,normalizePrice,planWithPrice,replacementWithPrice,maintenanceDue,cycleText} from "../dist/maintenance-core.js";
const v={id:"xe1",odometer:90000},today="2026-12-23";
const base={id:"p1",vehicle_id:v.id,part:"Dầu máy",last_date:"2026-06-30",last_km:9000,interval_months:6,interval_km:3000,interval_days:null,notes:"",history:[]};
test("part matching ignores case, whitespace and Unicode representation but is scoped to vehicle",()=>{
 assert.equal(partKey("  DẦU   MÁY  "),partKey("Dầu máy".normalize("NFD")));assert.equal(findPartPlan([base],v.id,"  DẦU MÁY").id,"p1");assert.equal(findPartPlan([base],"xe2","Dầu máy"),null);assert.equal(findPartPlan([base],v.id,"Dau may"),null);
});
test("legacy duplicates: choose latest date then distance, do not modify old rows",()=>{
 const old={...base,id:"p0",last_date:"2026-01-01"},newer={...base,id:"p2",last_km:10000};
 const plans=[old,base,newer,{...base,id:"p3",vehicle_id:"xe2"}];
 assert.equal(findPartPlan(plans,v.id,base.part).id,"p2");assert.deepEqual(activePartPlans(plans).map(p=>p.id),["p2","p3"]);assert.equal(plans.length,4);
});
test("first price and cycle reused for multiple replacements; latest price changes, history remains",()=>{
 const p={...base,...planWithPrice({...base,price:150000},today,v)};
 assert.equal(latestPrice(p),150000);assert.deepEqual(previousRepairs(p),[]);assert.equal(cycleText(p),"6 tháng / 3.000 km");
 const next={...p,...replacementWithPrice(p,"2026-09-30",12000,170000,today,v)};
 assert.equal(next.interval_km,3000);assert.equal(next.interval_months,6);assert.equal(latestPrice(next),170000);assert.deepEqual(previousRepairs(next),[{date:"2026-06-30",km:9000,price:150000}]);assert.equal(maintenanceDue(next,v,today).km,15000);assert.equal(maintenanceDue(next,v,today).date,"2027-03-30");
 const third={...next,...replacementWithPrice(next,"2026-12-01",15000,180000,today,v)};
 assert.equal(latestPrice(third),180000);assert.deepEqual(previousRepairs(third).map(x=>x.price),[150000,170000]);assert.equal(maintenanceDue(third,v,today).km,18000);
});
test("existing prices unknown, zero distinct from blank; reject unsafe inputs",()=>{
 assert.equal(latestPrice(base),null);assert.equal(normalizePrice(""),null);assert.equal(normalizePrice("0"),0);for(const p of [-1,1.5,"a",100000000001])assert.throws(()=>normalizePrice(p));
 const next={...base,...replacementWithPrice(base,"2026-09-30",11000,0,today,v)};assert.equal(latestPrice(next),0);assert.equal(previousRepairs(next)[0].price,null);
});
test("detail correction updates price without adding another repair or losing prior price",()=>{
 const p={...base,...replacementWithPrice(base,"2026-09-30",11000,150000,today,v)};
 const corrected={...p,...planWithPrice({...p,price:175000},today,v,p)};
 assert.equal(latestPrice(corrected),175000);assert.deepEqual(previousRepairs(corrected),previousRepairs(p));assert.equal(corrected.history.length,p.history.length);
});
test("replacements reject backdated, reduced or future odometer and preserve data on cap",()=>{
 assert.throws(()=>replacementWithPrice(base,"2026-05-01",12000,100000,today,v));
 assert.throws(()=>replacementWithPrice(base,"2026-09-30",8000,100000,today,v));
 assert.throws(()=>replacementWithPrice(base,"2026-09-30",91000,100000,today,v));
 const full={...base,history:Array.from({length:499},()=>({date:"2025-01-01",km:1000}))};
 assert.throws(()=>replacementWithPrice(full,"2026-09-30",12000,100000,today,v),/500/);assert.equal(full.history.length,499);
});
