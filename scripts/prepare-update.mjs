import {readFile,writeFile,mkdir,stat,copyFile,appendFile} from "node:fs/promises";
import {createHash} from "node:crypto";
import {pathToFileURL} from "node:url";
const root=new URL("../",import.meta.url);
const path=(s)=>new URL(s,root);
export function validateBase(raw){
 const u=new URL(raw);
 if(u.protocol!=="https:"||u.username||u.password||u.port||u.search||u.hash||u.pathname.includes(".."))throw Error("Use the HTTPS GitHub Pages base URL");
 return u.href.replace(/\/+$/,"");
}
export function parseAndroidVersion(gradle){
 const versionCode=Number(gradle.match(/\bversionCode\s+(\d+)/)?.[1]),versionName=gradle.match(/\bversionName\s+'([\d.]+)'/)?.[1],packageName=gradle.match(/\bapplicationId\s+'([^']+)'/)?.[1];
 if(!Number.isSafeInteger(versionCode)||versionCode<1||!/^\d+\.\d+(\.\d+)?$/.test(versionName||"")||packageName!=="vn.sosukien.mobile")throw Error("Invalid Android version/package");
 return {versionCode,versionName,packageName};
}
async function main(){
 const mode=process.argv[2], metadata=parseAndroidVersion(await readFile(path("android/app/build.gradle"),"utf8"));
 if(mode==="configure"){
  const baseUrl=validateBase(process.env.SSK_UPDATE_BASE_URL||"");
  await writeFile(path("dist/android-update-config.json"),JSON.stringify({baseUrl},null,2)+"\n");
  console.log("Configured Android update feed:",baseUrl+"/updates/latest.json");
 }else if(mode==="publish"){
  const cfg=JSON.parse(await readFile(path("dist/android-update-config.json"),"utf8"));validateBase(cfg.baseUrl);
  const apk=path("android/app/build/outputs/apk/release/app-release.apk");
  const size=(await stat(apk)).size;if(size<1||size>100*1024*1024)throw Error("APK too large");
  const sha256=createHash("sha256").update(await readFile(apk)).digest("hex");
  await mkdir(path("dist/updates/"),{recursive:true});
  await copyFile(apk,path("dist/updates/SoSuKien.apk"));
  const notes=(await readFile(path("dist/update-notes.txt"),"utf8").catch(()=>"Cải tiến và sửa lỗi.")).trim().slice(0,600);
  await writeFile(path("dist/updates/latest.json"),JSON.stringify({...metadata,sha256,size,apk:"SoSuKien.apk",notes},null,2)+"\n");
  console.log("Published signed APK update metadata:",metadata.versionName);
 }else if(mode==="version")console.log(metadata.versionName);
 else throw Error("Use configure, publish or version");
}
if(process.argv[1]&&pathToFileURL(process.argv[1]).href===import.meta.url)await main();
