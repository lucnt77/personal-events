import {test} from "node:test";
import assert from "node:assert/strict";
import {createHandler,normalizeAI} from "../supabase/functions/scan-wedding/index.ts";
import {parseAIResponse,recognizeInvitationAI,aiErrorMessage} from "../dist/invitation-ai.js";
import {parseInvitation} from "../dist/invitation-parser.js";
const UID="11111111-1111-4111-8111-111111111111",OTHER="22222222-2222-4222-8222-222222222222";
const env={SUPABASE_URL:"https://example.supabase.co",SUPABASE_ANON_KEY:"anon-test",GROQ_API_KEY:"secret-test",OCR_ALLOWED_USER_IDS:UID};
const answer={groom:"Nguyễn Văn Nam",bride:"Lê Ngọc Mai",reception_date:"2026-12-27",date_status:"clear",reception_time:"10:30",time_status:"clear",reception_address:"Nhà hàng Hoa Mai, đường Lê Lợi",name_evidence:"Nguyễn Văn Nam & Lê Ngọc Mai",date_evidence:"27.12.2026",time_evidence:"Tiệc thân mật vào lúc 10 giờ 30",address_evidence:"Nhà hàng Hoa Mai, đường Lê Lợi"};
const jpeg=new Uint8Array([255,216,255,1,2,255,217]);
const request=(opts={})=>new Request("https://example.supabase.co/functions/v1/scan-wedding",{method:"POST",headers:{authorization:"Bearer a.b.c","content-type":"image/jpeg"},body:jpeg,...opts});
const json=(obj,status=200)=>new Response(JSON.stringify(obj),{status,headers:{"Content-Type":"application/json"}});
function fixture({config=env,user=UID,authStatus=200,upstreamStatus=200,raw=JSON.stringify(answer)}={}){
 const calls=[];const fetcher=async(url,opts)=>{calls.push({url,opts});return url.endsWith("/auth/v1/user")?json({id:user},authStatus):json({choices:[{message:{content:raw}}]},upstreamStatus)};
 return {calls,handler:createHandler({env:k=>config[k],fetcher})};
}
test("AI normalization preserves accented names and distinguishes uncertain fields",()=>{
 const r=normalizeAI(answer);assert.equal(r.title,"Nguyễn Văn Nam & Lê Ngọc Mai");assert.equal(r.date,"2026-12-27");assert.equal(r.time,"10:30");assert.equal(r.address,"Nhà hàng Hoa Mai, đường Lê Lợi");assert.equal(r.dateStatus,"clear");
 const bad=normalizeAI({...answer,groom:"ÚT NAM",bride:"TRƯỞNG NỮ",reception_date:"2026-02-31",reception_time:"09:00",time_status:"ambiguous",reception_address:"https://evil.test"});
 assert.equal(bad.title,"");assert.equal(bad.date,"");assert.equal(bad.time,"");assert.equal(bad.address,"");assert.equal(bad.timeStatus,"ambiguous");
 assert.equal(normalizeAI({...answer,date_status:"ambiguous"}).date,"");
});
test("Edge Function authenticates allowed UID and sends only image & fixed prompt",async()=>{
 const {calls,handler}=fixture(),res=await handler(request()),data=await res.json();
 assert.equal(res.status,200);assert.equal(data.result.date,"2026-12-27");assert.equal(calls.length,2);
 assert.equal(calls[0].opts.headers.Authorization,"Bearer a.b.c");
 assert.equal(calls[1].url,"https://api.groq.com/openai/v1/chat/completions");
 const sent=JSON.parse(calls[1].opts.body);assert.equal(sent.model,"qwen/qwen3.8-27b");assert.equal(sent.response_format.type,"json_object");assert.ok(sent.messages[1].content[1].image_url.url.startsWith("data:image/jpeg;base64,"));
 assert.ok(!calls[1].opts.body.includes(UID));assert.ok(!calls[1].opts.body.includes("a.b.c"));assert.equal(res.headers.get("cache-control"),"no-store");
});
test("Missing secret or allowlist, no valid auth, and wrong UID never call Groq",async()=>{
 for (const [opts,req,status] of [
 [{config:{...env,GROQ_API_KEY:""}},request(),503],
 [{config:{...env,OCR_ALLOWED_USER_IDS:""}},request(),503],
 [{},request({headers:{"content-type":"image/jpeg"}}),401],
 [{authStatus:401},request(),401],
 [{user:OTHER},request(),403]
 ]){const f=fixture(opts),r=await f.handler(req);assert.equal(r.status,status);assert.ok(!f.calls.some(c=>c.url.includes("groq.com")))}
});
test("Edge rejects bad type, bad JPEG, large request, and handles upstream quota",async()=>{
 for(const [req,status] of [[request({headers:{authorization:"Bearer a.b.c","content-type":"text/plain"}}),415],[request({body:new Uint8Array([1,2,3,4])}),400],[request({headers:{authorization:"Bearer a.b.c","content-type":"image/jpeg","content-length":"2500001"}}),413],[request({body:new Uint8Array(2500001)}),413]]){
 const f=fixture(),res=await f.handler(req);assert.equal(res.status,status);assert.equal(f.calls.length,1)
 }
 const f=fixture({upstreamStatus:429}),r=await f.handler(request());assert.equal(r.status,429);assert.equal((await r.json()).code,"quota");
 const bad=fixture({raw:"not json"});assert.equal((await bad.handler(request())).status,502);
 const preflight=await f.handler(new Request("https://example.test",{method:"OPTIONS"}));assert.equal(preflight.status,204);assert.equal(preflight.headers.get("access-control-allow-origin"),"*");
});
test("Client accepts validated AI output, refuses ambiguous date and time",()=>{
 const r=parseAIResponse({ok:true,result:normalizeAI(answer)});assert.equal(r.title,"Nguyễn Văn Nam & Lê Ngọc Mai");assert.equal(r.time,"10:30");assert.match(r.details,/Tiệc thân mật/);
 const ambiguous=parseAIResponse({ok:true,result:normalizeAI({...answer,date_status:"ambiguous",time_status:"ambiguous"})});assert.equal(ambiguous.date,"");assert.equal(ambiguous.time,"");assert.equal(ambiguous.ambiguousDate,true);
 assert.throws(()=>parseAIResponse({ok:false,code:"quota"}),e=>e.code==="quota");
});
test("Client sends session not API secret and retries auth once; quota is actionable",async()=>{
 const cloud={user:{id:UID},config:{url:"https://example.supabase.co",key:"publishable"},session:{access_token:"old"},ensureSession:async()=>{},refresh:async()=>{cloud.session.access_token="new"}};
 let sent=[];const f=async(url,opts)=>{sent.push({url,opts});return sent.length===1?json({},401):json({ok:true,result:normalizeAI(answer)})};
 const file=new Blob([jpeg],{type:"image/jpeg"}),r=await recognizeInvitationAI(file,cloud,{fetcher:f});
 assert.equal(r.time,"10:30");assert.equal(sent.length,2);assert.equal(sent[1].opts.headers.Authorization,"Bearer new");assert.equal(sent[1].opts.body,file);
 assert.equal(sent[1].url,"https://example.supabase.co/functions/v1/scan-wedding");assert.equal(sent[1].opts.headers.apikey,"publishable");
 await assert.rejects(()=>recognizeInvitationAI(file,cloud,{fetcher:async()=>json({ok:false,code:"quota"},429)}),e=>e.code==="quota");
 assert.match(aiErrorMessage({code:"quota"}),/hạn mức/);
});
test("OCR fallback does not interpret traditional rank as couple names",()=>{
 assert.equal(parseInvitation("ÚT NAM & TRƯỞNG NỮ\nNgày 27.05.2026\nHÔN LỄ").title,"");
});
