import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {googlePoint,googlePlan,googleSearch} from "../dist/travel-google-core.js";
const stop=(i,fields={})=>({id:"s"+i,name:"Điểm "+i,date:"2026-12-30",time:String(i).padStart(2,"0")+":00",address:"",map:"",coords:null,...fields});
const trip=(stops)=>({destination:"Đà Lạt",stops});
const params=u=>new URL(u).searchParams;
test("selected stops only, sorted by date/time, not check order; no mutation",()=>{
 const t=trip([stop(3),stop(1),stop(2),stop(0,{date:"2026-12-31"})]),before=JSON.stringify(t);
 const plan=googlePlan(t,["s3","s1","s0","unknown","s1"],"two-wheeler");
 assert.deepEqual(plan.points.map(x=>x.id),["s1","s3","s0"]);
 const p=params(plan.combined);
 assert.equal(p.get("origin"),"Điểm 1, Đà Lạt");assert.equal(p.get("waypoints"),"Điểm 3, Đà Lạt");assert.equal(p.get("destination"),"Điểm 0, Đà Lạt");assert.equal(p.get("travelmode"),"two-wheeler");assert.equal(p.get("api"),"1");assert.equal(JSON.stringify(t),before)
});
test("single point opens original safe Maps link; unsafe link cannot escape",()=>{
 const s=stop(1,{map:"https://maps.app.goo.gl/abc"});
 assert.equal(googlePlan(trip([s]),["s1"]).combined,s.map);
 const unsafe=googlePoint(stop(2,{map:"https://evil.example/maps/place/hack"}),"Đà Lạt");
 assert.equal(new URL(googleSearch(unsafe)).hostname,"www.google.com");
 assert.equal(params(googleSearch(unsafe)).get("query"),"Điểm 2, Đà Lạt")
});
test("pin, not viewport coordinates, and stored coordinates prioritized; no literal short link as waypoint",()=>{
 const s=stop(1,{map:"https://www.google.com/maps/place/Test/@10,108,12z/data=!3d11.5!4d109.2"});
 assert.equal(googlePoint(s).query,"11.5,109.2");assert.equal(googlePoint({...s,coords:{lat:12,lon:13}}).query,"12,13");
 assert.equal(googlePoint({...s,map:"https://www.google.com/maps/place/Test/@10,108,12z"},"Đà Lạt").query,"Test, Đà Lạt");
 const p=googlePoint(stop(2,{map:"https://maps.app.goo.gl/abc",address:"123 ABC, Đà Lạt"}),"Đà Lạt");
 assert.equal(p.query,"Điểm 2, 123 ABC, Đà Lạt");assert.equal(p.exact,false);
});
test("route delimiters escaped, mode falls back, query links preserved",()=>{
 const s=stop(1,{name:"X | Y & Z",address:"Đà Lạt"});
 const p=params(googlePlan(trip([stop(0),s,stop(2)]),["s0","s1","s2"],"unknown").combined);
 assert.equal(p.get("waypoints"),"X Y & Z, Đà Lạt");assert.equal(p.get("travelmode"),"driving")
});
test("split >11 into overlapping 5-place legs, preserving each segment",()=>{
 const stops=Array.from({length:15},(_,i)=>stop(i));
 const plan=googlePlan(trip(stops),stops.map(s=>s.id));
 assert.equal(plan.combined,null);assert.deepEqual(plan.legs.map(x=>[x.from,x.to]),[[0,4],[4,8],[8,12],[12,14]]);
 for(const l of plan.legs){assert.ok(l.url.length<=2048);assert.equal(params(l.url).get("origin"),plan.points[l.from].query);assert.equal(params(l.url).get("destination"),plan.points[l.to].query)}
});
test("6 points has combined and mobile-safe alternative; long URLs split or report null",()=>{
 const stops=Array.from({length:6},(_,i)=>stop(i));const plan=googlePlan(trip(stops),stops.map(s=>s.id));
 assert.ok(plan.combined);assert.equal(plan.legs.length,2);
 const long=stops.map((s,i)=>({...s,name:"ế".repeat(65)+i,address:"ố".repeat(40)+i}));
 const p=googlePlan(trip(long),long.map(s=>s.id));assert.equal(p.combined,null);assert.equal(p.legs[0].from,0);assert.equal(p.legs.at(-1).to,5);
 assert.ok(p.legs.every(l=>!l.url||l.url.length<=2048));
 const huge=long.map(s=>({...s,address:"ế".repeat(360)}));assert.ok(googlePlan(trip(huge),huge.map(s=>s.id)).legs.every(l=>l.url===null))
});
test("place IDs and shortlist only when complete",()=>{
 const stops=[stop(0),stop(1),stop(2)].map((s,i)=>({...s,map:"https://www.google.com/maps/search/?api=1&query=Place+"+i+"&query_place_id=ChIJ1234567890"+i}));
 const p=googlePlan(trip(stops),stops.map(s=>s.id));
 assert.equal(params(p.combined).get("origin_place_id"),"ChIJ12345678900");assert.equal(params(p.combined).get("waypoint_place_ids"),"ChIJ12345678901");
 assert.equal(params(p.shortlist).get("place_ids"),"ChIJ12345678900,ChIJ12345678901,ChIJ12345678902");
 assert.equal(googlePlan(trip([stops[0],stop(1)]),["s0","s1"]).shortlist,null)
});
test("none selected; read-only integration and offline asset list",()=>{
 assert.deepEqual(googlePlan(trip([stop(1)]),[]),{points:[],combined:null,legs:[],shortlist:null});
 const read=p=>readFileSync(new URL("../"+p,import.meta.url),"utf8");
 assert.ok(Number(read("android/app/build.gradle").match(/versionCode (\d+)/)[1])>=4500);
 for(const f of ["travel-google-core.js","travel-google-ui.js"])assert.ok(read("dist/reminder-sw.js").includes(f));
 assert.match(read("dist/travel.js"),/openGooglePicker\(root/);
 assert.match(read("dist/travel-google-ui.js"),/nativeWidget\(\)\?"_self":"_blank"/)
});
