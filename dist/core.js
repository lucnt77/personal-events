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
export function nextDate(event,today=dateKey()){
 if(event.recurrence!=="yearly") return event.event_date;
 const y=fromKey(today).getFullYear(),baseY=fromKey(event.event_date).getFullYear();
 if(event.event_date>=today)return event.event_date;
 const current=annualDate(event.event_date,Math.max(y,baseY));return current>=today?current:annualDate(event.event_date,y+1);
}
export function occursOn(e,key){if(e.recurrence!=="yearly")return e.event_date===key;return key>=e.event_date&&annualDate(e.event_date,fromKey(key).getFullYear())===key}
export function eventsOn(events,key){return events.filter(e=>occursOn(e,key)).sort((a,b)=>(a.event_time||"").localeCompare(b.event_time||"")||a.title.localeCompare(b.title))}
export function sortEvents(events,today=dateKey(),past=false){return [...events].sort((a,b)=>{let cmp=nextDate(a,today).localeCompare(nextDate(b,today));return (past?-cmp:cmp)||(a.event_time||"").localeCompare(b.event_time||"")||a.title.localeCompare(b.title)})}
export function calendarCells(year,month){const first=new Date(year,month,1);const offset=(first.getDay()+6)%7;first.setDate(1-offset);return Array.from({length:42},(_,i)=>{let d=new Date(first);d.setDate(first.getDate()+i);return {key:dateKey(d),day:d.getDate(),out:d.getMonth()!==month}})}
export function normalizeEvent(data){
 const s=x=>typeof x==="string"?x.trim():"";
 const t=s(data.title), d=s(data.event_date), time=s(data.event_time), cat=s(data.category)||"other", rec=s(data.recurrence)||"none", notes=s(data.notes), location=s(data.location);
 if(!t||t.length>120||!validDate(d)||!Object.hasOwn(CATEGORIES,cat)||!["none","yearly"].includes(rec)||notes.length>2000||location.length>160|| (time&&!/^([01]\d|2[0-3]):[0-5]\d(?::[0-5]\d)?$/.test(time))) throw new Error("Sự kiện có thông tin không hợp lệ.");
 return {title:t,event_date:d,event_time:time?time.slice(0,5):null,category:cat,recurrence:rec,location,notes};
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
