const messages={not_configured:"Chưa cấu hình quyền sử dụng bản đồ.",not_allowed:"Tài khoản chưa được cấp quyền tính tuyến.",missing_key:"Thiếu ORS_API_KEY trong Supabase Edge Functions Secrets.",invalid_key:"API key không hợp lệ hoặc chưa có quyền openrouteservice.",unauthenticated:"Đăng nhập lại để tính tuyến.",missing_function:"Chưa triển khai Edge Function travel-route. Xem Hướng dẫn v4.4.",quota:"Đã tới giới hạn API. Thử lại sau.",no_route:"Không tìm được tuyến đường khả dụng. Kiểm tra ghim hoặc chọn phương tiện khác.",invalid_request:"Dữ liệu tuyến đường không hợp lệ.",provider_error:"Dịch vụ tìm đường không phản hồi hoặc bị lỗi. Thử lại sau.",invalid_result:"Kết quả tuyến không hợp lệ."};
const err=code=>Object.assign(Error(messages[code]||messages.provider_error),{code});
export async function routeRequest(cloud,payload,{signal,fetcher=fetch}={}){
 if(!cloud?.user||!cloud.config)throw err("unauthenticated");
 const owner=cloud.user.id,url=cloud.config.url,key=cloud.config.key;
 for(let attempt=0;attempt<2;attempt++){
  await cloud.ensureSession();if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(cloud.user?.id!==owner||cloud.config.url!==url)throw err("unauthenticated");
  const ctl=new AbortController(),cancel=()=>ctl.abort(),timer=setTimeout(cancel,35000);signal?.addEventListener("abort",cancel,{once:true});
  try{const res=await fetcher(url+"/functions/v1/travel-route",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+cloud.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:ctl.signal,cache:"no-store"});
   if(res.status===401&&attempt===0){await cloud.refresh();continue}
   let data;try{data=await res.json()}catch{}
   if(!res.ok)throw err(messages[data?.code]?data.code:res.status===404?"missing_function":res.status===403?"not_allowed":res.status===401?"unauthenticated":"provider_error");
   if(data?.ok!==true)throw err("invalid_result");return data
  }catch(e){if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(e.code)throw e;throw err("provider_error")}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel)}
 }
 throw err("unauthenticated")
}
