// Routing calculations are deliberately separate from trip/expense persistence.
import {safeMap} from "./core.js";
import {orderedStops,parseCoords} from "./travel-core.js";
export const ROUTE_LIMIT=20;
export const ROUTE_MODES={driving:"Ô tô",walking:"Đi bộ",bicycling:"Xe đạp"};
export const coordinateOK=c=>!!c&&typeof c.lat==="number"&&typeof c.lon==="number"&&Number.isFinite(c.lat)&&Number.isFinite(c.lon)&&Math.abs(c.lat)<=85.05112878&&Math.abs(c.lon)<=180;
export function mapLocation(link){
 if(!link)return null;
 try{
  const u=new URL(safeMap(link));
  if(["maps.app.goo.gl","goo.gl"].includes(u.hostname))return {kind:"short"};
  if(/\/maps\/dir(?:\/|$)/.test(u.pathname)||u.searchParams.has("destination")||u.searchParams.has("origin"))return null;
  for(const key of ["query","q"]){const q=u.searchParams.get(key);if(q){try{const c=parseCoords(q.replace(/^loc:/i,""));if(c)return {kind:"coords",coords:c}}catch{} }}
  // !3d/!4d identifies the chosen pin; @lat,lon denotes the CAMERA, not the pin.
  const decoded=decodeURIComponent(u.pathname);
  const pairs=Array.from(decoded.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g),m=>m[1]+","+m[2]);
  if(new Set(pairs).size===1)return {kind:"coords",coords:parseCoords(pairs[0])};
  if(pairs.length>1)return null;
  const named=decoded.match(/\/maps\/place\/([^/]+)/),q=u.searchParams.get("query")||u.searchParams.get("q")||(named?named[1].replace(/\+/g," "):"");
  if(q&&!/^(?:place_id:|0x|cid:)/i.test(q)&&q.length<=300)return {kind:"query",query:q.trim()};
 }catch{}
 return null
}
export function knownLocation(s){return coordinateOK(s.coords)?{coords:s.coords,source:"Đã lưu"}:mapLocation(s.map)?.kind==="coords"?{coords:mapLocation(s.map).coords,source:"Link Google Maps"}:null}
export function lookupParams(s,destination){
 const named=mapLocation(s.map),query=(named?.kind==="query"?[named.query,s.address||destination]:[s.name,s.address||destination]).filter(Boolean).join(", ").slice(0,500);
 return {link:named?.kind==="short"?s.map:"",query,context:(s.address||destination||"").slice(0,240)}
}
export function routeSignature(stops,destination,mode){return JSON.stringify([mode,destination,stops.map(s=>[s.id,s.date,s.time,s.name,s.address,s.map,s.coords])])}
export const minOf=time=>typeof time==="string"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(time)?Number(time.slice(0,2))*60+Number(time.slice(3)):null;
export function clock(minutes){
 const n=((minutes%1440)+1440)%1440,text=String(Math.floor(n/60)).padStart(2,"0")+":"+String(n%60).padStart(2,"0");
 return minutes<0?text+" (hôm trước)":minutes>=1440?text+" (hôm sau)":text
}
export const travelMinutes=sec=>Math.ceil(sec/60);
export function durationText(seconds){const m=travelMinutes(seconds);return m>=60?Math.floor(m/60)+"h"+(m%60?" "+m%60+"p":""):m+" phút"}
export const kmText=m=>new Intl.NumberFormat("vi-VN",{maximumFractionDigits: m<100000?1:0}).format(m/1000)+" km";
export function scheduleLegs(stops,legs,buffer=10){
 if(legs.length!==Math.max(0,stops.length-1))throw Error("Thiếu chặng đường.");
 buffer=Number(buffer);if(!Number.isInteger(buffer)||buffer<0||buffer>60)throw Error("Thời gian dự phòng 0–60 phút.");
 return legs.map((leg,i)=>{
  if(!leg||!Number.isFinite(leg.seconds)||leg.seconds<0||!Number.isFinite(leg.meters)||leg.meters<0)throw Error("Chặng đường không hợp lệ.");
  const from=stops[i],to=stops[i+1],drive=travelMinutes(leg.seconds),margin=drive?buffer:0,start=minOf(from.time),arrival=minOf(to.time),departure=arrival===null?null:arrival-drive-margin;
  return {...leg,from:from.id,to:to.id,drive,buffer:margin,departure,arrival,available:start===null||departure===null?null:departure-start,conflict:start!==null&&departure!==null&&departure<start,tooEarly:departure!==null&&departure<0}
 })
}
export const lockedStop=(s,t)=>!!s.visited||Number(s.rating)>0||t.expenses.some(e=>e.stopId===s.id);
const metric=(matrix,order)=>order.slice(1).reduce((sum,b,i)=>{const n=matrix[order[i]]?.[b];return Number.isFinite(n)&&n>=0?sum+n:Infinity},0);
export function suggestOrder(matrix,fixed=[]){
 const n=matrix.length;if(n<4||n>ROUTE_LIMIT||matrix.some(row=>!Array.isArray(row)||row.length!==n))return null;
 let order=Array.from({length:n},(_,i)=>i),best=metric(matrix,order),original=best;
 if(!Number.isFinite(best))return null;
 const blocked=new Set([0,n-1,...fixed]);for(let round=0;round<20;round++){
  let improved=null,score=best;
  // Directed matrix, not symmetric; do not move first, last, or locked stops.
  for(let i=1;i<n-2;i++)for(let j=i+1;j<n-1;j++){
   if(order.slice(i,j+1).some(x=>blocked.has(x)))continue;
   const candidate=[...order.slice(0,i),...order.slice(i,j+1).reverse(),...order.slice(j+1)],v=metric(matrix,candidate);
   if(v<score-1){score=v;improved=candidate}
  }
  if(!improved)break;order=improved;best=score
 }
 const savings=original-best;if(savings<300||savings/original<.1)return null;
 return {order,original,optimized:best,savings}
}
// Extra time of passing an intermediate point compared with the direct connection.
export function detourWarnings(matrix){
 if(!Array.isArray(matrix)||matrix.length<3)return [];
 const result=[];for(let i=1;i<matrix.length-1;i++){
  const a=matrix[i-1]?.[i],b=matrix[i]?.[i+1],direct=matrix[i-1]?.[i+1];
  if(![a,b,direct].every(x=>typeof x==="number"&&Number.isFinite(x)&&x>=0))continue;
  const extra=a+b-direct;if(extra>=600&&extra>=direct*.35)result.push({index:i,extra,direct,via:a+b})
 }
 return result.sort((a,b)=>b.extra-a.extra).slice(0,5)
}
export function orderPlan(t,stops,order){
 if(order.length!==stops.length||new Set(order).size!==order.length||order.some(i=>!Number.isInteger(i)||i<0||i>=stops.length)||order[0]!==0||order.at(-1)!==stops.length-1||stops.some(s=>s.date!==stops[0].date))return null;
 const times=stops.map(s=>s.time);
 if(times.some(x=>minOf(x)===null)||new Set(times).size!==times.length)return null;
 const changed=order.map((i,pos)=>({stop:stops[i],time:times[pos]})).filter(c=>c.stop.time!==c.time);
 if(!changed.length||changed.some(c=>lockedStop(c.stop,t)))return null;
 return changed
}
export function applyOrderPlan(t,stops,order){const plan=orderPlan(t,stops,order);if(!plan)throw Error("Không thể đổi giờ tự động; chỉnh từng hoạt động.");const times=new Map(plan.map(c=>[c.stop.id,c.time]));return {...t,stops:t.stops.map(s=>times.has(s.id)?{...s,time:times.get(s.id)}:s)}}
export function dayStops(trip,date){return orderedStops(trip).filter(s=>s.date===date)}
