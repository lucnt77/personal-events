// Web Crypto only: no third-party scripts, no key material stored by the application.
const enc=new TextEncoder(),dec=new TextDecoder("utf-8",{fatal:true});
export const ITERATIONS=600000;
export const randomBytes=n=>crypto.getRandomValues(new Uint8Array(n));
export function b64(buf){let s="";for(const n of new Uint8Array(buf))s+=String.fromCharCode(n);return btoa(s)}
export function unb64(s){return Uint8Array.from(atob(s),c=>c.charCodeAt(0))}
export async function deriveKey(password,salt,iterations=ITERATIONS){
 if(typeof password!=="string"||!password.length||password.length>1024||iterations!==ITERATIONS||unb64(salt).length!==16)throw Error("Thông số mã hóa không hợp lệ.");
 const raw=await crypto.subtle.importKey("raw",enc.encode(password),"PBKDF2",false,["deriveKey"]);
 return crypto.subtle.deriveKey({name:"PBKDF2",salt:unb64(salt),iterations,hash:"SHA-256"},raw,{name:"AES-GCM",length:256},false,["encrypt","decrypt"]);
}
export function aad(user,id){return "sosukien:vault:v1:"+user+":"+id}
export async function encryptJSON(key,value,context){const iv=randomBytes(12),ciphertext=await crypto.subtle.encrypt({name:"AES-GCM",iv,additionalData:enc.encode(context),tagLength:128},key,enc.encode(JSON.stringify(value)));return {iv:b64(iv),ciphertext:b64(ciphertext)}}
export async function decryptJSON(key,row,context){const iv=unb64(row.iv);if(iv.length!==12)throw Error("IV không hợp lệ.");const plain=await crypto.subtle.decrypt({name:"AES-GCM",iv,additionalData:enc.encode(context),tagLength:128},key,unb64(row.ciphertext));return JSON.parse(dec.decode(plain))}
export async function createProfile(password,user){if(password.length<12||password.length>1024)throw Error("Master Password cần ít nhất 12 ký tự.");const salt=b64(randomBytes(16)),key=await deriveKey(password,salt),v=await encryptJSON(key,{version:1,check:"Sổ Sự Kiện vault"},aad(user,"profile"));return {key,profile:{salt,iterations:ITERATIONS,verifier_iv:v.iv,verifier_ciphertext:v.ciphertext}}}
export async function unlockProfile(password,user,profile){try{const key=await deriveKey(password,profile.salt,profile.iterations);const v=await decryptJSON(key,{iv:profile.verifier_iv,ciphertext:profile.verifier_ciphertext},aad(user,"profile"));if(v.version!==1||v.check!=="Sổ Sự Kiện vault")throw Error();return key}catch{throw Error("Master Password không đúng hoặc kho bị lỗi.")}}
export const VAULT_CATEGORIES=["Cá nhân","Công việc","Gia đình","Mạng xã hội","Tài chính","Khác"];
export function normalizeSecret(value){const title=String(value.title||"").trim(),category=String(value.category||"Cá nhân"),username=String(value.username||"").trim(),password=String(value.password??""),website=String(value.website||"").trim(),notes=String(value.notes||"").trim();if(!title||title.length>120||!VAULT_CATEGORIES.includes(category)||username.length>300||password.length<1||password.length>2048||website.length>500||notes.length>2000)throw Error("Kiểm tra tiêu đề, mật khẩu và độ dài các trường.");return {title,category,username,password,website,notes}}
export function generatePassword(length=24){const letters="ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789!@#$%^&*-_+";let s="";while(s.length<length){for(const b of randomBytes(32)){if(b<256-(256%letters.length))s+=letters[b%letters.length];if(s.length===length)break}}return s}
