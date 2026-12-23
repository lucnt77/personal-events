// Vietnamese astronomical lunisolar calendar, UTC+7 (105°E).
// Month rules: new moon civil day starts a month, month 11 contains winter
// solstice, first month without a principal term in a 13-month cycle is leap.
// Astronomy: Meeus, Astronomical Algorithms (2nd ed.), chapters 25 and 49.
// Supported civil dates: 1900–2100; modern Vietnamese calendar convention.
const DAY=86400000, EPOCH=2440588, ZONE=7/24, R=Math.PI/180;
const sin=x=>Math.sin(x*R), cos=x=>Math.cos(x*R), norm=x=>((x%360)+360)%360;
const jdFromDate=(y,m,d)=>Math.floor(Date.UTC(y,m-1,d)/DAY)+EPOCH;
const dateFromJD=j=>new Date((j-EPOCH)*DAY);
const keyFromJD=j=>dateFromJD(j).toISOString().slice(0,10);
const jdFromKey=k=>{if(!/^\d{4}-\d{2}-\d{2}$/.test(k))return NaN;const [y,m,d]=k.split("-").map(Number),jd=jdFromDate(y,m,d);return keyFromJD(jd)===k?jd:NaN};
export const MIN_YEAR=1900,MAX_YEAR=2100;
function deltaT(year){
 const t=year-2000;
 if(year<1920){let u=year-1900;return -2.79+1.494119*u-0.0598939*u*u+0.0061966*u**3-0.000197*u**4}
 if(year<1941){let u=year-1920;return 21.20+0.84493*u-0.076100*u*u+0.0020936*u**3}
 if(year<1961){let u=year-1950;return 29.07+0.407*u-u*u/233+u**3/2547}
 if(year<1986){let u=year-1975;return 45.45+1.067*u-u*u/260-u**3/718}
 if(year<2005){return 63.86+0.3345*t-0.060374*t*t+0.0017275*t**3+0.000651814*t**4+0.00002373599*t**5}
 if(year<2050)return 62.92+0.32217*t+0.005589*t*t;
 return -20+32*((year-1820)/100)**2-0.5628*(2150-year);
}
function newMoon(k){
 const t=k/1236.85,t2=t*t,t3=t2*t,t4=t3*t;
 const mean=2451550.09765+29.530588853*k+0.0001337*t2-0.000000150*t3+0.00000000073*t4;
 const e=1-0.002516*t-0.0000074*t2;
 const m=2.5534+29.10535670*k-0.0000014*t2-0.00000011*t3;
 const mp=201.5643+385.81693528*k+0.0107582*t2+0.00001238*t3-0.000000058*t4;
 const f=160.7108+390.67050284*k-0.0016118*t2-0.00000227*t3+0.000000011*t4;
 const om=124.7746-1.56375580*k+0.0020672*t2+0.00000215*t3;
 let correction=-0.40720*sin(mp)+0.17241*e*sin(m)+0.01608*sin(2*mp)+0.01039*sin(2*f)+0.00739*e*sin(mp-m)-0.00514*e*sin(mp+m)+0.00208*e*e*sin(2*m)-0.00111*sin(mp-2*f)-0.00057*sin(mp+2*f)+0.00056*e*sin(2*mp+m)-0.00042*sin(3*mp)+0.00042*e*sin(m+2*f)+0.00038*e*sin(m-2*f)-0.00024*e*sin(2*mp-m)-0.00017*sin(om)-0.00007*sin(mp+2*m)+0.00004*sin(2*mp-2*f)+0.00004*sin(3*m)+0.00003*sin(mp+m-2*f)+0.00003*sin(2*mp+2*f)-0.00003*sin(mp+m+2*f)+0.00003*sin(mp-m+2*f)-0.00002*sin(mp-m-2*f)-0.00002*sin(3*mp+m)+0.00002*sin(4*mp);
 const terms=[[0.000325,299.77,0.107408,-0.009173],[0.000165,251.88,0.016321,0],[0.000164,251.83,26.651886,0],[0.000126,349.42,36.412478,0],[0.000110,84.66,18.206239,0],[0.000062,141.74,53.303771,0],[0.000060,207.14,2.453732,0],[0.000056,154.84,7.306860,0],[0.000047,34.52,27.261239,0],[0.000042,207.19,0.121824,0],[0.000040,291.34,1.844379,0],[0.000037,161.72,24.198154,0],[0.000035,239.56,25.513099,0],[0.000023,331.55,3.592518,0]];
 for(const [amp,a,b,c] of terms)correction+=amp*sin(a+b*k+c*t2);
 return Math.floor(mean+correction-deltaT(2000+k*29.530588853/365.2425)/86400+0.5+ZONE);
}
function sunLongitude(ut){
 const tt=ut+deltaT(2000+(ut-2451545)/365.2425)/86400;
 const t=(tt-2451545)/36525,t2=t*t,t3=t2*t;
 const l=280.46646+36000.76983*t+0.0003032*t2,m=357.52911+35999.05029*t-0.0001537*t2+t3/24490000;
 return norm(l+(1.914602-0.004817*t-0.000014*t2)*sin(m)+(0.019993-0.000101*t)*sin(2*m)+0.000289*sin(3*m)-0.00569-0.00478*sin(125.04-1934.136*t));
}
const sector=d=>Math.floor(sunLongitude(d-0.5-ZONE)/30);
function solsticeDay(y){let lo=jdFromDate(y,12,18)-0.5,hi=jdFromDate(y,12,25)-0.5;for(let i=0;i<30;i++){let mid=(lo+hi)/2;if(sunLongitude(mid)<270)lo=mid;else hi=mid}return Math.floor((lo+hi)/2+0.5+ZONE)}
let monthsCache=null,lunarLookup=null;
function table(){
 if(monthsCache)return monthsCache;
 const moons=[];for(let k=-1300;k<=1300;k++)moons.push(newMoon(k));
 const lastMoon=d=>{let lo=0,hi=moons.length-1;while(lo<hi){let mid=Math.ceil((lo+hi)/2);if(moons[mid]<=d)lo=mid;else hi=mid-1}return lo};
 const records=[];
 for(let y=1898;y<=2101;y++){
  const start=lastMoon(solsticeDay(y)),end=lastMoon(solsticeDay(y+1)),count=end-start;
  if(![12,13].includes(count))throw new Error("Không thể xác định năm âm lịch "+y);
  let leap=-1;
  if(count===13){for(let j=1;j<count;j++)if(sector(moons[start+j])===sector(moons[start+j+1])){leap=j;break}if(leap<0)throw new Error("Không thể xác định tháng nhuận");}
  let m=11,ly=y;
  for(let j=0;j<count;j++){
   if(j>0&&j!==leap){m=m%12+1;if(m===1)ly++}
   records.push({year:ly,month:m,leap:j===leap,start:moons[start+j],length:moons[start+j+1]-moons[start+j]});
  }
 }
 lunarLookup=new Map(records.map((m,i)=>[m.year+"-"+m.month+"-"+Number(m.leap),i]));monthsCache=records;return records;
}
function getIndex(jd){const t=table();let lo=0,hi=t.length-1;if(jd<t[0].start||jd>=t.at(-1).start+t.at(-1).length)return -1;while(lo<hi){let mid=Math.ceil((lo+hi)/2);if(t[mid].start<=jd)lo=mid;else hi=mid-1}return lo;}
export function solarToLunar(key){let jd=jdFromKey(key);if(!Number.isFinite(jd)||key<"1900-01-01"||key>"2100-12-31")return null;let idx=getIndex(jd),m=table()[idx];return m?{year:m.year,month:m.month,day:jd-m.start+1,leap:m.leap,length:m.length,index:idx}:null}
export function lunarMonths(year){table();return monthsCache.filter(m=>m.year===Number(year)).map(m=>({...m}))}
export function lunarToSolar(year,month,day,leap=false,{clamp=false}={}){table();const i=lunarLookup.get(Number(year)+"-"+Number(month)+"-"+Number(Boolean(leap)));const m=monthsCache[i],d=Number(day);if(!m||!Number.isInteger(d)||d<1||(!clamp&&d>m.length))return null;const key=keyFromJD(m.start+Math.min(d,m.length)-1);return key>="1900-01-01"&&key<="2100-12-31"?key:null}
export function lunarMonthDate(index,day){const m=table()[index];return m?lunarToSolar(m.year,m.month,day,m.leap,{clamp:true}):null}
export function lunarYearDate(year,month,day,leap){return (leap?lunarToSolar(year,month,day,true,{clamp:true}):null)||lunarToSolar(year,month,day,false,{clamp:true})}
export function lunarLabel(key){let l=solarToLunar(key);return l?l.day+"/"+l.month+(l.leap?"N":"")+" âm":""}
