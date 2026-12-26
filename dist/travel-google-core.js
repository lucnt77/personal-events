// Google Maps URL generation is local, read-only and independent of the routing API.
import {safeMap} from "./core.js";
import {orderedStops,parseCoords} from "./travel-core.js";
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

export const GOOGLE_MODES={driving:"Ô tô", "two-wheeler":"Xe máy", walking:"Đi bộ", bicycling:"Xe đạp",transit:"Phương tiện công cộng"};
const MAX_URL=2048;
const BASE="https://www.google.com/maps/";
const clean=v=>String(v??"").replace(/[|\r\n]+/g," ").replace(/\s+/g," ").trim();
const normalized=v=>clean(v).normalize("NFC").toLocaleLowerCase("vi");
function joinParts(...parts){const out=[];for(const raw of parts){const p=clean(raw);if(p&&!out.some(v=>normalized(v).includes(normalized(p))))out.push(p)}return out.join(", ")}
function placeId(s){return typeof s==="string"&&/^[A-Za-z0-9_-]{10,256}$/.test(s)?s:""}
function singleMap(s){try{const u=new URL(safeMap(s.map));if(/\/maps\/dir(?:\/|$)/.test(u.pathname)||u.searchParams.has("destination")||u.searchParams.has("origin")||u.searchParams.has("map_action"))return null;return u}catch{return null}}
export function googlePoint(s,destination=""){
 const u=singleMap(s),parsed=u?mapLocation(u.href):null;
 const coords=coordinateOK(s.coords)?s.coords:parsed?.kind==="coords"&&coordinateOK(parsed.coords)?parsed.coords:null;
 const nameQuery=joinParts(parsed?.kind==="query"?parsed.query:s.name,s.address,destination);
 const id=placeId(u?.searchParams.get("query_place_id"))||placeId((u?.searchParams.get("q")||u?.searchParams.get("query")||"").match(/^place_id:(.+)$/i)?.[1]);
 // A Maps place ID is exact; saved pin coordinates are preferred to name matching.
 const query=coords?coords.lat+","+coords.lon:nameQuery;
 const source=id?"Mã Google Maps":coords?"Tọa độ":parsed?.kind==="query"?"Tên từ link Maps":s.address?"Tên + địa chỉ":"Tên địa điểm";
 return {id:s.id,name:s.name,date:s.date,time:s.time,query,placeId:id,source,exact:!!(coords||id),original:u&&u.href.length<=MAX_URL?u.href:""};
}
function url(path,params){const href=BASE+path+"?"+new URLSearchParams(params);return href.length<=MAX_URL?href:null}
export function googleSearch(p){
 if(p.original)return p.original;
 const params={api:"1",query:p.query};if(p.placeId)params.query_place_id=p.placeId;
 return p.query?url("search/",params):null;
}
function directions(points,mode){
 if(points.length<2||points.some(p=>!p.query))return null;
 const first=points[0],last=points.at(-1),middle=points.slice(1,-1);
 const params={api:"1",origin:first.query,destination:last.query,travelmode:mode};
 if(first.placeId)params.origin_place_id=first.placeId;
 if(last.placeId)params.destination_place_id=last.placeId;
 if(middle.length){params.waypoints=middle.map(p=>p.query).join("|");if(middle.every(p=>p.placeId))params.waypoint_place_ids=middle.map(p=>p.placeId).join("|")}
 return url("dir/",params)
}
export function googlePoints(trip){return orderedStops(trip).map(s=>googlePoint(s,trip.destination))}
export function googlePlan(trip,ids,mode="driving"){return googlePlanFromPoints(googlePoints(trip),ids,mode)}
export function googlePlanFromPoints(allPoints,ids,mode="driving"){
 if(!Object.hasOwn(GOOGLE_MODES,mode))mode="driving";
 const selected=new Set(ids),points=allPoints.filter(p=>selected.has(p.id));
 const n=points.length;const result={points,combined:null,legs:[],shortlist:null};
 if(!n)return result;
 if(n===1){result.combined=googleSearch(points[0]);return result}
 if(n<=11)result.combined=directions(points,mode);
 // Mobile browsers permit at most 3 intermediate waypoints (5 points).
 // Keep overlapping endpoints; shrink further for long URLs, never skip a point.
 for(let start=0;start<n-1;){
  let end=Math.min(start+4,n-1),href=null;
  while(end>start){href=directions(points.slice(start,end+1),mode);if(href||end===start+1)break;end--}
  result.legs.push({from:start,to:end,url:href});start=end;
 }
 const places=points.map(p=>p.placeId);
 if(n<=20&&places.every(Boolean))result.shortlist=url("@",{api:"1",map_action:"shortlist",place_ids:[...new Set(places)].join(",")});
 return result;
}
