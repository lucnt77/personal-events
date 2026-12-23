import {test} from "node:test";
import assert from "node:assert/strict";
import {solarToLunar,lunarToSolar,lunarMonths} from "../dist/lunar.js";
import {nextDate,occursOn,normalizeEvent,mapLink} from "../dist/core.js";
import {Cloud} from "../dist/cloud.js";
test("Vietnamese lunar calendar: Tet, leap month and timezone",()=>{
 for(const [key,y,m,d,leap] of [["2024-02-10",2024,1,1,false],["2025-01-29",2025,1,1,false],["2026-02-17",2026,1,1,false],["2027-02-06",2027,1,1,false],["2023-03-22",2023,2,1,true],["2025-07-25",2025,6,1,true],["2007-02-17",2007,1,1,false]]){
 const l=solarToLunar(key);assert.deepEqual([l.year,l.month,l.day,l.leap],[y,m,d,leap]);assert.equal(lunarToSolar(y,m,d,leap),key)}
 assert.equal(lunarToSolar(2025,6,30,true),null);
 assert.equal(lunarMonths(2025).length,13);assert.equal(lunarMonths(2026).length,12);
});
test("daily and monthly Gregorian recurrence without drift",()=>{
 const e={event_date:"2024-01-31",recurrence:"monthly"};
 assert.equal(nextDate(e,"2024-02-01"),"2024-02-29");assert.equal(nextDate(e,"2024-03-01"),"2024-03-31");assert.equal(occursOn(e,"2024-03-30"),false);
 assert.equal(nextDate({...e,recurrence:"daily"},"2024-05-09"),"2024-05-09");assert.equal(occursOn({...e,recurrence:"daily"},"2024-01-01"),false);
});
test("lunar yearly and monthly recurrence, leap-month fallback",()=>{
 const e={event_date:"2025-01-29",calendar_type:"lunar",recurrence:"yearly"};
 assert.equal(nextDate(e,"2025-01-30"),"2026-02-17");assert.equal(nextDate(e,"2026-02-18"),"2027-02-06");
 const leap={event_date:"2025-07-25",calendar_type:"lunar",recurrence:"yearly"};assert.equal(nextDate(leap,"2026-01-01"),lunarToSolar(2026,6,1,false));
 const monthly={event_date:"2025-06-25",calendar_type:"lunar",recurrence:"monthly"};assert.equal(nextDate(monthly,"2025-06-26"),"2025-07-25");
});
test("legacy event and wedding field validation",()=>{
 const e={title:"Đám cưới",event_date:"2025-07-25",category:"wedding",calendar_type:"lunar",wedding_relation:"colleague",gift_amount:500000,map_url:"https://maps.app.goo.gl/ABC"};
 let normalized=normalizeEvent(e);assert.equal(normalized.lunar_leap,true);assert.equal(normalized.gift_amount,500000);assert.equal(normalized.lunar_day,1);
 assert.equal(normalizeEvent({...e,calendar_type:undefined}).calendar_type,"solar");
 assert.equal(normalizeEvent({...e,gift_amount:""}).gift_amount,null);assert.equal(normalizeEvent({...e,gift_amount:0}).gift_amount,0);
 assert.throws(()=>normalizeEvent({...e,gift_amount:-1}));assert.throws(()=>normalizeEvent({...e,map_url:"https://evil.example/maps"}));
 assert.equal(mapLink("Nhà hàng A"),"https://www.google.com/maps/search/?api=1&query=Nh%C3%A0%20h%C3%A0ng%20A");
});
test("private invitation path cannot target another account",()=>{
 const store={getItem:()=>null,setItem(){},removeItem(){}};
 const c=new Cloud({defaultConfig:null,local:store,session:store});c.session={user:{id:"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa"}};
 const name="bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb.jpg";
 assert.equal(c.invitationPath(c.user.id+"/"+name),c.user.id+"/"+name);
 assert.throws(()=>c.invitationPath("cccccccc-cccc-cccc-cccc-cccccccccccc/"+name));assert.throws(()=>c.invitationPath(c.user.id+"/../"+name));
});
