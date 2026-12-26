import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,existsSync} from "node:fs";
import {itineraryIndex,defaultTripDay,validTripDay,tripCardStats} from "../dist/travel-view-core.js";
import {googlePoints,googlePlanFromPoints,mapLocation} from "../dist/travel-google-core.js";
import {expenseSummary} from "../dist/travel-core.js";
const t=()=>({name:"Du lịch",destination:"Đà Lạt",start:"2026-12-30",end:"2027-01-02",members:[{id:"a",name:"An"}],budget:1000,
 stops:[{id:"c",date:"2027-01-01",time:"10:00",name:"C",visited:false},{id:"b",date:"2026-12-30",time:"08:00",name:"B",visited:true},{id:"a",date:"2026-12-30",time:"07:00",name:"A",visited:false}],
 expenses:[{id:"1",amount:100,stopId:"a",payer:"a",shares:[{memberId:"a",amount:100}],category:"food"},{id:"2",amount:200,stopId:"a",payer:"a",shares:[{memberId:"a",amount:200}],category:"food"},{id:"3",amount:50,stopId:null,payer:"a",shares:[{memberId:"a",amount:50}],category:"food"}],transfers:[],checklist:[]});
test("default day and all-days choice; preserve valid current filter",()=>{
 const trip=t(),d=itineraryIndex(trip).dates;
 assert.deepEqual(d,["2026-12-30","2027-01-01"]);
 assert.equal(defaultTripDay(trip,"2026-12-27",d),"2026-12-30");
 assert.equal(defaultTripDay(trip,"2026-12-31",d),"2027-01-01");
 assert.equal(defaultTripDay(trip,"2027-01-02",d),"2027-01-01");
 assert.equal(defaultTripDay(trip,"2027-01-03",d),"2026-12-30");
 assert.equal(validTripDay(trip,"all","2026-12-27",d),"all");
 assert.equal(validTripDay(trip,"2026-12-31","2026-12-27",d),"2026-12-30");
 assert.equal(validTripDay(trip,"2027-01-01","2026-12-27",d),"2027-01-01");
 assert.equal(defaultTripDay({...trip,stops:[]},"2026-12-27"),"all")
});
test("index groups ordered records and money without altering data",()=>{
 const trip=t(),before=JSON.stringify(trip),ix=itineraryIndex(trip);
 assert.deepEqual(ix.groups.get("2026-12-30").map(s=>s.id),["a","b"]);
 assert.equal(ix.expenses.get("a").total,300);assert.equal(ix.expenses.get("a").items.length,2);
 assert.equal(ix.expenses.has(null),false);assert.equal(ix.stops.get("b").visited,true);
 assert.deepEqual(tripCardStats(trip),{total:350,visited:1});
 assert.equal(tripCardStats(trip).total,expenseSummary(trip).total);
 assert.equal(JSON.stringify(trip),before)
});
test("large itinerary indexing preserves all 200 activities and 500 expenses",()=>{
 const trip=t();trip.stops=Array.from({length:200},(_,i)=>({...trip.stops[0],id:String(i)}));trip.expenses=Array.from({length:500},(_,i)=>({...trip.expenses[0],id:"e"+i,stopId:String(i%200),amount:i+1}));const ix=itineraryIndex(trip);
 assert.equal(ix.stops.size,200);assert.equal(ix.groups.get("2027-01-01").length,200);
 assert.equal([...ix.expenses.values()].reduce((a,b)=>a+b.items.length,0),500);
 assert.equal([...ix.expenses.values()].reduce((a,b)=>a+b.total,0),tripCardStats(trip).total)
});
test("precomputed Google point selection is read-only and chronological",()=>{
 const trip=t(),points=googlePoints(trip),before=JSON.stringify(points);
 assert.deepEqual(googlePlanFromPoints(points,["c","a"]).points.map(p=>p.id),["a","c"]);assert.equal(JSON.stringify(points),before);
 assert.equal(mapLocation("https://www.google.com/maps/place/Test/@11,108,17z/data=!3d11.94!4d108.45").coords.lat,11.94);
 assert.equal(mapLocation("https://www.google.com/maps/place/Test/data=!3d11.94!4d108.45!3d11.95!4d108.45"),null);
 assert.equal(mapLocation("https://maps.app.goo.gl/abc").kind,"short");assert.equal(mapLocation("https://www.google.com/maps/dir/Test/Test/data=!3d11.94!4d108.45"),null)
});
test("v4.6 removes the entire map engine, keeps Google-only code, and lazy loads travel and import/AI",()=>{
 const path=p=>new URL("../"+p,import.meta.url),read=p=>readFileSync(path(p),"utf8");
 const app=read("dist/app.js"),ui=read("dist/travel.js"),sw=read("dist/reminder-sw.js");
 assert.match(app,/import\("\.\/travel\.js"\)/);assert.doesNotMatch(app,/^import .*from "\.\/travel\.js"/m);
 for(const file of ["travel-ai-core","travel-ai","travel-import-ui"]){assert.ok(ui.includes('import("./'+file+'.js")'));assert.doesNotMatch(ui,new RegExp('^import .*from "\\./'+file+'\\.js"','m'))}
 for(const file of ["travel-map.js","travel-route-api.js","travel-route-core.js","travel-route-ui.js"]){assert.equal(existsSync(path("dist/"+file)),false);assert.ok(!sw.includes(file))}
 assert.equal(existsSync(path("supabase/functions/travel-route/index.ts")),false);
 assert.doesNotMatch(ui,/route-day|tripRoutePlanner|mountRoutePlanner|routeCache|routeRequest/);
 assert.match(ui,/openGooglePicker\(root/);assert.match(ui,/trip-compact-extra" hidden><\/div>/);
 for(const file of ["travel-view-core.js","travel-google-core.js","travel-google-ui.js","travel-ai-core.js","travel-import-ui.js"])assert.ok(sw.includes(file));
 assert.match(read("android/app/build.gradle"),/versionCode 4600/);assert.match(read("android/app/build.gradle"),/applicationId 'vn.sosukien.mobile'/)
});
