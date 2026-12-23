import {test} from "node:test";
import assert from "node:assert/strict";
import {weddingName,weddingTitle,eventTitle,normalizeEvent,parseWeddingMap,weddingSummary} from "../dist/core.js";
test("Wedding prefix canonicalizes new and legacy titles",()=>{
 for(const title of ["Lan", "Đám cưới Lan", "đám cưới: Lan", "Đám cưới Đám cưới Lan", "Tiệc cưới Lan"]){
  assert.equal(weddingName(title),"Lan");
  assert.equal(weddingTitle(title),"Đám cưới Lan");
  assert.equal(normalizeEvent({title,category:"wedding",event_date:"2026-12-01"}).title,"Đám cưới Lan")
 }
 assert.equal(eventTitle({category:"birthday",title:"Lan"}),"Lan");
 assert.equal(normalizeEvent({title:"A",category:"birthday",event_date:"2026-12-01",wedding_attended:true}).wedding_attended,false);
 assert.equal(normalizeEvent({title:"Đám cưới",category:"wedding",event_date:"2026-12-01"}).wedding_attended,false);
});
test("Wedding Maps accepts address or Google Maps URL and preserves old address for unchanged URL",()=>{
 const url="https://maps.app.goo.gl/abc";
 assert.deepEqual(parseWeddingMap(url),{location:"",map_url:url});
 assert.deepEqual(parseWeddingMap("maps.app.goo.gl/abc"),{location:"",map_url:url});
 assert.deepEqual(parseWeddingMap(url,{map_url:url,location:"Nhà hàng A"}),{location:"Nhà hàng A",map_url:url});
 assert.deepEqual(parseWeddingMap("Nhà hàng A"),{location:"Nhà hàng A",map_url:null});
 assert.deepEqual(parseWeddingMap(""),{location:"",map_url:null});
 assert.throws(()=>parseWeddingMap("https://evil.test/maps"));
});
test("Wedding report includes only confirmed attended, excludes future, counts missing and zero",()=>{
 const e=(event_date,gift_amount,wedding_attended=true,category="wedding")=>({event_date,gift_amount,wedding_attended,category});
 const rows=[e("2026-01-01",500000),e("2026-12-01",1000000),e("2026-12-02",null),e("2026-12-03",0),e("2026-12-04",600000,false),e("2026-12-30",700000),e("2025-12-01",300000),e("2026-12-02",900000,true,"birthday")];
 const report=weddingSummary(rows,2026,12,"2026-12-23");
 assert.deepEqual(report.annual,{count:4,amount:1500000,missing:1});
 assert.deepEqual(report.monthly,{count:3,amount:1000000,missing:1});
 assert.deepEqual(report.byMonth[0],{count:1,amount:500000,missing:0});
 assert.deepEqual(report.byMonth[5],{count:0,amount:0,missing:0});
});
