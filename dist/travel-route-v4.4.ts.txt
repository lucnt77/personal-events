// @ts-nocheck — dependency-free JavaScript-compatible Edge Function.
// Supabase Edge Function: only public destinations and coordinates, no user/profile data sent upstream.
// Fixed endpoint allowlist, authentication, bounded JSON, no API key in client.
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Max-Age":"600"};
const response=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{...CORS,"Content-Type":"application/json","Cache-Control":"no-store"}});
const fail=(status,code)=>response(status,{ok:false,code});
const API="https://api.heigit.org",LIMIT=20;
const profiles={driving:"driving-car",walking:"foot-walking",bicycling:"cycling-regular"};
const coord=c=>Array.isArray(c)&&c.length===2&&c.every(x=>typeof x==="number"&&Number.isFinite(x))&&Math.abs(c[0])<=180&&Math.abs(c[1])<=85.05112878;
const metric=n=>typeof n==="number"&&Number.isFinite(n)&&n>=0;
const str=(v,n)=>typeof v==="string"&&v.length<=n;
const short=u=>u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&!u.hash&&((u.hostname==="maps.app.goo.gl"&&/^\/[A-Za-z0-9_-]{1,100}\/?$/.test(u.pathname))||(u.hostname==="goo.gl"&&/^\/maps\/[A-Za-z0-9_-]{1,100}\/?$/.test(u.pathname)));
const canonical=u=>u.protocol==="https:"&&!u.username&&!u.password&&!u.port&&["www.google.com","google.com","maps.google.com","www.google.com.vn","google.com.vn"].includes(u.hostname)&&(/^\/maps(?:\/|$)/.test(u.pathname)||u.hostname==="maps.google.com"&&u.pathname==="/");
const point=s=>{const m=String(s||"").match(/^\s*(?:loc:)?(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*$/i);if(!m)return null;const p=[Number(m[2]),Number(m[1])];return coord(p)?p:null};
export function parseMapTarget(u){
 if(!canonical(u)||/\/maps\/dir(?:\/|$)/.test(u.pathname)||u.searchParams.has("origin")||u.searchParams.has("destination"))return {};
 for(const k of ["query","q"]){const p=point(u.searchParams.get(k));if(p)return {coords:p}}
 let path;try{path=decodeURIComponent(u.pathname)}catch{return {}}
 const pins=Array.from(path.matchAll(/!3d(-?\d+(?:\.\d+)?)!4d(-?\d+(?:\.\d+)?)/g),m=>m[1]+","+m[2]);if(new Set(pins).size===1){const p=point(pins[0]);if(p)return {coords:p}}if(pins.length>1)return {};
 const name=path.match(/\/maps\/place\/([^/]+)/),query=u.searchParams.get("query")||u.searchParams.get("q")||(name?name[1].replace(/\+/g," "):"");
 return query&&!/^(?:place_id:|cid:|0x)/i.test(query)&&query.length<=300?{query:query.trim()}:{}
}
export async function expandMap(link,fetcher,signal){
 let u;try{u=new URL(link)}catch{return {}}
 for(let i=0;i<4;i++){
  if(canonical(u))return parseMapTarget(u); // never fetch a canonical Google HTML page
  if(!short(u))return {};
  const r=await fetcher(u.origin+u.pathname,{method:"GET",redirect:"manual",headers:{Accept:"text/html"},signal});
  const loc=r.headers.get("location");await r.body?.cancel();if(r.status<300||r.status>=400||!loc)return {};try{u=new URL(loc,u)}catch{return {}}
 }
 return canonical(u)?parseMapTarget(u):{}
}
async function readBounded(res,max){if(Number(res.headers.get("content-length")||0)>max)throw Error("large");const rd=res.body?.getReader();if(!rd)throw Error("empty");let n=0,raw="",decoder=new TextDecoder("utf-8",{fatal:true});try{for(;;){const {done,value}=await rd.read();if(done)break;n+=value.length;if(n>max){await rd.cancel();throw Error("large")}raw+=decoder.decode(value,{stream:true})}return raw+decoder.decode()}finally{rd.releaseLock()}}
function publishable(env){try{const k=JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS")||"{}").default;if(typeof k==="string"&&k.startsWith("sb_publishable_"))return k}catch{}return env("SUPABASE_ANON_KEY")||""}
export function validRequest(p){
 if(!p||typeof p!=="object"||Array.isArray(p))return false;
 if(p.action==="resolve")return Object.keys(p).every(k=>["action","link","query","context"].includes(k))&&str(p.link,2048)&&str(p.query,500)&&str(p.context,240)&&!!(p.query.trim()||p.link);
 return ["route","matrix"].includes(p.action)&&Object.keys(p).every(k=>["action","mode","points"].includes(k))&&typeof p.mode==="string"&&Object.hasOwn(profiles,p.mode)&&Array.isArray(p.points)&&p.points.length>=2&&p.points.length<=LIMIT&&p.points.every(coord)
}
class UpstreamError extends Error{constructor(publicCode,status){super(publicCode);this.publicCode=publicCode;this.status=status}}
async function jsonUpstream(fetcher,url,options,signal){
 const r=await fetcher(url,{...options,signal,redirect:"error"});
 if(!r.ok){await r.body?.cancel();throw new UpstreamError(r.status===429?"quota":r.status===401||r.status===403?"invalid_key":(r.status===404||r.status===400&&url.includes("/directions/"))?"no_route":"provider_error",r.status===429?429:r.status===401||r.status===403?503:(r.status===404||r.status===400&&url.includes("/directions/"))?422:502)}
 return JSON.parse(await readBounded(r,2500000))
}
export function routeResult(data,n){
 const f=data?.features?.[0],seg=f?.properties?.segments,path=f?.geometry?.coordinates;
 if(f?.geometry?.type!=="LineString"||!Array.isArray(path)||path.length<2||path.some(x=>!coord(x))||!Array.isArray(seg)||seg.length!==n-1||seg.some(x=>!metric(x.distance)||!metric(x.duration)))throw new UpstreamError("no_route",422);
 // Bound response size; sample long geometry uniformly, preserving endpoints.
 const stride=Math.max(1,Math.ceil(path.length/9000)),geometry=path.filter((_,i)=>i%stride===0||i===path.length-1);
 return {legs:seg.map(s=>({meters:s.distance,seconds:s.duration})),geometry}
}
function compactPoints(points){
 const unique=[points[0]],indexes=[];
 for(let i=1;i<points.length;i++){const last=unique.at(-1),p=points[i];if(last[0]===p[0]&&last[1]===p[1])indexes.push(-1);else{indexes.push(unique.length-1);unique.push(p)}}
 return {unique,indexes}
}
export function createHandler({env=k=>Deno.env.get(k),fetcher=fetch,timeout=ms=>AbortSignal.timeout(ms)}={}){
 return async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
  if(req.method!=="POST")return fail(405,"invalid_request");
  const auth=req.headers.get("authorization")||"";
  if(auth.length>8192||!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(auth))return fail(401,"unauthenticated");
  const base=env("SUPABASE_URL")?.replace(/\/$/,""),anon=publishable(env),allow=(env("TRAVEL_ROUTE_ALLOWED_USER_IDS")??env("TRAVEL_AI_ALLOWED_USER_IDS")??env("TRAVEL_IMPORT_ALLOWED_USER_IDS")??env("OCR_ALLOWED_USER_IDS")??"").split(",").map(x=>x.trim().toLowerCase()).filter(x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x));
  if(!base||!anon||!allow.length)return fail(503,"not_configured");
  try{
   const userRes=await fetcher(base+"/auth/v1/user",{headers:{apikey:anon,Authorization:auth},signal:timeout(8000),redirect:"error"});
   if(!userRes.ok)return fail(401,"unauthenticated");const user=await userRes.json();if(!allow.includes(String(user?.id).toLowerCase()))return fail(403,"not_allowed");
   if(!/^application\/json(?:;.*)?$/i.test(req.headers.get("content-type")||""))return fail(400,"invalid_request");
   let p;try{p=JSON.parse(await readBounded(req,8000))}catch{return fail(400,"invalid_request")}if(!validRequest(p))return fail(400,"invalid_request");
   const key=env("ORS_API_KEY"),signal=timeout(22000),headers={Authorization:key,"Content-Type":"application/json",Accept:"application/json"};
   if(p.action==="resolve"){
    let target={};if(p.link){let u;try{u=new URL(p.link)}catch{return fail(400,"invalid_request")}if(!short(u)&&!canonical(u))return fail(400,"invalid_request");
      try{target=await expandMap(p.link,fetcher,signal)}catch{}
    }
    if(target.coords)return response(200,{ok:true,source:"map",candidates:[{coords:target.coords,label:"Tọa độ từ link Google Maps"}]});
    const query=(target.query?[target.query,p.context].filter(Boolean).join(", "):p.query).trim().slice(0,500);
    if(!query)return response(200,{ok:true,source:"geocode",candidates:[]});
    if(!key)return fail(503,"missing_key");
    const url=new URL(API+"/pelias/v1/search");url.searchParams.set("text",query);url.searchParams.set("size","4");url.searchParams.set("api_key",key);
    const data=await jsonUpstream(fetcher,url.href,{method:"GET",headers:{Accept:"application/json"}},signal);
    const candidates=(Array.isArray(data.features)?data.features:[]).filter(f=>f?.geometry?.type==="Point"&&coord(f.geometry.coordinates)&&typeof f?.properties?.label==="string").slice(0,4).map(f=>({coords:f.geometry.coordinates,label:f.properties.label.slice(0,300),layer:String(f.properties.layer||"").slice(0,50)}));
    return response(200,{ok:true,source:"geocode",candidates})
   }
   if(!key)return fail(503,"missing_key");
   const endpoint=API+"/openrouteservice/v2/"+(p.action==="route"?"directions/":"matrix/")+profiles[p.mode];
   if(p.action==="route"){
    const {unique,indexes}=compactPoints(p.points);
    if(unique.length===1)return response(200,{ok:true,legs:indexes.map(()=>({meters:0,seconds:0})),geometry:[]});
    const data=await jsonUpstream(fetcher,endpoint+"/geojson",{method:"POST",headers,body:JSON.stringify({coordinates:unique,instructions:false,geometry:true})},signal),r=routeResult(data,unique.length);
    return response(200,{ok:true,legs:indexes.map(i=>i===-1?{meters:0,seconds:0}:r.legs[i]),geometry:r.geometry})
   }
   const data=await jsonUpstream(fetcher,endpoint,{method:"POST",headers,body:JSON.stringify({locations:p.points,metrics:["duration"]})},signal),matrix=data?.durations,n=p.points.length;
   if(!Array.isArray(matrix)||matrix.length!==n||matrix.some(r=>!Array.isArray(r)||r.length!==n||r.some(v=>v!==null&&!metric(v))))return fail(502,"provider_error");
   return response(200,{ok:true,matrix})
  }catch(e){return e instanceof UpstreamError?fail(e.status,e.publicCode):fail(502,"provider_error")}
 }
}
if(typeof Deno!=="undefined")Deno.serve(createHandler());
