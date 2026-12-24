import {solarToLunar,lunarMonthDate,lunarYearDate} from "./lunar.js";
export const CATEGORIES = {
 birthday:{name:"Sinh nhật",color:"#db8c78",bg:"#fdf0ea"},
 anniversary:{name:"Kỷ niệm",color:"#a18cc6",bg:"#f4effa"},
 family:{name:"Gia đình",color:"#3e9b78",bg:"#e9f6ef"},
 wedding:{name:"Cưới hỏi",color:"#d99eaf",bg:"#faeef2"},
 work:{name:"Công việc",color:"#6488bc",bg:"#edf2fb"},
 personal:{name:"Cá nhân",color:"#d9a454",bg:"#fff5e3"},
 other:{name:"Khác",color:"#8d9e96",bg:"#eff3f0"}
};
export const pad=n=>String(n).padStart(2,"0");
export function dateKey(d=new Date()){return d.getFullYear()+"-"+pad(d.getMonth()+1)+"-"+pad(d.getDate())}
export function fromKey(s){let [y,m,d]=s.split("-").map(Number);return new Date(y,m-1,d)}
export function validDate(s){return /^\d{4}-\d{2}-\d{2}$/.test(s)&&dateKey(fromKey(s))===s}
export function dayDiff(a,b){const [ay,am,ad]=a.split("-").map(Number),[by,bm,bd]=b.split("-").map(Number);return Math.round((Date.UTC(ay,am-1,ad)-Date.UTC(by,bm-1,bd))/86400000)}
export function addDays(s,n){const d=fromKey(s);d.setDate(d.getDate()+n);return dateKey(d)}
export function annualDate(base,y){const [,m,d]=base.split("-").map(Number);const end=new Date(y,m,0).getDate();return y+"-"+pad(m)+"-"+pad(Math.min(d,end))}
// Civil calendar duration, clamping month-end and leap-day anniversaries.
// No approximations based on 365-day years or 30-day months.
export function elapsedCalendar(from,to){
 if(!validDate(from)||!validDate(to)||from>to)return null;
 const [fy,fm,fd]=from.split("-").map(Number),[ty,tm]=to.split("-").map(Number);
 const at=n=>{const total=fy*12+fm-1+n,y=Math.floor(total/12),m=total%12+1;return y+"-"+pad(m)+"-"+pad(Math.min(fd,new Date(y,m,0).getDate()))};
 let months=(ty-fy)*12+tm-fm;
 if(at(months)>to)months--;
 return {years:Math.floor(months/12),months:months%12,days:dayDiff(to,at(months))};
}
export function weddingElapsed(from,to){
 const age=elapsedCalendar(from,to);
 if(!age)return null;
 if(from===to)return "Cưới hôm nay";
 const parts=[age.years?age.years+" năm":"",age.months?age.months+" tháng":"",age.days?age.days+" ngày":""].filter(Boolean);
 return "Đã cưới "+parts.join(" ");
}
export const RELATIONS={friend:"Bạn bè",colleague:"Đồng nghiệp",family:"Gia đình",other:"Khác"};
export const RECURRENCES={none:"Không lặp",daily:"Hằng ngày",monthly:"Hằng tháng",yearly:"Hằng năm"};
export function nextDate(e,today=dateKey()){
 const base=e.event_date;
 if(base>=today||!["daily","monthly","yearly"].includes(e.recurrence))return base;
 if(e.recurrence==="daily")return today;
 if(e.calendar_type==="lunar"){
  const start=solarToLunar(base),now=solarToLunar(today);
  if(!start||!now)return base;
  if(e.recurrence==="monthly"){const d=lunarMonthDate(now.index,start.day);return d&&d>=today?d:lunarMonthDate(now.index+1,start.day)||base}
  const d=lunarYearDate(now.year,start.month,start.day,start.leap);
  return d&&d>=today?d:lunarYearDate(now.year+1,start.month,start.day,start.leap)||base;
 }
 const [y,m]=today.split("-").map(Number);
 if(e.recurrence==="monthly"){
  const day=Number(base.slice(8)),at=(yy,mm)=>yy+"-"+pad(mm)+"-"+pad(Math.min(day,new Date(yy,mm,0).getDate()));
  const current=at(y,m);return current>=today?current:at(m===12?y+1:y,m===12?1:m+1);
 }
 const current=annualDate(base,y);return current>=today?current:annualDate(base,y+1);
}
// Dates include both endpoints. Repeated ranges retain their original
// duration (number of calendar days) even when the next start is lunar.
export function eventDuration(e){return e.category!=="wedding"&&validDate(e.event_end_date||"")&&e.event_end_date>=e.event_date?dayDiff(e.event_end_date,e.event_date)+1:1}
export function occurrenceEnd(e,start){return addDays(start,eventDuration(e)-1)}
export function occurrenceOn(e,key){
 if(key<e.event_date)return null;
 const duration=eventDuration(e);
 if(!["daily","monthly","yearly"].includes(e.recurrence))return key<=occurrenceEnd(e,e.event_date)?e.event_date:null;
 if(e.recurrence==="daily")return key;
 const earliest=addDays(key,1-duration);
 let start=nextDate(e,earliest);
 if(start<earliest||start>key)return null;
 // In overlapping recurring ranges display the most recent active start.
 while(true){const later=nextDate(e,addDays(start,1));if(later<=start||later>key)break;start=later}
 return key<=occurrenceEnd(e,start)?start:null;
}
export function occursOn(e,key){return occurrenceOn(e,key)!==null}
export function eventWindow(e,today=dateKey()){
 const active=occurrenceOn(e,today),start=active||nextDate(e,today),end=occurrenceEnd(e,start);
 const status=active&&eventDuration(e)>1?"ongoing":end<today?"past":"upcoming";
 return {start,end,status,days:dayDiff(start,today),remainingDays:dayDiff(end,today),duration:eventDuration(e)};
}
export function mapLink(location,map){if(map)return safeMap(map);return location?"https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(location):""}
export function safeMap(value){
 if(!value)return "";
 try{const u=new URL(value);if(u.protocol!=="https:"||u.username||u.password||u.port||!["www.google.com","google.com","maps.google.com","maps.app.goo.gl","goo.gl","www.google.com.vn","google.com.vn"].includes(u.hostname))throw 0;
 if(u.hostname==="goo.gl"&&!u.pathname.startsWith("/maps/"))throw 0;
 if(["www.google.com","google.com","www.google.com.vn","google.com.vn"].includes(u.hostname)&&!/^\/maps(?:\/|$)/.test(u.pathname))throw 0;
 return u.href}catch{throw new Error("Nhập liên kết HTTPS của Google Maps hợp lệ.")}
}
export function eventsOn(events,key){return events.filter(e=>occursOn(e,key)).sort((a,b)=>(a.event_time||"").localeCompare(b.event_time||"")||a.title.localeCompare(b.title))}
export function sortEvents(events,today=dateKey(),past=false){return [...events].sort((a,b)=>{let cmp=nextDate(a,today).localeCompare(nextDate(b,today));return (past?-cmp:cmp)||(a.event_time||"").localeCompare(b.event_time||"")||a.title.localeCompare(b.title)})}
export function calendarCells(year,month){const first=new Date(year,month,1);const offset=(first.getDay()+6)%7;first.setDate(1-offset);return Array.from({length:42},(_,i)=>{let d=new Date(first);d.setDate(first.getDate()+i);return {key:dateKey(d),day:d.getDate(),out:d.getMonth()!==month}})}
// Wedding titles are canonicalized on save (and displayed consistently for legacy rows).
export function weddingName(title){
 let name=String(title??"").trim();
 const prefix=/^(?:đám|tiệc)\s+cưới(?:\s*[:–—-]\s*|\s+|$)/iu;
 while(prefix.test(name))name=name.replace(prefix,"").trim();
 return name;
}
export const weddingTitle=title=>"Đám cưới"+(weddingName(title)?" "+weddingName(title):"");
export const eventTitle=e=>e.category==="wedding"?weddingTitle(e.title):e.title;
// A single Maps field accepts a Google Maps link or an address. Preserve an old
// address only when the existing link is unchanged.
export function parseWeddingMap(value,old={}){
 const v=String(value??"").trim();if(!v)return {location:"",map_url:null};
 if(/^(?:[a-z][a-z0-9+.-]*:|www\.|maps\.app\.goo\.gl|maps\.google\.com|goo\.gl\/maps)/i.test(v)){
  const url=safeMap(/^https?:/i.test(v)?v:/^(www\.|maps\.|goo\.)/i.test(v)?"https://"+v:v);
  if(url.length>2048)throw Error("Đường dẫn Google Maps quá dài.");
  return {map_url:url,location:old.map_url&&safeMap(old.map_url)===url?(old.location||""):""};
 }
 if(v.length>160)throw Error("Địa chỉ không quá 160 ký tự.");
 return {location:v,map_url:null};
}
export function weddingSummary(events,year,month,today){
 const yy=String(year),mm=String(month).padStart(2,"0"),zero=()=>({count:0,amount:0,missing:0});
 const annual=zero(),monthly=zero(),byMonth=Array.from({length:12},zero);
 const add=(bucket,e)=>{bucket.count++;if(e.gift_amount==null)bucket.missing++;else bucket.amount+=Number(e.gift_amount)};
 for(const e of events){if(e.category!=="wedding"||e.wedding_attended!==true||!validDate(e.event_date)||e.event_date>today||e.event_date.slice(0,4)!==yy)continue;add(annual,e);add(byMonth[Number(e.event_date.slice(5,7))-1],e);if(e.event_date.slice(5,7)===mm)add(monthly,e)}
 return {annual,monthly,byMonth};
}
export function normalizeEvent(data){
 const s=x=>typeof x==="string"?x.trim():"";
 const cat=s(data.category)||"other",t=cat==="wedding"?weddingTitle(data.title):s(data.title), d=s(data.event_date), time=s(data.event_time), rec=s(data.recurrence)||"none", notes=s(data.notes), location=s(data.location);
 if(!s(data.title)||!t||t.length>120||!validDate(d)||!Object.hasOwn(CATEGORIES,cat)||!Object.hasOwn(RECURRENCES,rec)||notes.length>2000||location.length>160|| (time&&!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))) throw new Error("Sự kiện có thông tin không hợp lệ.");
 const calendar_type=s(data.calendar_type)||"solar";
 if(!["solar","lunar"].includes(calendar_type))throw new Error("Loại lịch không hợp lệ.");
 const l=calendar_type==="lunar"?solarToLunar(d):null;
 if(calendar_type==="lunar"&&!l)throw new Error("Lịch âm chỉ hỗ trợ năm dương 1900–2100.");
 const wedding=cat==="wedding",rawEnd=s(data.event_end_date);
 if(!wedding&&rawEnd&&(!validDate(rawEnd)||rawEnd<d||rawEnd>"2100-12-31"))throw new Error("Ngày kết thúc phải hợp lệ và không trước ngày bắt đầu (tối đa 31/12/2100).");
 const event_end_date=!wedding&&rawEnd&&rawEnd!==d?rawEnd:null;
 const relation=wedding?(s(data.wedding_relation)||"other"):null;
 if(wedding&&!Object.hasOwn(RELATIONS,relation))throw new Error("Nhóm quan hệ không hợp lệ.");
 const gift=wedding&&data.gift_amount!==null&&data.gift_amount!==undefined&&data.gift_amount!==""?Number(data.gift_amount):null;
 if(gift!==null&&(!Number.isSafeInteger(gift)||gift<0||gift>999999999999))throw new Error("Tiền mừng phải là số nguyên không âm, tối đa 999.999.999.999 ₫.");
 const map_url=wedding?safeMap(s(data.map_url)):"";
 if(map_url.length>2048)throw new Error("Đường dẫn Google Maps quá dài.");
 const invitation_path=wedding?s(data.invitation_path):"";
 if(invitation_path&&!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(invitation_path))throw new Error("Đường dẫn thiệp không hợp lệ.");
 const reminder_days=data.reminder_days===null||data.reminder_days===undefined||data.reminder_days===""?null:Number(data.reminder_days);
 if(reminder_days!==null&&(!Number.isInteger(reminder_days)||reminder_days<0||reminder_days>365))throw new Error("Số ngày nhắc trước từ 0 đến 365.");
 return {wedding_attended:wedding&&data.wedding_attended===true,reminder_days,title:t,event_date:d,event_end_date,event_time:time?time.slice(0,5):null,category:cat,recurrence:rec,location,notes,calendar_type,lunar_year:l?.year??null,lunar_month:l?.month??null,lunar_day:l?.day??null,lunar_leap:l?.leap??false,wedding_relation:relation,gift_amount:gift,map_url:map_url||null,invitation_path:invitation_path||null};
}
export function seedDemo(today=dateKey()){let offset=n=>addDays(today,n);return [
 {title:"Sinh nhật mẹ",event_date:offset(3),event_time:"18:00",category:"birthday",recurrence:"yearly",location:"Nhà",notes:"Chuẩn bị bánh và hoa."},
 {title:"Hẹn cà phê cùng bạn",event_date:offset(5),event_time:"09:00",category:"personal",recurrence:"none",location:"Quán cà phê",notes:""},
 {title:"Họp nhóm cuối năm",event_date:offset(7),event_time:"14:30",category:"work",recurrence:"none",location:"Văn phòng",notes:""},
 {title:"Kỷ niệm ngày quen nhau",event_date:offset(12),event_time:null,category:"anniversary",recurrence:"yearly",location:"",notes:""},
 {title:"Tiệc cưới bạn thân",event_date:offset(18),event_time:"17:30",category:"wedding",recurrence:"none",location:"",notes:""},
 {title:"Bữa cơm gia đình",event_date:offset(-4),event_time:"19:00",category:"family",recurrence:"none",location:"Nhà",notes:""}
 ].map(e=>({...e,id:crypto.randomUUID()}))}
export function escapeHTML(s){return String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;"}[c]))}

// Remind for the nearest occurrence only, including the event day.
export function dueReminders(events,today){return events.map(event=>({event,date:nextDate(event,today),days:dayDiff(nextDate(event,today),today)})).filter(x=>x.event.reminder_days!=null&&x.days>=0&&x.days<=Number(x.event.reminder_days)).sort((a,b)=>a.date.localeCompare(b.date));}
export function orderedEvents(events,today,status="all"){
 const groups={ongoing:[],upcoming:[],past:[]};
 for(const event of events){const w=eventWindow(event,today);groups[w.status].push({event,w})}
 const tie=(a,b)=>(a.event.event_time||"").localeCompare(b.event.event_time||"")||String(a.event.title||"").localeCompare(String(b.event.title||""));
 groups.ongoing.sort((a,b)=>a.w.end.localeCompare(b.w.end)||a.w.start.localeCompare(b.w.start)||tie(a,b));
 groups.upcoming.sort((a,b)=>a.w.start.localeCompare(b.w.start)||tie(a,b));
 groups.past.sort((a,b)=>b.w.end.localeCompare(a.w.end)||tie(a,b));
 return (status==="all"?[...groups.ongoing,...groups.upcoming,...groups.past]:status==="upcoming"?[...groups.ongoing,...groups.upcoming]:(groups[status]||[])).map(x=>x.event);
}
