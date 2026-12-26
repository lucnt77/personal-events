// Read a single publicly downloadable Google Sheets tab. No OAuth token, no arbitrary URL fetch,
// no data storage, no logs of sheet IDs or content. Supabase Auth + explicit allowlist.
const CORS={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"authorization,apikey,content-type,x-client-info","Access-Control-Allow-Methods":"POST,OPTIONS","Access-Control-Max-Age":"600"};
const response=(status,obj)=>new Response(JSON.stringify(obj),{status,headers:{...CORS,"Content-Type":"application/json","Cache-Control":"no-store"}});
const fail=(status,code)=>response(status,{ok:false,code});
const MAX=500000;
function publishable(env){try{const keys=JSON.parse(env("SUPABASE_PUBLISHABLE_KEYS")||"{}");if(typeof keys.default==="string"&&keys.default.startsWith("sb_publishable_"))return keys.default}catch{}return env("SUPABASE_ANON_KEY")||""}
export function validSheet(p){return p&&typeof p==="object"&&!Array.isArray(p)&&Object.keys(p).length===2&&typeof p.id==="string"&&/^[A-Za-z0-9_-]{15,150}$/.test(p.id)&&typeof p.gid==="string"&&/^\d{1,10}$/.test(p.gid)&&Number(p.gid)<=4294967295}
export function allowedRedirect(url){return url.protocol==="https:"&&!url.username&&!url.password&&!url.port&&(url.hostname==="docs.google.com"&&url.pathname.startsWith("/spreadsheets/")||/^doc-[a-z0-9-]+-sheets\.googleusercontent\.com$/.test(url.hostname))}
async function readBounded(res,max){if(Number(res.headers.get("content-length")||0)>max)throw Error("large");const reader=res.body?.getReader();if(!reader)throw Error("empty");let n=0,raw="",decoder=new TextDecoder("utf-8",{fatal:true});try{for(;;){const {done,value}=await reader.read();if(done)break;n+=value.length;if(n>max){await reader.cancel();throw Error("large")}raw+=decoder.decode(value,{stream:true})}return raw+decoder.decode()}finally{reader.releaseLock()}}
export function createHandler({env=(k)=>Deno.env.get(k),fetcher=fetch,timeout=ms=>AbortSignal.timeout(ms)}={}){
 return async req=>{
  if(req.method==="OPTIONS")return new Response(null,{status:204,headers:CORS});
  if(req.method!=="POST")return fail(405,"invalid_request");
  const bearer=req.headers.get("authorization")||"";
  if(!/^Bearer [A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(bearer)||bearer.length>8192)return fail(401,"unauthenticated");
  const base=env("SUPABASE_URL")?.replace(/\/$/,""),anon=publishable(env),allow=(env("TRAVEL_IMPORT_ALLOWED_USER_IDS")??env("TRAVEL_AI_ALLOWED_USER_IDS")??env("OCR_ALLOWED_USER_IDS")??"").split(",").map(x=>x.trim().toLowerCase()).filter(x=>/^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/.test(x));
  if(!base||!anon||!allow.length)return fail(503,"not_configured");
  try{
   const auth=await fetcher(base+"/auth/v1/user",{headers:{apikey:anon,Authorization:bearer},signal:timeout(8000)});
   if(!auth.ok)return fail(401,"unauthenticated");const user=await auth.json();if(!user?.id||!allow.includes(String(user.id).toLowerCase()))return fail(403,"not_allowed");
   if(!/^application\/json(?:;.*)?$/i.test(req.headers.get("content-type")||""))return fail(400,"invalid_request");
   let p;try{p=JSON.parse(await readBounded(req,2048))}catch{return fail(400,"invalid_request")}if(!validSheet(p))return fail(400,"invalid_request");
   let url=new URL("https://docs.google.com/spreadsheets/d/"+p.id+"/export?format=csv&gid="+p.gid),res;
   const signal=timeout(16000);
   for(let n=0;n<5;n++){
    if(!allowedRedirect(url))return fail(403,"not_accessible");
    // No Authorization, cookies, referer, or apikey sent to Google.
    res=await fetcher(url.href,{method:"GET",redirect:"manual",headers:{Accept:"text/csv,application/octet-stream"},signal});
    if(res.status>=300&&res.status<400){const loc=res.headers.get("location");if(!loc)return fail(403,"not_accessible");await res.body?.cancel();url=new URL(loc,url);res=null;continue}break
   }
   if(!res?.ok)return fail(403,"not_accessible");
   const type=res.headers.get("content-type")||"";
   if(!/^(?:text\/csv|application\/csv|application\/octet-stream|text\/plain)(?:;|$)/i.test(type))return fail(403,"not_accessible");
   let csv;try{csv=await readBounded(res,MAX)}catch(e){return fail(e.message==="large"?413:502,e.message==="large"?"too_large":"unavailable")}
   if(!csv.trim()||/^\s*(?:<!doctype|<html|<head|<body)/i.test(csv))return fail(403,"not_accessible");
   return response(200,{ok:true,csv})
  }catch{return fail(502,"unavailable")}
 }
}
if(typeof Deno!=="undefined")Deno.serve(createHandler());
