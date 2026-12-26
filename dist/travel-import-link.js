import {sheetLink,parseTable} from "./travel-import-core.js";
const messages={not_configured:"Chưa cấu hình quyền đọc Google Sheets.",not_allowed:"Tài khoản chưa được cấp quyền nhập Google Sheets.",unauthenticated:"Đăng nhập lại để đọc link.",missing_function:"Chưa triển khai Edge Function import-travel-sheet. Xem hướng dẫn v4.3 hoặc nhập file Excel.",not_accessible:"Google không cho tải bảng. Tải file Excel từ tài khoản của bạn và nhập file; không cần đổi quyền riêng tư.",too_large:"Sheet vượt giới hạn 500 KB. Tải file hoặc chia nhỏ.",invalid_request:"Link Google Sheets không hợp lệ.",unavailable:"Không tải được Google Sheets. Hãy dùng file Excel/CSV.",invalid_result:"Không đọc được nội dung CSV."};
const error=c=>Object.assign(Error(messages[c]||messages.unavailable),{code:c});
export async function fetchSheet(link,cloud,{signal,fetcher=fetch}={}){
 const payload=sheetLink(link);if(!cloud?.user||!cloud.config)throw error("unauthenticated");
 const owner=cloud.user.id,url=cloud.config.url,key=cloud.config.key;
 for(let attempt=0;attempt<2;attempt++){
  await cloud.ensureSession();if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(cloud.user?.id!==owner||cloud.config.url!==url)throw error("unauthenticated");
  const ctl=new AbortController(),cancel=()=>ctl.abort(),timer=setTimeout(cancel,25000);signal?.addEventListener("abort",cancel,{once:true});
  try{const res=await fetcher(url+"/functions/v1/import-travel-sheet",{method:"POST",headers:{apikey:key,Authorization:"Bearer "+cloud.session.access_token,"Content-Type":"application/json"},body:JSON.stringify(payload),signal:ctl.signal,cache:"no-store"});
  if(res.status===401&&attempt===0){await cloud.refresh();continue}
  let data;try{data=await res.json()}catch{}
  if(!res.ok)throw error(messages[data?.code]?data.code:res.status===404?"missing_function":res.status===403?"not_allowed":res.status===401?"unauthenticated":"unavailable");
  if(data?.ok!==true||typeof data.csv!=="string")throw error("invalid_result");
  return {kind:"table",rows:parseTable(data.csv,","),label:"Google Sheets · tab "+payload.gid}
  }catch(e){if(signal?.aborted)throw new DOMException("Aborted","AbortError");if(e.code)throw e;throw Error(e.message||messages.unavailable)}
  finally{clearTimeout(timer);signal?.removeEventListener("abort",cancel)}
 }
 throw error("unauthenticated")
}
