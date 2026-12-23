import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {normalizeEvent,eventDuration,eventWindow,occursOn,eventsOn,orderedEvents,dueReminders,occurrenceOn,occurrenceEnd} from "../dist/core.js";
import {Cloud} from "../dist/cloud.js";
const e=normalizeEvent({title:"Về quê ăn Tết",category:"family",event_date:"2027-02-04",event_end_date:"2027-02-10",reminder_days:5});
test("range includes both endpoints, covers every day and is ongoing until the last day",()=>{
 assert.equal(eventDuration(e),7);
 assert.equal(occursOn(e,"2027-02-03"),false);
 for(const day of ["04","05","06","07","08","09","10"])assert.equal(eventsOn([e],"2027-02-"+day).length,1);
 assert.equal(occursOn(e,"2027-02-11"),false);
 assert.deepEqual(eventWindow(e,"2027-02-07"),{start:"2027-02-04",end:"2027-02-10",status:"ongoing",days:-3,remainingDays:3,duration:7});
 assert.equal(eventWindow(e,"2027-02-10").status,"ongoing");
 assert.equal(eventWindow(e,"2027-02-11").status,"past");
});
test("reminders count from occurrence start, stop after start not at end",()=>{
 assert.equal(dueReminders([e],"2027-01-29").length,0);
 assert.equal(dueReminders([e],"2027-01-30")[0].days,5);
 assert.equal(dueReminders([e],"2027-02-04")[0].days,0);
 assert.equal(dueReminders([e],"2027-02-05").length,0);
});
test("single-day compatibility and invalid ranges",()=>{
 assert.equal(normalizeEvent({...e,event_end_date:null}).event_end_date,null);
 assert.equal(normalizeEvent({...e,event_end_date:e.event_date}).event_end_date,null);
 assert.equal(normalizeEvent({...e,category:"wedding"}).event_end_date,null);
 assert.throws(()=>normalizeEvent({...e,event_end_date:"2027-02-03"}));
 assert.throws(()=>normalizeEvent({...e,event_end_date:"2027-02-31"}));
 assert.equal(eventWindow({...e,event_end_date:null},"2027-02-04").status,"upcoming");
});
test("monthly, yearly and lunar intervals retain day count and remap start",()=>{
 const monthly=normalizeEvent({...e,event_date:"2026-01-30",event_end_date:"2026-02-02",recurrence:"monthly"});
 assert.equal(occurrenceOn(monthly,"2026-03-02"),"2026-02-28");
 assert.equal(occurrenceEnd(monthly,"2026-02-28"),"2026-03-03");
 const yearly=normalizeEvent({...monthly,event_date:"2024-02-29",event_end_date:"2024-03-02",recurrence:"yearly"});
 assert.equal(occurrenceOn(yearly,"2025-03-01"),"2025-02-28");
 const lunar=normalizeEvent({...e,event_date:"2025-01-29",event_end_date:"2025-02-02",calendar_type:"lunar",recurrence:"yearly"});
 assert.equal(occurrenceOn(lunar,"2026-02-19"),"2026-02-17");
 assert.equal(occurrenceEnd(lunar,"2026-02-17"),"2026-02-21");
 assert.equal(dueReminders([lunar],"2026-02-12")[0].date,"2026-02-17");
 assert.equal(dueReminders([lunar],"2026-02-18").length,0);
});
test("overlapping daily ranges use latest start, timeline puts ongoing first and past by end",()=>{
 const daily={...e,recurrence:"daily"};
 assert.equal(occurrenceOn(daily,"2027-02-09"),"2027-02-09");
 const past={...e,title:"cũ",event_date:"2027-01-01",event_end_date:"2027-01-08"};
 const future={...e,title:"sau",event_date:"2027-03-01",event_end_date:null};
 assert.deepEqual(orderedEvents([past,future,e],"2027-02-06").map(x=>x.title),[e.title,"sau","cũ"]);
 assert.equal(orderedEvents([past,future,e],"2027-02-06","ongoing").length,1);
});
test("old schema single-day remains writable; multi-day is rejected safely until migration",async()=>{
 const storage={getItem:()=>null,setItem(){},removeItem(){}};const c=new Cloud({defaultConfig:null,local:storage,session:storage});
 assert.deepEqual(c.eventPayload({title:"x",event_end_date:null}),{title:"x"});
 assert.throws(()=>c.eventPayload(e),/migration-v3.8/);
 c.request=async()=>{throw Error("column event_end_date does not exist")};
 assert.equal(await c.checkRangeSchema(),false);
 c.request=async()=>[];
 assert.equal(await c.checkRangeSchema(),true);
 assert.equal(c.eventPayload(e).event_end_date,e.event_end_date);
 assert.deepEqual(c.eventPayload({event_end_date:null}),{event_end_date:null});
});
test("PWA manifest uses relative scope and valid PNG dimensions",()=>{
 const manifest=JSON.parse(readFileSync(new URL("../dist/manifest.webmanifest",import.meta.url)));
 assert.equal(manifest.display,"standalone");assert.equal(manifest.scope,"./");assert.equal(manifest.start_url,"./");
 for(const icon of manifest.icons){const png=readFileSync(new URL("../dist/"+icon.src,import.meta.url));assert.equal(png.readUInt32BE(16),Number(icon.sizes.split("x")[0]));assert.equal(png.readUInt32BE(20),Number(icon.sizes.split("x")[1]));}
});
