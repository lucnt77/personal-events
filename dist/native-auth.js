// Android's restricted-origin WebMessageListener handles encrypted persistence.
// Credentials are never stored in widget storage, localStorage or source files.
export function nativeSessionPersistence(bridge=globalThis.SSKNative){
 if(typeof bridge?.postMessage!=="function")return null;
 let serial=0;const waiting=new Map();
 const receive=e=>{
  let message;try{message=JSON.parse(e.data)}catch{return}
  if(message?.channel!=="ssk-auth"||!waiting.has(message.id))return;
  const {resolve,reject,timer}=waiting.get(message.id);waiting.delete(message.id);clearTimeout(timer);
  if(message.ok)resolve(message.data??null);else reject(new Error("Không thể truy cập bộ nhớ đăng nhập an toàn."));
 };
 if(typeof bridge.addEventListener==="function")bridge.addEventListener("message",receive);else bridge.onmessage=receive;
 function request(type,data){
  return new Promise((resolve,reject)=>{
   const id="auth-"+Date.now()+"-"+(++serial),timer=setTimeout(()=>{waiting.delete(id);reject(new Error("Không thể kết nối bộ nhớ đăng nhập Android."))},8000);
   waiting.set(id,{resolve,reject,timer});
   try{bridge.postMessage(JSON.stringify({type,id,...(data?{data}:{})}))}catch(e){clearTimeout(timer);waiting.delete(id);reject(e)}
  });
 }
 return {read:()=>request("auth-read"),write:data=>request("auth-write",data),clear:()=>request("auth-clear")};
}
