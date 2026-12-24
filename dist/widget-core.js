// The widget receives an explicitly allowlisted, short-lived summary, never
// a Supabase session, note, password, wedding gift, plate or invitation photo.
import {addDays,eventWindow,eventTitle,dueReminders,dayDiff,validDate} from "./core.js";
import {lunarLabel} from "./lunar.js";
import {activePartPlans,maintenanceDue,compactDueLabels} from "./maintenance-core.js";
export const WIDGET_DAYS=31;
const clean=(s,n=100)=>String(s??"").slice(0,n).replace(/[\r\n\t]/g," ");
const id=s=>/^[a-zA-Z0-9_-]{1,64}$/.test(String(s??""))?String(s):"";
const rank=w=>w.status==="ongoing"?0:1;
export function eventWidgetSnapshot(rows,today,{hideNames=false,reminders=false}={}){
 if(!validDate(today))throw Error("Ngày widget không hợp lệ");
 const days={};
 for(let i=0;i<WIDGET_DAYS;i++){
  const date=addDays(today,i),up=[];
  for(const e of rows){if(!validDate(e.event_date)||!id(e.id))continue;const w=eventWindow(e,date);if(w.status!=="past")up.push({e,w});}
  up.sort((a,b)=>rank(a.w)-rank(b.w)||(a.w.status==="ongoing"?a.w.end.localeCompare(b.w.end):a.w.start.localeCompare(b.w.start))||String(a.e.event_time||"").localeCompare(String(b.e.event_time||"")));
  const title=e=>hideNames?"Sự kiện cá nhân":clean(eventTitle(e));
  days[date]={lunar:lunarLabel(date),events:up.slice(0,4).map(({e,w})=>({id:id(e.id),title:title(e),start:w.start,end:w.end,days:w.days,remaining:w.remainingDays,status:w.status,time:clean(e.event_time,5)})),reminders:reminders?dueReminders(rows.filter(e=>validDate(e.event_date)&&id(e.id)),date).slice(0,20).map(x=>({id:id(x.event.id),title:title(x.event),date:x.date,days:x.days})):[]};
 }
 return {asOf:today,days};
}
export function vehicleWidgetSnapshot(vehicles,plans,today,{hideNames=false}={}){
 if(!validDate(today))throw Error("Ngày widget không hợp lệ");
 const days={},pairs=activePartPlans(plans).map(p=>({p,v:vehicles.find(v=>v.id===p.vehicle_id)})).filter(({p,v})=>v&&id(p.id));
 for(let i=0;i<WIDGET_DAYS;i++){
  const date=addDays(today,i);
  const all=pairs.map(({p,v})=>({p,v,d:maintenanceDue(p,v,date)})).filter(x=>x.d.rank<4).sort((a,b)=>a.d.rank-b.d.rank||(a.d.remainingDays??1e9)-(b.d.remainingDays??1e9)||(a.d.remainingKm??1e9)-(b.d.remainingKm??1e9));
  days[date]={overdue:all.filter(x=>x.d.rank<2).length,soon:all.filter(x=>x.d.rank===2).length,parts:all.slice(0,4).map(({p,v,d})=>({id:id(p.id),title:hideNames?"Phụ tùng":clean(p.part),vehicle:hideNames?"Xe cá nhân":clean(v.name,60),status:d.status,detail:compactDueLabels(d).map(x=>x.text).join(" · ")}))};
 }
 return {asOf:today,days};
}
