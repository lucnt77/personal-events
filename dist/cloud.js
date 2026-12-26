import {SyncV4,SYNC_TABLES,transient} from "./sync-v4.js";
import {nativeSessionPersistence} from "./native-auth.js";
import {DEFAULT_SUPABASE} from "./supabase-config.js";
const CONFIG_KEY="so-su-kien.supabase.v1",SESSION_KEY="so-su-kien.session.v1";
const safeParse=(s,fallback)=>{try{return JSON.parse(s)||fallback}catch{return fallback}};
export function validateConfig(url,key){
 let parsed;try{parsed=new URL(url.trim())}catch{throw new Error("Project URL không hợp lệ.")}
 if(parsed.protocol!=="https:"||!/^([a-z0-9-]+)\.supabase\.co$/.test(parsed.hostname)||parsed.username||parsed.password||parsed.port||parsed.pathname!=="/"||parsed.search||parsed.hash)throw new Error("Dùng Project URL dạng https://project-ref.supabase.co.");
 key=key.trim();
 if(!/^sb_publishable_[A-Za-z0-9_-]+$/.test(key)){
  try{const role=JSON.parse(atob(key.split(".")[1].replace(/-/g,"+").replace(/_/g,"/"))).role;if(role!=="anon")throw 0}catch{throw new Error("Chỉ sử dụng Publishable key hoặc anon key. Không dùng Secret/Service role key.")}
 }
 return {url:parsed.origin,key};
}
export class Cloud {
 constructor({defaultConfig=DEFAULT_SUPABASE,local=globalThis.localStorage,session=globalThis.sessionStorage,persistence=nativeSessionPersistence()}={}){
  this.localStore=local;this.sessionStore=session;this.persistence=persistence;this.sessionEpoch=0;this.nativeQueue=Promise.resolve();
  // Deployment config is authoritative. Old per-device settings can never redirect it.
  this.defaultConfig=defaultConfig?validateConfig(defaultConfig.url,defaultConfig.key):null;
  const stored=safeParse(local.getItem(CONFIG_KEY),null);
  let legacy=null;try{if(stored)legacy=validateConfig(stored.url,stored.key)}catch{}
  this.config=this.defaultConfig||legacy;
  this.session=safeParse(session.getItem(SESSION_KEY),null);
  if(this.session&&!this.validSession(this.session)){this.session=null;this.sessionStore.removeItem(SESSION_KEY)}
  this.refreshing=null;this.rangeReady=false;this.sync=new SyncV4(this);
 }
 get managed(){return Boolean(this.defaultConfig)}
 setConfig(url,key){if(this.managed)throw new Error("Kết nối do quản trị viên cấu hình.");const config=validateConfig(url,key);if(this.config?.url!==config.url||this.config?.key!==config.key)this.clearSession();this.localStore.setItem(CONFIG_KEY,JSON.stringify(config));this.config=config}
 clearConfig(){if(this.managed)throw new Error("Kết nối mặc định không thể thay đổi trên thiết bị.");this.clearSession();this.localStore.removeItem(CONFIG_KEY);this.config=null}
 get user(){return this.session?.user||null}
 validSession(s){return !!(s&&s.url===this.config?.url&&typeof s.access_token==="string"&&s.access_token&&typeof s.refresh_token==="string"&&s.refresh_token&&s.user?.id&&Number.isFinite(Number(s.expires_at)))}
 queueNative(work){const next=this.nativeQueue.catch(()=>{}).then(work);this.nativeQueue=next;return next}
 async restoreSession(){
  if(!this.persistence)return this.session;
  const epoch=this.sessionEpoch;
  const saved=await this.queueNative(()=>this.persistence.read());
  if(epoch!==this.sessionEpoch)return this.session;
  if(saved){if(this.validSession(saved)){this.session=saved;this.sessionStore.removeItem(SESSION_KEY)}else await this.clearSession()}
  else if(this.validSession(this.session)){await this.queueNative(()=>this.persistence.write(this.session));this.sessionStore.removeItem(SESSION_KEY)}
  return this.session;
 }
 clearSession(){
  this.session=null;this.sessionEpoch++;this.sessionStore.removeItem(SESSION_KEY);
  const task=this.persistence?this.queueNative(()=>this.persistence.clear()):Promise.resolve();
  // Synchronous config-change callers still cannot leave unhandled rejections.
  task.catch(()=>{});return task;
 }
 async setSession(s){
  if(!s.access_token||!s.refresh_token||!s.user?.id)throw new Error("Phiên đăng nhập không hợp lệ.");
  const next={url:this.config.url,access_token:s.access_token,refresh_token:s.refresh_token,user:{id:s.user.id,email:s.user.email},expires_at:s.expires_at||Math.floor(Date.now()/1000)+(s.expires_in||3600)};
  this.session=next;
  if(this.persistence){await this.queueNative(()=>this.persistence.write(next));this.sessionStore.removeItem(SESSION_KEY)}
  else this.sessionStore.setItem(SESSION_KEY,JSON.stringify(next));
 }
 async request(path,{method="GET",body,auth=false,headers={},retried=false}={}){
  if(!this.config)throw new Error("Chưa cấu hình Supabase.");
  if(auth)await this.ensureSession();
  const h={apikey:this.config.key,"Content-Type":"application/json",...headers};
  if(auth)h.Authorization="Bearer "+this.session.access_token;
  let response;try{response=await fetch(this.config.url+path,{method,headers:h,cache:"no-store",body:body===undefined?undefined:JSON.stringify(body),signal:AbortSignal.timeout(20000)})}catch(err){throw new Error("Không thể kết nối Supabase. Kiểm tra Internet và Project URL.")}
  let data=null;try{data=await response.json()}catch{}
  if(!response.ok){
   if(auth&&response.status===401&&!retried){await this.refresh();return this.request(path,{method,body,auth,headers,retried:true})}
   const err=new Error(data?.msg||data?.message||data?.error_description||data?.error||"Supabase lỗi HTTP "+response.status);err.status=response.status;err.code=data?.error_code||data?.code||"";throw err;
  }return data;
 }
 async ensureSession(){if(!this.session)throw new Error("Vui lòng đăng nhập.");if(this.session.expires_at<Math.floor(Date.now()/1000)+30)await this.refresh()}
 async refresh(){if(this.refreshing)return this.refreshing;if(!this.session)throw new Error("Phiên đã hết hạn. Vui lòng đăng nhập.");
  const original=this.session,epoch=this.sessionEpoch;
  this.refreshing=(async()=>{
   try{
    const data=await this.request("/auth/v1/token?grant_type=refresh_token",{method:"POST",body:{refresh_token:original.refresh_token}});
    if(epoch!==this.sessionEpoch||this.session!==original)throw Error("Phiên đăng nhập đã thay đổi.");
    await this.setSession(data);
   }catch(e){
    const revoked=[400,401,403].includes(e.status)&&(/^(refresh_token_not_found|refresh_token_already_used|session_not_found|session_expired|invalid_grant|user_not_found)$/.test(e.code)||/invalid refresh token|refresh token.*(not found|already used|expired|invalid)|session.*(not found|expired)/i.test(e.message));
    if(revoked&&epoch===this.sessionEpoch){await this.clearSession();throw Error("Phiên đã hết hạn hoặc bị thu hồi. Vui lòng đăng nhập lại.")}
    throw e;
   }
  })().finally(()=>{this.refreshing=null});
  return this.refreshing}
 async signIn(email,password){const data=await this.request("/auth/v1/token?grant_type=password",{method:"POST",body:{email,password}});await this.setSession(data)}
 async signUp(email,password){const data=await this.request("/auth/v1/signup",{method:"POST",body:{email,password}});if(data?.access_token){await this.setSession(data);return true}return false}
 async logout(){try{if(this.session)await this.request("/auth/v1/logout?scope=local",{method:"POST",auth:true})}finally{await this.clearSession()}}
 async rawList(){const all=[];for(let offset=0;;offset+=500){const rows=await this.request("/rest/v1/personal_events?select=*&order=id&limit=500&offset="+offset,{auth:true});if(!Array.isArray(rows))throw new Error("Không thể đọc bảng personal_events.");all.push(...rows);if(rows.length<500)return all}}
 async list(){return this.sync.list("personal_events",()=>this.rawList())}
 async checkSchema(){if(this.sync.ready)return true;try{await this.request("/rest/v1/personal_events?select=calendar_type,lunar_year,lunar_month,lunar_day,lunar_leap,wedding_relation,gift_amount,map_url,invitation_path,reminder_days,wedding_attended&limit=1",{auth:true});return true}catch(e){if(/column|schema cache/i.test(e.message))return false;throw e}}
 async checkRangeSchema(){if(this.sync.ready){this.rangeReady=true;return true}try{await this.request("/rest/v1/personal_events?select=event_end_date&limit=1",{auth:true});this.rangeReady=true;return true}catch(e){this.rangeReady=false;if(/column|schema cache/i.test(e.message))return false;throw e}}
 eventPayload(event){if(this.rangeReady||!Object.hasOwn(event,"event_end_date"))return event;if(event.event_end_date!=null)throw new Error("Hãy chạy migration-v3.8.sql để lưu sự kiện nhiều ngày.");const {event_end_date,...rest}=event;return rest}
 invitationPath(path){if(typeof path!=="string"||!path.startsWith(this.user?.id+"/")||!/^[0-9a-f-]{36}\/[0-9a-f-]{36}\.(jpg|png|webp)$/.test(path))throw new Error("Không có quyền truy cập thiệp.");return path.split("/").map(encodeURIComponent).join("/")}
 async storageRequest(path,{method="GET",body,type="application/json",raw=false,retried=false}={}){
  await this.ensureSession();const res=await fetch(this.config.url+"/storage/v1/object/"+path,{method,headers:{apikey:this.config.key,Authorization:"Bearer "+this.session.access_token,"Content-Type":type,"x-upsert":"false"},cache:"no-store",body,signal:AbortSignal.timeout(30000)});
  if(res.status===401&&!retried){await this.refresh();return this.storageRequest(path,{method,body,type,raw,retried:true})}
  if(!res.ok){let data;try{data=await res.json()}catch{}throw new Error(data?.message||data?.error||"Không thể truy cập Storage (HTTP "+res.status+").")}
  return raw?res.blob():null;
 }
 async uploadInvitation(file){const ext={"image/jpeg":"jpg","image/png":"png","image/webp":"webp"}[file.type];if(!ext||file.size>6000000||!file.size)throw new Error("Chọn ảnh JPEG, PNG hoặc WebP tối đa 6 MB.");const path=this.user.id+"/"+crypto.randomUUID()+"."+ext;await this.storageRequest("personal-event-invitations/"+this.invitationPath(path),{method:"POST",body:file,type:file.type});return path}
 async downloadInvitation(path){const blob=await this.storageRequest("authenticated/personal-event-invitations/"+this.invitationPath(path),{raw:true});if(!["image/jpeg","image/png","image/webp"].includes(blob.type))throw new Error("Định dạng ảnh không hợp lệ.");return blob}
 async deleteInvitation(path){this.invitationPath(path);await this.storageRequest("personal-event-invitations",{method:"DELETE",body:JSON.stringify({prefixes:[path]})})}
 // Only these application tables may be used by the generic data API.
 tablePath(table){if(!["personal_vault_profiles","personal_vault_records","personal_vehicles","personal_maintenance","personal_hub_records","personal_trash"].includes(table))throw new Error("Bảng không hợp lệ.");return "/rest/v1/"+table}
 async rawTableList(table){const path=this.tablePath(table),out=[];for(let offset=0;;offset+=500){const rows=await this.request(path+"?select=*&order="+(table==="personal_vault_profiles"?"user_id":"id")+"&limit=500&offset="+offset,{auth:true});if(!Array.isArray(rows))throw new Error("Không thể tải dữ liệu.");out.push(...rows);if(rows.length<500)return out}}
 async tableList(table){return this.sync.list(table,()=>this.rawTableList(table))}
 async tableInsert(table,data){if(this.sync.ready&&SYNC_TABLES.includes(table))return this.sync.mutate(table,"insert",null,null,data);const rows=await this.request(this.tablePath(table),{method:"POST",auth:true,headers:{Prefer:"return=representation"},body:{...data,user_id:this.user.id}});if(!Array.isArray(rows)||rows.length!==1)throw new Error("Không thể lưu dữ liệu.");return rows[0]}
 async tableUpdate(table,id,revision,data,archive=false){if(this.sync.ready&&SYNC_TABLES.includes(table))return this.sync.mutate(table,"update",id,revision,data,archive);const rows=await this.request(this.tablePath(table)+"?id=eq."+encodeURIComponent(id)+"&revision=eq."+Number(revision),{method:"PATCH",auth:true,headers:{Prefer:"return=representation"},body:{...data,revision:Number(revision)+1}});if(!Array.isArray(rows)||rows.length!==1)throw new Error("Dữ liệu đã thay đổi trên thiết bị khác. Đồng bộ lại trước khi sửa.");return rows[0]}
 async tableDelete(table,id,revision){if(this.sync.ready&&SYNC_TABLES.includes(table))return this.sync.mutate(table,"delete",id,revision);if(this.sync.ready&&table==="personal_vault_records")return this.request("/rest/v1/rpc/ssk_mutate",{method:"POST",auth:true,body:{p_op:crypto.randomUUID(),p_table:table,p_id:id,p_revision:revision,p_action:"delete",p_data:{},p_archive:false}});const rows=await this.request(this.tablePath(table)+"?id=eq."+encodeURIComponent(id)+"&revision=eq."+Number(revision),{method:"DELETE",auth:true,headers:{Prefer:"return=representation"}});if(!Array.isArray(rows)||rows.length!==1)throw new Error("Dữ liệu đã thay đổi. Đồng bộ lại trước khi xóa.")}
 async save(event,id){event=this.eventPayload(event);if(this.sync.ready){const old=this.sync.rows("personal_events").find(r=>r.id===id);return this.sync.mutate("personal_events",id?"update":"insert",id,old?.revision,event)}const update=Boolean(id), path="/rest/v1/personal_events"+(update?"?id=eq."+encodeURIComponent(id):"");const data=await this.request(path,{method:update?"PATCH":"POST",auth:true,headers:{Prefer:"return=representation"},body:update?event:{...event,user_id:this.user.id}});if(!Array.isArray(data)||data.length!==1)throw new Error("Không thể lưu sự kiện. Kiểm tra quyền truy cập.");return data[0]}
 async delete(id){if(this.sync.ready){const old=this.sync.rows("personal_events").find(r=>r.id===id);return this.sync.mutate("personal_events","delete",id,old?.revision)}const rows=await this.request("/rest/v1/personal_events?id=eq."+encodeURIComponent(id),{method:"DELETE",auth:true,headers:{Prefer:"return=representation"}});if(!Array.isArray(rows)||rows.length!==1)throw new Error("Không tìm thấy sự kiện hoặc không có quyền xóa.")}
 async import(rows){if(!rows.length)return [];if(this.sync.ready){const out=[];for(const row of rows)out.push(await this.save(row,null));return out}const data=await this.request("/rest/v1/personal_events",{method:"POST",auth:true,headers:{Prefer:"return=representation"},body:rows.map(e=>({...this.eventPayload(e),user_id:this.user.id}))});if(!Array.isArray(data)||data.length!==rows.length)throw new Error("Không thể nhập đầy đủ sự kiện.");return data}
}
