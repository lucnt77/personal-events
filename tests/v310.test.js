import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync,mkdtempSync,mkdirSync,copyFileSync,writeFileSync,rmSync} from "node:fs";
import {tmpdir} from "node:os";
import {join} from "node:path";
import {spawnSync} from "node:child_process";
import {createHash} from "node:crypto";
import {Cloud} from "../dist/cloud.js";
import {nativeSessionPersistence} from "../dist/native-auth.js";
import {validateBase,parseAndroidVersion} from "../scripts/prepare-update.mjs";
const config={url:"https://demo.supabase.co",key:"sb_publishable_testFixture"};
const sessionKey="so-su-kien.session.v1";
const mem=()=>{const m=new Map();return {getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,String(v)),removeItem:k=>m.delete(k)}};
const session=(token="refresh1",expires=9999999999)=>({url:config.url,access_token:"access-"+token,refresh_token:token,expires_at:expires,user:{id:"user-1",email:"test@example.com"}});
const store=()=>{let value=null;return {read:async()=>value,write:async s=>{value=structuredClone(s)},clear:async()=>{value=null}}};
const make=(persistence,old=mem())=>new Cloud({defaultConfig:config,local:mem(),session:old,persistence});
test("native persistent session restores across a cold start without password or browser storage",async()=>{
 const p=store(),old=mem(),c=make(p,old);await c.setSession({...session(),password:"never-store"});
 assert.equal(old.getItem(sessionKey),null);
 const saved=await p.read();assert.equal(saved.refresh_token,"refresh1");assert.equal(saved.password,undefined);
 const reopened=make(p);assert.equal(reopened.user,null);await reopened.restoreSession();assert.equal(reopened.user.id,"user-1");
 await reopened.clearSession();assert.equal(await p.read(),null);assert.equal((await make(p).restoreSession()),null);
});
test("migrate prior WebView session only after native persistence succeeds",async()=>{
 const p=store(),old=mem();old.setItem(sessionKey,JSON.stringify(session()));const c=make(p,old);
 await c.restoreSession();assert.equal((await p.read()).refresh_token,"refresh1");assert.equal(old.getItem(sessionKey),null);
});
test("refresh is single flight, rotates and persists credentials; transient failures retain session",async()=>{
 const p=store(),c=make(p);await c.setSession(session("old",1));let calls=0;
 c.request=async()=>{calls++;return session("new")};
 await Promise.all([c.ensureSession(),c.ensureSession(),c.ensureSession()]);
 assert.equal(calls,1);assert.equal((await p.read()).refresh_token,"new");
 c.request=async()=>{throw Error("network")};await assert.rejects(c.refresh(),/network/);assert.equal((await p.read()).refresh_token,"new");
 c.request=async()=>{const e=new Error("Invalid Refresh Token");e.status=400;e.code="refresh_token_not_found";throw e};
 await assert.rejects(c.refresh(),/đăng nhập lại/);assert.equal(await p.read(),null);assert.equal(c.user,null);
});
test("native bridge dispatches only typed auth requests and awaits matching reply",async()=>{
 let listener,seen;
 const bridge={addEventListener:(type,fn)=>{assert.equal(type,"message");listener=fn},postMessage:s=>{seen=JSON.parse(s);listener({data:JSON.stringify({channel:"ssk-auth",id:seen.id,ok:true,data:session()})})}};
 const p=nativeSessionPersistence(bridge);assert.equal((await p.read()).user.id,"user-1");assert.equal(seen.type,"auth-read");
});
test("update publishing creates deterministic metadata and checksum without embedding package in source",()=>{
 const temp=mkdtempSync(join(tmpdir(),"ssk-update-test-"));
 try{
  for(const d of ["scripts","dist","android/app/build/outputs/apk/release"])mkdirSync(join(temp,d),{recursive:true});
  copyFileSync(new URL("../scripts/prepare-update.mjs",import.meta.url),join(temp,"scripts","prepare-update.mjs"));
  const gradle=readFileSync(new URL("../android/app/build.gradle",import.meta.url),"utf8");writeFileSync(join(temp,"android/app/build.gradle"),gradle);
  const bytes=Buffer.from("test fixture, not a real APK");writeFileSync(join(temp,"android/app/build/outputs/apk/release/app-release.apk"),bytes);
  const script=join(temp,"scripts","prepare-update.mjs");
  const a=spawnSync(process.execPath,[script,"configure"],{env:{...process.env,SSK_UPDATE_BASE_URL:"https://test.github.io/ssk/"},encoding:"utf8"});assert.equal(a.status,0,a.stderr);
  const b=spawnSync(process.execPath,[script,"publish"],{encoding:"utf8"});assert.equal(b.status,0,b.stderr);
  const f=JSON.parse(readFileSync(join(temp,"dist/updates/latest.json"),"utf8"));assert.equal(f.versionCode,parseAndroidVersion(gradle).versionCode);assert.equal(f.sha256,createHash("sha256").update(bytes).digest("hex"));assert.equal(f.size,bytes.length);assert.equal(f.apk,"SoSuKien.apk");
  assert.throws(()=>validateBase("http://test.github.io/ssk"));assert.throws(()=>validateBase("https://user@x.example/ssk"));
 }finally{rmSync(temp,{recursive:true,force:true})}
});
test("Android update and auth paths are isolated, signature checks and signing secrets are required",()=>{
 const root=new URL("../android/app/src/main/",import.meta.url);
 const read=n=>readFileSync(new URL(n,root),"utf8");
 const auth=read("java/vn/sosukien/mobile/AuthStore.java"),u=read("java/vn/sosukien/mobile/AppUpdater.java"),a=read("java/vn/sosukien/mobile/MainActivity.java");
 assert.match(auth,/AES\/GCM\/NoPadding/);assert.match(auth,/ssk_secure_auth/);assert.match(auth,/deleteEntry\(ALIAS\)/);
 assert.match(a,/handleAuth\(msg,reply\)/);assert.match(a,/!isMainFrame/);
 assert.match(u,/setInstanceFollowRedirects\(false\)/);assert.match(u,/SHA-256/);assert.match(u,/getPackageArchiveInfo/);assert.match(u,/getApkContentsSigners/);assert.match(u,/canRequestPackageInstalls/);assert.match(u,/ACTION_INSTALL_PACKAGE/);
 const wf=readFileSync(new URL("../.github/workflows/pages.yml",import.meta.url),"utf8");assert.match(wf,/secrets.SSK_KEYSTORE_B64/);assert.match(wf,/assembleRelease/);assert.match(wf,/apksigner" verify/);assert.match(wf,/prepare-update.mjs publish/);
});
