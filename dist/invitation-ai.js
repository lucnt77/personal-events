// Calls the Supabase Edge Function only for a signed-in, consenting user.
// Do not put the Groq key or a service_role key in client code.
import {validDate,weddingName} from "./core.js";
function codeError(code){const e=new Error(code);e.code=code;return e}
const MESSAGES={not_configured:"AI chưa được cấu hình trên Supabase",not_allowed:"Tài khoản chưa được cấp quyền AI",unauthenticated:"Phiên đăng nhập không hợp lệ",api_key_invalid:"API key Groq không hợp lệ",quota:"Groq đã hết hạn mức",provider_error:"Groq gặp lỗi",provider_unavailable:"AI không phản hồi",invalid_result:"AI trả dữ liệu không hợp lệ",image_too_large:"Ảnh quá lớn",invalid_image:"Ảnh không hợp lệ",network:"Không kết nối được AI",missing_function:"Chưa triển khai Edge Function",timeout:"AI phản hồi quá lâu",empty_result:"AI chưa đọc được thông tin"};
export const aiErrorMessage=e=>MESSAGES[e?.code]||"AI chưa sẵn sàng";
const str=(v,max)=>typeof v==="string"&&v.trim().length<=max?v.trim():"";
export function parseAIResponse(body){
 if(body?.ok!==true||!body.result||typeof body.result!=="object")throw codeError(body?.code||"invalid_result");
 const r=body.result,title=weddingName(str(r.title,111)),date=r.dateStatus==="clear"&&validDate(r.date)?r.date:"",time=r.timeStatus==="clear"&&/^([01]\d|2[0-3]):[0-5]\d$/.test(r.time)?r.time:"",address=str(r.address,160);
 const values={title,date,time,address,ambiguousDate:r.ambiguousDate===true||r.dateStatus==="ambiguous",ambiguousTime:r.timeStatus==="ambiguous"};
 const evidence=r.evidence||{};
 const details=[["Tên",evidence.name],["Ngày",evidence.date],["Giờ",evidence.time],["Địa chỉ",evidence.address]].map(([k,v])=>[k,str(v,180)]).filter(([,v])=>v).map(([k,v])=>k+": "+v).join("\n");
 if(!title&&!date&&!time&&!address&&!values.ambiguousDate&&!values.ambiguousTime)throw codeError("empty_result");
 return {...values,details};
}
async function forAI(file){
 if(file.type!=="image/jpeg")throw codeError("invalid_image");if(file.size<=2_500_000)return file;
 let bitmap;try{bitmap=await createImageBitmap(file);const canvas=document.createElement("canvas"),scale=Math.min(1,2200/Math.max(bitmap.width,bitmap.height));canvas.width=Math.max(1,Math.round(bitmap.width*scale));canvas.height=Math.max(1,Math.round(bitmap.height*scale));canvas.getContext("2d").drawImage(bitmap,0,0,canvas.width,canvas.height);
 for(const q of [0.86,0.76,0.65,0.48]){const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/jpeg",q));if(blob?.size&&blob.size<=2_500_000)return blob}throw codeError("image_too_large")
 }finally{bitmap?.close?.()}
}
export async function recognizeInvitationAI(file,cloud,{signal,fetcher=fetch}={}){
 if(!cloud?.user||!cloud.config)throw codeError("unauthenticated");
 const image=await forAI(file);if(signal?.aborted)throw new DOMException("Aborted","AbortError");
 let attempt=0;
 while(attempt<2){
  await cloud.ensureSession();if(signal?.aborted)throw new DOMException("Aborted","AbortError");
  const wait=new AbortController(),cancel=()=>wait.abort(),timer=setTimeout(()=>wait.abort(),45000);
  signal?.addEventListener("abort",cancel,{once:true});
  try{
   const res=await fetcher(cloud.config.url+"/functions/v1/scan-wedding",{method:"POST",headers:{apikey:cloud.config.key,Authorization:"Bearer "+cloud.session.access_token,"Content-Type":"image/jpeg"},body:image,signal:wait.signal});
   if(res.status===401&&attempt===0){attempt++;await cloud.refresh();continue}
   let data;try{data=await res.json()}catch{}
   if(!res.ok)throw codeError(data?.code||(res.status===404?"missing_function":res.status===429?"quota":res.status===403?"not_allowed":res.status===401?"unauthenticated":"provider_error"));
   return parseAIResponse(data);
  }catch(e){if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(e.code)throw e;if(wait.signal.aborted)throw codeError("timeout");throw codeError("network")}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel)}
 }
 throw codeError("unauthenticated");
}
