export const nativeWidget=()=>typeof globalThis.SSKNative?.postMessage==="function";
export function nativePost(type,payload={}){
 if(!nativeWidget())return false;
 try{globalThis.SSKNative.postMessage(JSON.stringify({type,...payload}));return true}catch{return false}
}
export function widgetPreferences(owner){
 try{return JSON.parse(localStorage.getItem("ssk-widget-v39:"+owner))||{}}catch{return {}}
}
export function setWidgetPreferences(owner,prefs){localStorage.setItem("ssk-widget-v39:"+owner,JSON.stringify(prefs))}
export function nativeDownloadLinks(){
 if(!nativeWidget())return;
 document.addEventListener("click",async e=>{
  const a=e.target.closest?.("a[download]");if(!a)return;
  const name=a.download||a.href.split("/").pop();
  const url=new URL(a.href,location.href);
  if(!["blob:",location.protocol].includes(url.protocol)||url.protocol!=="blob:"&&url.origin!==location.origin)return;
  e.preventDefault();
  try{
   const res=await fetch(url.href);if(!res.ok)throw Error();
   const blob=await res.blob();if(blob.size>16*1024*1024)throw Error("File quá lớn");
   nativeSaveBlob(blob,name);
  }catch{alert("Không thể xuất tệp. Hãy thử trên website.")}
 },true);
}

export function nativeSaveBlob(blob,name){
 if(!nativeWidget())return false;
 if(blob.size>16*1024*1024)throw Error("Tệp quá lớn. Hãy dùng website.");
 const reader=new FileReader();
 reader.onload=()=>nativePost("download",{name,mime:blob.type||"application/octet-stream",base64:String(reader.result).split(",")[1]});
 reader.onerror=()=>alert("Không đọc được tệp.");
 reader.readAsDataURL(blob);return true;
}
