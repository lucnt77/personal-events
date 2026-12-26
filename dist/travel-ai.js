import {normalizePlan} from "./travel-ai-core.js";
const MESSAGES={not_configured:"Chưa cấu hình Groq hoặc danh sách User ID được phép.",not_allowed:"Tài khoản chưa được cấp quyền AI du lịch.",unauthenticated:"Phiên đăng nhập không hợp lệ. Đăng nhập lại.",api_key_invalid:"API key Groq không hợp lệ.",quota:"Groq đã hết hạn mức. Thử lại sau hoặc dùng Nhập JSON.",provider_error:"Groq không xử lý được yêu cầu. Thử phạm vi ngắn hơn hoặc Nhập JSON.",provider_unavailable:"AI không phản hồi.",invalid_result:"AI trả về bản thảo không hợp lệ. Thử yêu cầu rõ hơn.",request_too_large:"Yêu cầu quá dài. Chọn ít ngày hơn.",invalid_request:"Dữ liệu yêu cầu không hợp lệ.",network:"Không kết nối được AI.",missing_function:"Chưa triển khai Edge Function plan-travel. Xem hướng dẫn AI v4.2.",timeout:"AI phản hồi quá lâu. Thử phạm vi ngắn hơn."};
const err=c=>Object.assign(new Error(MESSAGES[c]||MESSAGES.provider_error),{code:c});
export async function requestTravelPlan(payload,cloud,{signal,fetcher=fetch}={}){
 if(!cloud?.user||!cloud.config)throw err("unauthenticated");
 const owner=cloud.user.id,url=cloud.config.url,key=cloud.config.key;
 for(let attempt=0;attempt<2;attempt++){
  await cloud.ensureSession();if(signal?.aborted)throw new DOMException("Aborted","AbortError");
  if(cloud.user?.id!==owner||cloud.config?.url!==url)throw err("unauthenticated");
  const ctl=new AbortController(),cancel=()=>ctl.abort(),timer=setTimeout(cancel,75000);signal?.addEventListener("abort",cancel,{once:true});if(signal?.aborted)cancel();
  try{
   const r=await fetcher(url+"/functions/v1/plan-travel",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+cloud.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:ctl.signal,cache:"no-store"});
   if(r.status===401&&attempt===0){await cloud.refresh();continue}
   let data;try{data=await r.json()}catch{}
   if(!r.ok)throw err(data?.code||(r.status===404?"missing_function":r.status===429?"quota":r.status===403?"not_allowed":r.status===401?"unauthenticated":"provider_error"));
   if(data?.ok!==true||!data.result)throw err(data?.code||"invalid_result");
   return normalizePlan(data.result);
  }catch(e){if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(e.code)throw e;if(ctl.signal.aborted)throw err("timeout");throw err("network")}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel)}
 }
 throw err("unauthenticated")
}
