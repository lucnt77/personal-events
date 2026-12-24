// Account-scoped, durable optimistic queue; server RPC is idempotent.
export const SYNC_TABLES=["personal_events","personal_vehicles","personal_maintenance","personal_hub_records"];
export const transient=e=>!e.status&&/kết nối|network|fetch|timeout|offline/i.test(String(e.message))||[408,429,502,503,504].includes(e.status);
export class SyncV4{
 constructor(cloud){this.cloud=cloud;this.storage=cloud.localStore;this.key="";this.doc=null;this.running=null;this.offline=false;this.error="";}
 scope(){const key="ssk.v4:"+this.cloud.config?.url+":"+this.cloud.user?.id;if(!this.cloud.user)throw Error("Cần đăng nhập.");if(this.key!==key){this.key=key;this.offline=false;this.error="";}this.doc=JSON.parse(this.storage.getItem(key)||"null")||{ready:false,rows:{},queue:[]};return this.doc}
 save(next){this.storage.setItem(this.key,JSON.stringify(next));this.doc=next;}
 patch(fn){const next=structuredClone(this.scope());fn(next);this.save(next);}
 async probe(){const d=this.scope();try{
 await this.cloud.request("/rest/v1/personal_events?select=revision,reminder_offsets,reminder_time&limit=0",{auth:true});
 await this.cloud.request("/rest/v1/personal_hub_records?select=id&limit=0",{auth:true});
 await this.cloud.request("/rest/v1/personal_trash?select=id&limit=0",{auth:true});
 this.patch(x=>x.ready=true);return true;
 }catch(e){if(transient(e)&&d.ready){this.offline=true;return true}if(/column|schema cache|relation|does not exist/i.test(e.message)||e.status===404){this.patch(x=>x.ready=false);return false}throw e}}
 get ready(){return !!this.cloud.user&&this.scope().ready}
 get pending(){return this.cloud.user?this.scope().queue.length:0}
 rows(table){const d=this.scope();return d.rows[table]||[]}
 async list(table,raw){
  if(!this.ready||!SYNC_TABLES.includes(table))return raw();
  await this.flush();const d=this.scope();
  if(d.queue.some(o=>o.p_table===table)&&Object.hasOwn(d.rows,table))return structuredClone(d.rows[table]);
  try{const rows=await raw();this.patch(x=>{if(!x.queue.some(o=>o.p_table===table))x.rows[table]=rows});this.offline=false;return structuredClone(this.rows(table))}catch(e){if(!transient(e)||!Object.hasOwn(d.rows,table))throw e;this.offline=true;return structuredClone(d.rows[table]);}
 }
 async mutate(table,action,id,revision,data={},archive=false){
  const d=this.scope();if(!this.ready)throw Error("Chạy migration v4.0 trước.");
  if(!Object.hasOwn(d.rows,table))throw Error("Hãy đồng bộ bảng này trước khi chỉnh sửa.");
  id=id||crypto.randomUUID();const op={p_op:crypto.randomUUID(),p_table:table,p_id:id,p_revision:revision??null,p_action:action,p_data:data,p_archive:archive};
  const old=d.rows[table].find(r=>r.id===id);
  if(action!=="insert"&&(!old||Number(old.revision)!==Number(revision)))throw Error("Dữ liệu đã đổi. Đồng bộ lại.");
  const row={...old,...data,id,user_id:this.cloud.user.id,revision:action==="insert"?0:Number(revision)+1,updated_at:new Date().toISOString()};
  this.patch(x=>{x.queue.push(op);x.rows[table]=action==="delete"?x.rows[table].filter(r=>r.id!==id):[...x.rows[table].filter(r=>r.id!==id),row]});
  await this.flush();
  return this.rows(table).find(r=>r.id===id)||row;
 }
 async batch(mutations){
  const d=this.scope();if(!this.ready||!mutations.length)throw Error("Chưa có dữ liệu.");
  this.patch(x=>{for(const m of mutations){if(!Object.hasOwn(x.rows,m.table))throw Error("Hãy đồng bộ dữ liệu trước.");const id=m.id||crypto.randomUUID(),old=x.rows[m.table].find(r=>r.id===id);if(m.id&&(!old||old.revision!==m.revision))throw Error("Dữ liệu đã thay đổi.");const op={p_op:crypto.randomUUID(),p_table:m.table,p_id:id,p_revision:m.revision??null,p_action:m.id?"update":"insert",p_data:m.data,p_archive:false};const row={...old,...m.data,id,user_id:this.cloud.user.id,revision:m.id?Number(m.revision)+1:0};x.queue.push(op);x.rows[m.table]=[...x.rows[m.table].filter(r=>r.id!==id),row]}});
  await this.flush()
 }
 async flush(){
  if(!this.ready)return;if(this.running)return this.running;
  const key=this.key,owner=this.cloud.user.id;
  this.running=(async()=>{while(this.key===key&&this.cloud.user?.id===owner&&this.scope().queue.length){
   const op=this.scope().queue[0];
   try{const result=await this.cloud.request("/rest/v1/rpc/ssk_mutate",{method:"POST",auth:true,body:op});
    if(this.cloud.user?.id!==owner||this.key!==key)return;
    if(!result||result.id!==op.p_id)throw Error("Phản hồi đồng bộ không hợp lệ.");
    this.patch(x=>{x.queue=x.queue.filter(o=>o.p_op!==op.p_op);if(op.p_action!=="delete"&&!x.queue.some(o=>o.p_table===op.p_table&&o.p_id===op.p_id)){x.rows[op.p_table]=[...x.rows[op.p_table].filter(r=>r.id!==op.p_id),result]}});
    this.offline=false;this.error="";
   }catch(e){if(transient(e)){this.offline=true;break}this.error=e.message;break}
  }})().finally(()=>this.running=null);return this.running
 }
 async discard(){if(this.running)await this.running;this.patch(x=>{x.queue=[];x.rows={}});this.error="";}
 async restore(trash){if(this.pending)throw Error("Đồng bộ các thay đổi đang chờ trước khi khôi phục.");const result=await this.cloud.request("/rest/v1/rpc/ssk_mutate",{method:"POST",auth:true,body:{p_op:crypto.randomUUID(),p_table:trash.source_table,p_id:trash.id,p_revision:null,p_action:"restore",p_data:{},p_archive:false}});this.patch(x=>{delete x.rows[trash.source_table]});return result}
}
