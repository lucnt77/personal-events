import {validDate,nextDate,addDays,dayDiff} from "./core.js";
export function parseOffsets(text){const s=String(text??"").trim();if(!s)return [];const values=s.split(/[,;\s]+/).map(x=>{if(!/^\d{1,3}$/.test(x)||Number(x)>365)throw Error("Mốc nhắc phải là số ngày từ 0 đến 365.");return Number(x)});const out=[...new Set(values)].sort((a,b)=>b-a);if(out.length>12)throw Error("Tối đa 12 mốc nhắc.");return out}
export function offsets(e){return Array.isArray(e.reminder_offsets)?e.reminder_offsets.filter(n=>Number.isInteger(n)&&n>=0&&n<=365).slice(0,12):e.reminder_days==null?[]:[Number(e.reminder_days)]}
export function reminderTime(e){return /^([01]\d|2[0-3]):[0-5]\d$/.test(e.reminder_time||"")?e.reminder_time:"08:00"}
export function reminderSchedule(events,today,horizon=90){
 const results=[];for(const e of events){for(const offset of offsets(e)){
  const until=addDays(today,horizon),start=addDays(today,offset);let occurrence=nextDate(e,start);
  for(let i=0;i<=horizon&&validDate(occurrence)&&occurrence>=start;i++){
   const date=addDays(occurrence,-offset);if(date>until)break;
   results.push({id:String(e.id)+":"+occurrence+":"+offset+":"+reminderTime(e),date,time:reminderTime(e)});
   const next=nextDate(e,addDays(occurrence,1));if(next<=occurrence)break;occurrence=next;
  }
 }}
 return results.sort((a,b)=>(a.date+a.time).localeCompare(b.date+b.time)||a.id.localeCompare(b.id)).slice(0,3000)
}
