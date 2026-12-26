import { fetchRows } from './neis.mjs';
import { config } from './config.js';
const $=s=>document.querySelector(s);
const esc=v=>String(v??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const icon=name=>'<svg class="i" aria-hidden="true"><use href="#i-'+name+'"/></svg>';
// --- 차트 부품 (라이브러리 없음, 인라인 SVG). CSP 때문에 색은 클래스, 길이는 SVG 속성으로만 표현한다.
// 비율은 늘 소수 한 자리 문자열('25.0')로 통일한다(호출처는 모두 '%'를 붙이는 문자열 맥락).
const pct=(n,total)=>total?(n/total*100).toFixed(1):'0.0';
// 작은 학교급도 사라지지 않게 양쪽 틈을 호 길이에 맞춘다. 가운데는 가리킨 학교급의 비중을 보여 준다.
function donutChart(rows,total){
 const circumference=2*Math.PI*70,live=rows.filter(r=>r.n>0);
 let offset=0;
 const center=(value,sub)=>`<text x="80" y="82" class="donut-value">${esc(value)}</text><text x="80" y="104" class="donut-sub">${esc(sub)}</text>`;
 const arcs=live.map(({t,n,cls})=>{
  const length=circumference*n/total,gap=live.length>1?Math.min(3,length*.35):0;
  const start=offset+gap/2;
  offset+=length;
  return `<g class="donut-part"><circle class="donut-seg ${esc(cls)}" r="70" cx="80" cy="80" transform="rotate(-90 80 80)" stroke-dasharray="${length-gap} ${circumference}" stroke-dashoffset="${-start}"><title>${esc(t)} ${fmt(n)}개교 (${pct(n,total)}%)</title></circle><g class="donut-detail">${center(pct(n,total)+'%',t)}</g></g>`;
 });
 return `<div class="donut"><svg viewBox="0 0 160 160" text-anchor="middle" role="img" aria-label="학교급별 학교 수, 전체 ${fmt(total)}개교">${arcs.join('')}<g class="donut-total">${center(fmt(total),'개교')}</g></svg></div>`;
}
// 두 열(cols=2)일 때는 순위를 열 단위로 나눈다(왼쪽 열 1~10위, 오른쪽 열 11~20위). 눈금(max)은 두 열이 공유한다.
function barChart({rows,unit='',cls='accent',max,cols=1}){
 const top=max||Math.max(1,...rows.map(r=>r.value||0));
 const row=r=>{
  const width=(r.value/top*100).toFixed(2),c=esc(r.cls||(r.muted?'neutral':cls));
  return `<div class="bar-row${r.muted?' is-muted':''}" title="${esc(r.label)} ${fmt(r.value)}${esc(unit)}${r.hint?' · '+esc(r.hint):''}"><span class="bar-label">${esc(r.label)}</span><svg class="bar-track" height="9" width="100%" aria-hidden="true"><rect class="bar-fill ${c}" width="${width}%" height="9" rx="4.5"/></svg><b class="bar-value">${fmt(r.value)}<small>${esc(unit)}</small></b></div>`;
 };
 if(cols>1){const half=Math.ceil(rows.length/2);return `<div class="bars cols-2"><div class="bars">${rows.slice(0,half).map(row).join('')}</div><div class="bars">${rows.slice(half).map(row).join('')}</div></div>`;}
 return `<div class="bars">${rows.map(row).join('')}</div>`;
}
// span: 12칸 격자에서 차지하는 칸 수(한눈에 보기·시도교육청 화면 공통).
function chartCard({title,caption,body,note,wide,span}){return `<article class="chart-card span-${span||(wide?12:4)}"><header><h3>${esc(title)}</h3>${caption?`<span>${esc(caption)}</span>`:''}</header>${body}${note?`<footer>${note}</footer>`:''}</article>`;}
const kpiCell=(label,value,unit,sub)=>`<div class="kpi"><span class="kpi-label">${label}</span><strong>${value}${value!=='—'&&unit?`<small${unit==='%'?' class="tight"':''}>${unit}</small>`:''}</strong><span class="kpi-sub">${sub||''}</span></div>`;
const chartEmpty=(text,iconName='calendar')=>`<div class="chart-empty">${icon(iconName)}<p>${esc(text)}</p></div>`;

const offices={B10:'서울특별시교육청',C10:'부산광역시교육청',D10:'대구광역시교육청',E10:'인천광역시교육청',F10:'광주광역시교육청',G10:'대전광역시교육청',H10:'울산광역시교육청',I10:'세종특별자치시교육청',J10:'경기도교육청',K10:'강원특별자치도교육청',M10:'충청북도교육청',N10:'충청남도교육청',P10:'전북특별자치도교육청',Q10:'전라남도교육청',R10:'경상북도교육청',S10:'경상남도교육청',T10:'제주특별자치도교육청'};
const types=['전체','초등학교','중학교','고등학교','특수학교'];
const color=t=>({'초등학교':'elementary','중학교':'middle','고등학교':'high','특수학교':'special'}[t]||'');
const gangwonDistricts=['춘천시','원주시','강릉시','동해시','태백시','속초시','삼척시','홍천군','횡성군','영월군','평창군','정선군','철원군','화천군','양구군','인제군','고성군','양양군'];
const districtOf=s=>{const parts=(s.ORG_RDNMA||'').trim().split(/\s+/);return s.ATPT_OFCDC_SC_CODE==='I10'?'세종시':parts[1]||'지역 미분류';};
let scheduleController=null;
let mode='server';
const direct={key:'',shared:String(config?.key||'')};
const activeKey=()=>direct.key||direct.shared;
try{direct.key=localStorage.getItem('neisKey')||'';}catch{}
const eventCache=new Map();
const classCache=new Map();
const ay=()=>String(now.getMonth()+1>=3?now.getFullYear():now.getFullYear()-1);
const classKey=s=>s.ATPT_OFCDC_SC_CODE+s.SD_SCHUL_CODE+ay();
const classTotal=s=>classCache.get(classKey(s))?.total;
// 학년별 막대 라벨: 특수학교처럼 과정(초·중·고·전공과)이 여럿이면 과정+학년(초1·고3)으로 나눈다.
const courseOrder=['유치원','초등학교','중학교','고등학교'],courseShort={'유치원':'유','초등학교':'초','중학교':'중','고등학교':'고'};
function summarizeClasses(rows){const byGrade=new Map();for(const r of rows){const g=r.GRADE||'기타';const info=byGrade.get(g)||{count:0,names:[],tracks:new Set()};info.count++;info.names.push(String(r.CLASS_NM??''));const t=[r.ORD_SC_NM,r.DDDEP_NM].filter(x=>x&&!['일반계','일반학과','공통과정'].includes(x)).join(' · ');if(t)info.tracks.add(t);byGrade.set(g,info);}for(const info of byGrade.values())info.names.sort((a,b)=>a.localeCompare(b,'ko',{numeric:true}));
 const multi=new Set(rows.map(r=>r.SCHUL_CRSE_SC_NM).filter(Boolean)).size>1,bars=new Map();
 for(const r of rows){const course=r.SCHUL_CRSE_SC_NM||'',g=String(r.GRADE||'기타'),label=multi?(courseShort[course]?courseShort[course]+g:course.replace(/과$/,'')||g):g==='기타'?'기타':g+'학년',ci=courseOrder.indexOf(course);const bar=bars.get(label)||{label,count:0,order:(ci<0?9:ci)*100+(Number(g)||99)};bar.count++;bars.set(label,bar);}
 return {total:rows.length?rows.length:null,byGrade,bars:[...bars.values()].sort((a,b)=>a.order-b.order)};}
const alrimiCache=new Map(),alrimiStats=new Map(),alrimiStaff=new Map(),alrimiTried=new Map();let alrimiError='',alrimiReady=null,alrimiProbe=null,regionsPromise=null,sidoWide=null;
const kindCodes={'초등학교':'02','중학교':'03','고등학교':'04','특수학교':'05'};
const alrimiBase=()=>mode==='direct'?String(config?.apiBase||'').replace(/\/+$/,''):'';
// 학교알리미 공시 스냅숏(public/alrimi/, npm run fetch:alrimi로 국내에서 수집해 커밋)이 있으면 중계 서버보다 먼저 쓴다.
// 학교알리미가 Cloudflare 등 해외 클라우드 접속을 대부분 끊어 Worker 실시간 중계가 불안정했기 때문이다.
let snapshotIndex=null,snapshotPromise=null;const snapshotFiles=new Map();
const alrimiSnapshot=()=>snapshotPromise??=fetch('alrimi/index.json',{cache:'no-cache'}).then(r=>r.ok&&(r.headers.get('content-type')||'').includes('json')?r.json():null).then(d=>snapshotIndex=d?.files?d:null).catch(()=>null);
async function snapshotRows(apiType,sido,kind){
 const id=sido+'-'+kind;if(!snapshotIndex?.files?.[id])return {rows:[],year:'',noData:true};
 if(!snapshotFiles.has(id))snapshotFiles.set(id,fetch('alrimi/'+id+'.json').then(r=>{if(!r.ok)throw new Error('학교알리미 공시 자료 파일을 불러오지 못했습니다.');return r.json();}).catch(error=>{snapshotFiles.delete(id);throw error;}));
 const data=await snapshotFiles.get(id);return apiType==='22'?{rows:data.staff||[],year:data.staffYear||data.year}:{rows:data.students||[],year:data.year,history:data.history,more:data.more};
}
const alrimiEnabled=()=>!!snapshotIndex||mode==='server'||!!alrimiBase();
// --- 브라우저 영구 캐시(IndexedDB): 학교 목록(교육청별)과 지역·달 단위 일정·학급 묶음을 저장해 다음 방문 때 NEIS를 기다리지 않고 바로 그린다.
// 공용 인증키의 NEIS 호출 한도를 아끼는 목적도 있다. 저장소를 못 쓰는 환경(사생활 보호 모드 등)에서는 조용히 건너뛴다.
const store={db:null,
 open(){return this.db??=new Promise(res=>{try{const q=indexedDB.open('school-dashboard',1);q.onupgradeneeded=()=>q.result.createObjectStore('kv');q.onsuccess=()=>res(q.result);q.onerror=q.onblocked=()=>res(null);}catch{res(null);}});},
 async get(key){const db=await this.open();if(!db)return null;return new Promise(res=>{try{const q=db.transaction('kv').objectStore('kv').get(key);q.onsuccess=()=>res(q.result??null);q.onerror=()=>res(null);}catch{res(null);}});},
 async set(key,value){const db=await this.open();if(!db)return;try{db.transaction('kv','readwrite').objectStore('kv').put(value,key);}catch{}}};
// 학교 목록은 7일 안이면 저장본을 바로 쓰고 하루가 지났으면 뒤에서 새로 받는다. 일정·학급은 24시간 안이면 저장본을 쓴다(새로고침 버튼은 늘 새로 받는다).
const schoolsTtl=7*24*3600e3,refreshAfter=24*3600e3,eventTtl=24*3600e3;
const ago=at=>{const m=Math.round((Date.now()-at)/60000);if(m<1)return '방금';if(m<60)return m+'분 전';const h=Math.round(m/60);if(h<24)return h+'시간 전';const d=Math.round(h/24);return d<=1?'어제':d+'일 전';};
const regionsData=()=>regionsPromise??=fetch('regions.json').then(r=>{if(!r.ok)throw new Error('regions');return r.json();}).catch(()=>{regionsPromise=null;return {};});
const sidoNameOf=office=>(offices[office]||'').replace(/교육청$/,'');
function sggCodesFor(regions,office,district){const region=regions[sidoNameOf(office)];if(!region)return {sido:'',codes:[]};const sgg=region.sgg;if(office==='I10')return {sido:region.code,codes:Object.values(sgg).slice(0,1)};if(!district)return {sido:region.code,codes:[]};if(sgg[district]){const children=Object.entries(sgg).filter(([n])=>n.startsWith(district+' ')).map(([,c])=>c);return {sido:region.code,codes:children.length?children:[sgg[district]]};}return {sido:region.code,codes:Object.entries(sgg).filter(([n])=>n.startsWith(district)).map(([,c])=>c)};}
const num=v=>{if(v==null)return null;const t=String(v).trim().replace(/,/g,'');if(!t||t==='-')return null;const n=Number(t);return Number.isFinite(n)?n:null;};
const pick=(r,...keys)=>{for(const k of keys){const n=num(r[k]);if(n!=null)return n;}return null;};
const normName=s=>String(s||'').replace(/\s+/g,'');
const fmt=n=>n==null?'—':n.toLocaleString('ko-KR');
// 학교알리미 09 열 배치(OpenAPI 출력값 정의서): 초·중·고는 C1~C6 학년, C7 특수학급, C8 순회학급.
// 특수학교는 C1 유치원, C2~C7 초1~6, C8~C10 중1~3, C11~C13 고1~3, C14 전공과, C15~C18 과정별 순회학급. [전체 이름, 막대 라벨, 열 번호, 학년 여부]
const regularCols=[['1학년','1학년',1,1],['2학년','2학년',2,1],['3학년','3학년',3,1],['4학년','4학년',4,1],['5학년','5학년',5,1],['6학년','6학년',6,1],['특수학급','특수',7,0],['순회학급','순회',8,0]];
const specialCols=[['유치원','유',1,1],['유치원 순회학급','유순회',15,0],...[1,2,3,4,5,6].map(g=>['초등부 '+g+'학년','초'+g,g+1,1]),['초등부 순회학급','초순회',16,0],...[1,2,3].map(g=>['중등부 '+g+'학년','중'+g,g+7,1]),['중등부 순회학급','중순회',17,0],...[1,2,3].map(g=>['고등부 '+g+'학년','고'+g,g+10,1]),['고등부 순회학급','고순회',18,0],['전공과','전공',14,1]];
function parseStudents(r){const grades=[],kind=String(r.SCHUL_KND_SC_CODE),span=kind==='02'?6:3;for(const [label,short,i,isGrade] of (kind==='05'?specialCols:regularCols)){const c=num(r['COL_C'+i]),s=num(r['COL_S'+i]),keep=kind!=='05'&&isGrade&&i<=span;if(c||s||keep)grades.push({label,short,isGrade:!!isGrade,classes:c??(keep?0:null),students:s??(keep?0:null),perClass:num(r['COL_'+i])});}return {students:pick(r,'COL_S_SUM','COL_SUM_S4'),classes:pick(r,'COL_C_SUM','COL_SUM_C4'),perClass:pick(r,'COL_SUM','COL_SUM_4'),teachers:num(r.TEACH_CNT),perTeacher:num(r.TEACH_CAL),grades,code:String(r.SCHUL_CODE||'')};}
const staffPositions=[['교장','COL_1'],['교감','COL_2'],['수석교사','COL_15'],['보직교사','COL_3'],['일반교사','COL_4'],['특수교사','COL_5'],['전문상담교사','COL_6'],['사서교사','COL_7'],['실기교사','COL_8'],['보건교사','COL_9'],['영양교사','COL_10'],['기간제교사','COL_11'],['강사','COL_13'],['원어민강사','COL_14']];
function parseStaff(r){return {total:num(r.COL_S),leave:num(r.COL_R_SUM),positions:staffPositions.map(([label,key])=>[label,num(r[key])]).filter(([,n])=>n)};}
// --- 공시 이력·추가 항목(스냅숏 전용): history는 학교별 [학생, 학급, 교사]를 연도마다 쌓은 것, more는 전입·전출(10)·성별 학생수(63)·직원 현황(68) 합계,
// 초등학교 입학생 현황(51: 적령·유예 및 과령·조기 입학 아동 수), 자격종별 교원(64) 중 보건·영양·전문상담·사서교사 수다.
// 중계 모드에는 없으므로 이 값을 쓰는 표시는 값이 없을 때 '—'나 생략으로 물러난다.
const alrimiGone=new Map(); // 교육청|정보공시 학교코드 → 최신 공시에 없는 학교(폐교·통합)의 {name,addr,type,trend}
const kindNames=Object.fromEntries(Object.entries(kindCodes).map(([t,c])=>[c,t]));
const trendOf=(history,code)=>{const list=history?.schools?.[code];return list?history.years.map((year,i)=>list[i]&&{year,students:list[i][0],classes:list[i][1],teachers:list[i][2]}).filter(Boolean):[];};
function snapshotExtras(src,r){const code=String(r.SCHUL_CODE||''),m=src?.more?.schools?.[code],y=src?.more?.years||{};return {trend:trendOf(src?.history,code),more:m?{moveYear:y['10']||'',moveIn:y['10']?m[0]:null,moveOut:y['10']?m[1]:null,male:y['63']?m[2]:null,female:y['63']?m[3]:null,workers:y['68']&&m[4]!=null?[m[4]||0,m[5]||0,m[6]||0]:null,entrants:y['51']&&m[7]!=null?{year:y['51'],onAge:m[7],late:m[8]||0,early:m[9]||0}:null,nonSubject:y['64']&&m[10]!=null?{year:y['64'],counts:[m[10],m[11],m[12],m[13]].map(v=>v||0)}:null}:null};}
function noteGone(office,kind,history){for(const [code,[name,addr]] of Object.entries(history?.gone||{}))alrimiGone.set(office+'|'+code,{name,addr:String(addr||'').split(/\s+/),type:kindNames[kind],trend:trendOf(history,code)});}
const signed=n=>n==null?'—':(n>0?'+':n<0?'−':'')+Math.abs(n).toLocaleString('ko-KR');
const signedPct=v=>v==null?'—':(v>0?'+':v<0?'−':'')+Math.abs(v*100).toFixed(1)+'%';
// 학생 수 변화: 이력의 가장 이른 연도 → 최신 공시. 그 사이 문을 연 학교는 기준 연도 0명으로 두고, 폐교·통합된 학교(alrimiGone)는 기준 연도 학생 수만 더해
// 지역 합계가 실제 학생 수 변화를 따르게 한다. district: 시·군·구 이름이면 그 지역의 폐교만, null이면 교육청 전체, false면 더하지 않는다.
function changeOf(list,district=false){
 const stats=list.map(s=>alrimiStats.get(s.SD_SCHUL_CODE)).filter(st=>st?.trend?.length);if(!stats.length)return null;
 const years=stats.flatMap(st=>st.trend.map(t=>t.year)),base=years.reduce((a,b)=>a<b?a:b),latest=years.reduce((a,b)=>a>b?a:b);if(base===latest)return null;
 const at=(trend,year)=>trend.find(t=>t.year===year)?.students||0;let then=0,now=0;
 for(const st of stats){then+=at(st.trend,base);now+=at(st.trend,latest);}
 if(district!==false){const kindsIn=new Set(list.map(s=>s.SCHUL_KND_SC_NM));for(const [key,g] of alrimiGone){if(!key.startsWith(state.loadedOffice+'|')||!kindsIn.has(g.type))continue;if(district===null||state.loadedOffice==='I10'||g.addr.includes(district))then+=at(g.trend,base);}}
 return {base,latest,then,now,delta:now-then,rate:then?(now-then)/then:null};
}
// 전입·전출 합계(직전 학년도 기준 공시). 순전입 = 전입 − 전출.
const moveOf=list=>{let i=0,o=0,n=0;for(const s of list){const m=alrimiStats.get(s.SD_SCHUL_CODE)?.more;if(m?.moveIn==null)continue;i+=m.moveIn;o+=m.moveOut||0;n++;}return n?{moveIn:i,moveOut:o,net:i-o,n}:null;};
const changeRef=(list,district)=>{const c=changeOf(list,district);return c&&c.rate!=null?`<span class="kpi-ref" title="${esc(`학교알리미 공시 이력 · ${c.base} ${fmt(c.then)}명 → ${c.latest} ${fmt(c.now)}명(그 사이 폐교·통합된 학교 포함)`)}">${esc(c.base)} 대비 <b>${signedPct(c.rate)}</b> · ${signed(c.delta)}명</span>`:'';};
// 학교알리미 중계 호출: 올해 → 작년 순으로 시도. 자료 없음(noData)만 세션 캐시, 오류는 캐시하지 않고 던진다.
async function alrimiRows(apiType,sido,sgg,kind,signal){
 if(snapshotIndex)return snapshotRows(apiType,sido,kind);
 const key=apiType+'|'+sido+'|'+sgg+'|'+kind;if(alrimiCache.has(key))return alrimiCache.get(key);
 const thisYear=now.getFullYear();let lastError=null,noData=false;
 for(const year of [thisYear,thisYear-1]){
  const q=new URLSearchParams({sido,kind,year:String(year)});if(sgg)q.set('sgg',sgg);
  let r,data;
  try{r=await fetch((alrimiBase()||'.')+'/api/alrimi/'+apiType+'?'+q,{signal});data=await r.json().catch(()=>({}));}
  catch(error){if(error.name==='AbortError')throw error;lastError=new Error('학교알리미 중계 서버에 연결할 수 없습니다.');continue;}
  if(!r.ok){lastError=new Error(data.error||'학교알리미 조회에 실패했습니다.');if(r.status===503)break;continue;}
  if(data.rows?.length){const result={rows:data.rows,year:String(year)};alrimiCache.set(key,result);return result;}
  noData=true;
 }
 if(lastError&&!noData)throw lastError;
 const empty={rows:[],year:'',noData:true};alrimiCache.set(key,empty);return empty;
}
async function loadAlrimi(selected,signal,force=false){
 if(state.demo||!selected.length)return;
 if(alrimiReady===null&&alrimiProbe)await alrimiProbe;
 if(!alrimiEnabled())return;
 if(alrimiReady===false&&!force)return;
 const regions=await regionsData(),office=state.loadedOffice,region=regions[sidoNameOf(office)];
 if(!region){alrimiError='이 교육청의 지역 코드표가 없어 학교알리미 자료를 조회할 수 없습니다.';return;}
 alrimiError='';
 // 전체 지역은 시도 단위 호출(학교급당 1~2회)을 먼저 시도하고, 자료가 없으면 시군구 단위로 내려간다.
 // 스냅숏은 시도·학교급 파일 하나에 모든 학교가 들어 있으므로 늘 시도 단위로 맞춘다.
 const wholeSido=!!snapshotIndex||(!state.loadedDistrict&&selected.length>40&&sidoWide!==false);
 const matched=await alrimiGroups(selected,wholeSido,regions,office,region,signal);
 if(wholeSido&&!snapshotIndex){if(matched>0)sidoWide=true;else if(!signal?.aborted){sidoWide=false;await alrimiGroups(selected,false,regions,office,region,signal);}}
}
async function alrimiGroups(selected,wholeSido,regions,office,region,signal){
 const groups=new Map();
 for(const s of selected){const kind=kindCodes[s.SCHUL_KND_SC_NM];if(!kind)continue;const district=wholeSido?'':districtOf(s),g=district+'|'+kind;if(!groups.has(g))groups.set(g,{district,kind,schools:[]});groups.get(g).schools.push(s);}
 const tasks=[...groups.values()];let cursor=0,matched=0;
 const run=async task=>{
  const {sido,codes}=task.district?sggCodesFor(regions,office,task.district):{sido:region.code,codes:['']};
  const byName=new Map();let tried=false,rowCount=0;
  for(const sgg of (codes.length?codes:[''])){try{const result=await alrimiRows('09',sido,sgg,task.kind,signal);tried=true;noteGone(office,task.kind,result.history);for(const r of result.rows){const n=normName(r.SCHUL_NM);if(!n)continue;rowCount++;const hit={r,year:result.year,src:result},list=byName.get(n);if(list)list.push(hit);else byName.set(n,[hit]);}}catch(error){if(error.name==='AbortError')return;alrimiError=error.message;}}
  if(signal?.aborted)return;
  if(tried)alrimiTried.set(office+'|'+task.district+'|'+task.kind,rowCount);
  for(const s of task.schools){const hits=byName.get(normName(s.SCHUL_NM))||[],hit=hits.length>1?hits.find(h=>String(h.r.ADRCD_NM||'').split(/\s+/).includes(districtOf(s))):hits[0];if(hit){alrimiStats.set(s.SD_SCHUL_CODE,{...parseStudents(hit.r),year:hit.year,sido,kind:task.kind,district:districtOf(s),...snapshotExtras(hit.src,hit.r)});matched++;}}
 };
 await Promise.all(Array.from({length:Math.min(4,tasks.length)},async()=>{while(cursor<tasks.length&&!signal?.aborted)await run(tasks[cursor++]);}));
 return matched;
}
const alrimiAttempted=s=>{const kind=kindCodes[s.SCHUL_KND_SC_NM];return alrimiTried.has(s.ATPT_OFCDC_SC_CODE+'|'+districtOf(s)+'|'+kind)||alrimiTried.has(s.ATPT_OFCDC_SC_CODE+'||'+kind);};
async function loadStaffFor(school){const st=alrimiStats.get(school.SD_SCHUL_CODE);if(!st)return null;if(alrimiStaff.has(school.SD_SCHUL_CODE))return alrimiStaff.get(school.SD_SCHUL_CODE);const regions=await regionsData(),{sido,codes}=sggCodesFor(regions,state.loadedOffice,st.district);let found=null;for(const sgg of (codes.length?codes:[''])){const result=await alrimiRows('22',sido,sgg,st.kind);found=result.rows.find(r=>st.code&&String(r.SCHUL_CODE||'')===st.code)||result.rows.find(r=>normName(r.SCHUL_NM)===normName(school.SCHUL_NM));if(found)break;}const parsed=found?parseStaff(found):null;alrimiStaff.set(school.SD_SCHUL_CODE,parsed);return parsed;}

function alrimiStatus(){return alrimiProbe=probeAlrimi();}
async function probeAlrimi(){const el=$('#alrimi-status');if(await alrimiSnapshot()){alrimiReady=true;el.textContent=`학생·교사 수(학교알리미): ${snapshotIndex.years.join('·')} 공시 자료를 사용합니다(${snapshotIndex.fetched} 수집).`;return;}if(!alrimiEnabled()){el.textContent='학생·교사 수(학교알리미): 중계 서버 주소(API_BASE)가 설정되지 않아 표시하지 않습니다.';alrimiReady=false;return;}try{const r=await fetch((alrimiBase()||'.')+'/api/alrimi/status',{cache:'no-store'});const d=await r.json();alrimiReady=!!d.configured;el.textContent=d.configured?'학생·교사 수(학교알리미): 중계 서버와 인증키가 설정되어 있습니다.':'학생·교사 수(학교알리미): 중계 서버는 연결되었지만 인증키가 설정되지 않았습니다.';}catch{alrimiReady=false;el.textContent='학생·교사 수(학교알리미): 중계 서버에 연결할 수 없습니다.';}}
async function loadClassesFor(school,signal,force=false){signal?.throwIfAborted();const k=classKey(school);if(force)classCache.delete(k);if(classCache.has(k))return classCache.get(k);const rows=await api('classInfo',{ATPT_OFCDC_SC_CODE:school.ATPT_OFCDC_SC_CODE,SD_SCHUL_CODE:school.SD_SCHUL_CODE,AY:ay()},signal);signal?.throwIfAborted();const c=summarizeClasses(rows);classCache.set(k,c);return c;}
const now=new Date();
const state={month:new Date(now.getFullYear(),now.getMonth(),1),type:'전체',query:'',view:'overview',districtSort:'schools',compareSort:'students',list:false,schools:[],events:[],demo:true,busy:false,revision:0,loadedOffice:'K10',loadedDistrict:'',allSchools:[],failures:0,eventsLoaded:false,failedSchools:new Set(),loadingSchools:false,schoolLayout:'cards',schoolSort:'name',cardLimit:120,officeSort:'students',staffingSort:'name'};
try{state.schoolLayout=localStorage.getItem('schoolLayout')==='table'?'table':'cards';state.schoolSort=localStorage.getItem('schoolSort')||'name';}catch{}
const ymd=d=>`${d.getFullYear()}${String(d.getMonth()+1).padStart(2,'0')}${String(d.getDate()).padStart(2,'0')}`;
const pretty=d=>/^\d{8}$/.test(d||'')?`${d.slice(0,4)}.${d.slice(4,6)}.${d.slice(6,8)}`:d||'—';
function demoSchools(){return ['솔빛초등학교','늘봄초등학교','바다초등학교','푸른초등학교','해솔중학교','가온중학교','온빛고등학교','새봄고등학교','다솜특수학교'].map((name,i)=>({SD_SCHUL_CODE:'demo'+i,SCHUL_NM:name,SCHUL_KND_SC_NM:types[i<4?1:i<6?2:i<8?3:4],ATPT_OFCDC_SC_CODE:'K10',ATPT_OFCDC_SC_NM:offices.K10,ORG_RDNMA:'강원특별자치도 '+gangwonDistricts[i%gangwonDistricts.length]+' 가상배움로 '+(i+1),JU_ORG_NM:'가상교육지원청',FOND_SC_NM:i===7?'사립':'공립',ORG_TELNO:'—',ORG_FAXNO:'—',COEDU_SC_NM:'남녀공학',FOND_YMD:'20000301',FOAS_MEMRD:'20000301',ENG_SCHUL_NM:'',HMPG_ADRES:'',LOAD_DTM:'데모 자료'}));}
function demoEvents(){const names=['2학기 교육과정 설명회','학교운영위원회','현장체험학습','학부모 공개수업','진로 탐색의 날','학교 스포츠 한마당','교직원 연수','독서 문화 주간']; const list=[];const last=new Date(state.month.getFullYear(),state.month.getMonth()+1,0).getDate();for(let day=1;day<=last;day++){const d=new Date(state.month.getFullYear(),state.month.getMonth(),day);if(d.getDay()===0||d.getDay()===6)continue;for(let j=0;j<(day%3===0?3:day%2===0?2:1);j++){const school=state.allSchools[(day+j*3)%state.allSchools.length];if(school)list.push({...school,AA_YMD:ymd(d),EVENT_NM:names[(day+j)%names.length],EVENT_CNTNT:'화면 확인용 가상 일정입니다. 실제 학교 행사와 관계없습니다.'});}}return list.filter(e=>!state.loadedDistrict||districtOf(e)===state.loadedDistrict);}
$('#office').innerHTML=Object.entries(offices).map(([k,v])=>`<option value="${k}">${v}</option>`).join('');
try{$('#office').value=localStorage.getItem('office')||'K10';}catch{}if(!$('#office').value)$('#office').value='K10';
let centeredDistrict=null;
function renderDistricts(){
 const office=$('#office').value;
 const regions=office===state.loadedOffice&&!state.demo?[...new Set(state.allSchools.map(districtOf))].sort((a,b)=>a.localeCompare(b,'ko')):office==='K10'?gangwonDistricts:[];
 const counts=new Map();if(!state.demo&&office===state.loadedOffice)for(const s of state.allSchools){const d=districtOf(s);counts.set(d,(counts.get(d)||0)+1);}
 const count=d=>counts.size?'<span class="chip-count">'+(d?counts.get(d)||0:state.allSchools.length)+'</span>':'';
 $('#districts').innerHTML=['',...regions].map(d=>'<button type="button" class="district-button '+(state.loadedDistrict===d?'active':'')+'" data-district="'+esc(d)+'" aria-pressed="'+(state.loadedDistrict===d)+'" '+(state.loadingSchools?'disabled':'')+'>'+esc(d||'전체')+count(d)+'</button>').join('');
 // 모바일에서는 지역 버튼이 한 줄로 가로 스크롤되므로, 선택이 바뀌면 선택한 버튼을 가운데로 가져온다.
 const box=$('#districts'),on=box.querySelector('.active');if(on&&centeredDistrict!==state.loadedDistrict&&box.scrollWidth>box.clientWidth){box.scrollLeft+=on.getBoundingClientRect().left-box.getBoundingClientRect().left-(box.clientWidth-on.offsetWidth)/2;centeredDistrict=state.loadedDistrict;}
 $('#district-hint').textContent=state.demo?'데모에서는 가상 학교가 있는 지역만 결과가 표시됩니다.':!regions.length?'학교를 불러오면 지역 버튼이 표시됩니다.':'';
}
async function selectDistrict(district){
 scheduleController?.abort();state.revision++;busy(false);
 state.loadedDistrict=district;state.cardLimit=boardPage;
 try{localStorage.setItem('district',district);}catch{}
 state.schools=state.allSchools.filter(s=>!district||districtOf(s)===district);
 renderDistricts();
 // 전체 지역은 학교가 수백 곳이라 첫 조회와 같이 공시 집계만 바로 하고, 일정·학급 편성은 '전체 지역 일정 조회'를 누를 때 불러온다.
 if(!district&&!state.demo){state.events=[];state.eventsLoaded=false;state.failedSchools.clear();state.failures=0;notice('전체 지역 '+fmt(state.schools.length)+'개교 · 학사일정은 지역을 고르거나 전체 지역 일정 조회를 눌러 불러옵니다.');render();loadAlrimi(state.schools).then(render,()=>{});return;}
 await loadEvents();
}
function notice(text,error=false){$('#notice').textContent=text;$('#notice').classList.toggle('error',error);}
const searchText=v=>String(v??'').normalize('NFKC').replace(/\s+/g,'').toLocaleLowerCase('ko-KR');
const matchesQuery=values=>!state.query||values.some(v=>searchText(v).includes(searchText(state.query)));
function schools(){return state.schools.filter(s=>(state.type==='전체'||s.SCHUL_KND_SC_NM===state.type)&&matchesQuery([s.SCHUL_NM,s.ORG_RDNMA,s.JU_ORG_NM]));}
const isSaturdayClosure=e=>String(e.EVENT_NM||'').replace(/\s+/g,'')==='토요휴업일';
const visibleEvents=(list=state.events)=>list.filter(e=>!isSaturdayClosure(e));
function events(){return visibleEvents().filter(e=>(state.type==='전체'||e.SCHUL_KND_SC_NM===state.type)&&matchesQuery([e.SCHUL_NM,e.EVENT_NM,e.EVENT_CNTNT])).sort((a,b)=>a.AA_YMD.localeCompare(b.AA_YMD)||a.SCHUL_NM.localeCompare(b.SCHUL_NM,'ko'));}
function eventButton(e){
 const school=e.SCHUL_NM.replace(/(초등|중|고등)학교$/,m=>m[0]),label=esc(e.SCHUL_NM+' · '+e.EVENT_NM);
 return `<button type="button" class="event" data-event="${state.events.indexOf(e)}" title="${label}" aria-label="${label}"><i class="swatch ${color(e.SCHUL_KND_SC_NM)}"></i><b>${esc(school)}</b><span>${esc(e.EVENT_NM)}</span></button>`;
}
// 날짜별 목록과 하루 상세창이 같은 학교·일정 버튼을 사용한다.
const eventIndices=()=>new Map(state.events.map((e,i)=>[e,i]));
function dailyEvents(items,indices){
 return `<ul class="daily-events">${items.map(e=>`<li>
  <button class="text-button daily-school" data-school="${esc(e.SD_SCHUL_CODE)}"><i class="swatch ${color(e.SCHUL_KND_SC_NM)}"></i><span>${esc(e.SCHUL_NM)}</span><span class="sr-only">${esc(e.SCHUL_KND_SC_NM)}</span></button>
  <button class="text-button daily-title" data-event="${indices.get(e)}">${esc(e.EVENT_NM)}${icon('next')}</button>
 </li>`).join('')}</ul>`;
}
function scheduleList(daily){
 const indices=eventIndices(),today=ymd(now);
 return [...daily].map(([date,items])=>`<section class="schedule-day">
  <h3><time datetime="${date.slice(0,4)}-${date.slice(4,6)}-${date.slice(6)}"${date===today?' aria-current="date"':''}>${esc(shortDate(date))}</time><small>${fmt(items.length)}건</small></h3>
  ${dailyEvents(items,indices)}
 </section>`).join('');
}
function calendarDay(d,current,entries){
 const ds=ymd(d),today=ds===ymd(now)?' aria-current="date"':'',label=d.getMonth()+1+'월 '+d.getDate()+'일';
 if(!entries.length)return `<div class="day${current?'':' outside'}"><span class="date"${today}>${d.getDate()}</span></div>`;
 const dots=[...new Set(entries.map(e=>color(e.SCHUL_KND_SC_NM)))].map(c=>`<i class="swatch ${c}"></i>`).join('');
 const more=entries.length-3;
 return `<div class="day" data-date="${ds}">
  <div class="day-head">
   <button type="button" class="date" data-day="${ds}"${today} aria-label="${label} 일정 ${entries.length}건 보기">${d.getDate()}</button>
   ${more>0?`<button class="more" data-day="${ds}" title="일정 ${entries.length}건 모두 보기" aria-label="${label} 일정 ${more}건 더 보기">+${fmt(more)}건</button>`:''}
  </div>
  <span class="day-count" aria-hidden="true">${fmt(entries.length)}건</span><span class="day-dots" aria-hidden="true">${dots}</span>
  ${entries.slice(0,3).map(eventButton).join('')}
 </div>`;
}
const eventRules=[['입학·졸업·개학',/입학|졸업|수료|개학|종업|방학식/],['휴업·공휴일',/휴업|방학|개교기념|공휴|대체|휴일|추석|설날|한글날|개천절|현충일|광복절|성탄|크리스마스|어린이날|석가탄신|부처님/],['평가·고사',/고사|평가|시험|모의|수능/],['체험·행사',/체험|수학여행|소풍|축제|한마당|대회|발표회|운동회|캠프|견학|수련|현장/],['상담·연수·협의',/상담|연수|협의회|워크숍|회의|설명회|공개수업|학부모/]];
const eventType=name=>(eventRules.find(([,re])=>re.test(name||''))||['기타'])[0];
// 구성 띠: 한 종류뿐이면 꽉 찬 막대는 의미가 없어 범례만 돌려준다. 아주 작은 조각(국립 2개교 = 0.3%)도 보이도록
// 최소 폭 1.2%를 준 뒤 합이 100이 되게 다시 나누고, 세로는 0.5px 안쪽으로 그려 1px 테두리(사립 조각)가 잘리지 않게 한다.
function stripChart(segments){const live=segments.filter(s=>s.value>0),total=live.reduce((a,s)=>a+s.value,0);if(!total)return '';
 const legend=`<ul class="strip-legend">${live.map(s=>`<li><span class="swatch ${esc(s.cls)}"></span>${esc(s.label)} <b>${fmt(s.value)}</b><small>${pct(s.value,total)}%</small></li>`).join('')}</ul>`;
 if(live.length<2)return legend;
 const raw=live.map(s=>Math.max(1.2,s.value/total*100)),k=100/raw.reduce((a,b)=>a+b,0);let x=0;
 const parts=live.map((s,i)=>{const w=raw[i]*k,el=`<rect class="strip-seg ${esc(s.cls)}" x="${x.toFixed(2)}%" y="0.5" width="${Math.max(0,w-(i<live.length-1?0.7:0)).toFixed(2)}%" height="5" rx="2"><title>${esc(s.label)} ${fmt(s.value)} (${pct(s.value,total)}%)</title></rect>`;x+=w;return el;});
 return `<div class="strip"><svg width="100%" height="6" aria-hidden="true">${parts.join('')}</svg>${legend}</div>`;}
function dayStrip(filtered){const y=state.month.getFullYear(),m=state.month.getMonth(),last=new Date(y,m+1,0).getDate(),counts=Array.from({length:last},()=>0);for(const e of filtered){const d=Number(String(e.AA_YMD).slice(6,8));if(d>=1&&d<=last)counts[d-1]++;}const max=Math.max(1,...counts),w=100/last;return `<div class="daystrip"><svg width="100%" height="40" role="img" aria-label="일별 일정 수">${counts.map((c,i)=>{const wd=new Date(y,m,i+1).getDay(),h=c?Math.max(8,c/max*100):0;return `<rect class="day-col${wd===0||wd===6?' weekend':''}${c&&c===max?' is-max':''}" x="${(i*w).toFixed(2)}%" width="${(w-0.4).toFixed(2)}%" y="${(100-h).toFixed(1)}%" height="${h.toFixed(1)}%" rx="1.5"><title>${m+1}월 ${i+1}일 · ${c}건</title></rect>`;}).join('')}</svg><div class="daystrip-axis"><span>1일</span><span>${Math.ceil(last/2)}일</span><span>${last}일</span></div></div>`;}
// --- 한눈에 보기: 선택한 교육청·관할 지역의 학교를 지표 띠, 학교급·규모·지역·일정 카드로 요약한다.
// 학생·교원 수(학교알리미 공시 스냅숏)는 지역을 고르지 않아도 바로 집계되고, 일정·학급 편성(NEIS)은 지역을 고르거나 전체 조회를 눌러야 채워진다.
const smallLimit=()=>officeSummary?.smallSchool||60;
const dec=v=>v==null?'—':v.toFixed(1);
// 학교급 범례: 그려진 자료에 없는 학교급은 흐리게 둔다(없는 색을 찾게 만들지 않는다). classes는 그려진 계열의 색 클래스 목록.
const kindLegendFor=classes=>{const has=new Set(classes);return `<ul class="strip-legend">${types.slice(1).map(t=>`<li class="${has.has(color(t))?'':'is-zero'}"><span class="swatch ${color(t)}"></span>${t}</li>`).join('')}</ul>`;};
const kindLegend=kindLegendFor(types.slice(1).map(color));
// 학교 묶음 합계. 학급당·교사 1인당 학생은 두 값이 모두 공시된 학교끼리만 나눈다. 소규모 학교는 시도교육청 화면과 같은 기준(학생 60명 이하 초·중·고).
// disclosed: 학급 수도 공시 값만 쓴다(지역 비교처럼 일부 지역만 NEIS 학급 편성을 불러온 상태에서 지역끼리 같은 기준으로 견줄 때).
function agg(list,disclosed=false){
 const r={schools:list.length,students:0,classes:0,teachers:0,nS:0,nC:0,nT:0,pcS:0,pcC:0,ptS:0,ptT:0,small:0,regular:0};
 for(const s of list){
  const st=alrimiStats.get(s.SD_SCHUL_CODE),c=disclosed?st?.classes:classesOf(s);
  if(c!=null){r.classes+=c;r.nC++;}
  if(st?.students!=null){r.students+=st.students;r.nS++;if(st.classes){r.pcS+=st.students;r.pcC+=st.classes;}if(st.teachers){r.ptS+=st.students;r.ptT+=st.teachers;}if(s.SCHUL_KND_SC_NM!=='특수학교'){r.regular++;if(st.students<=smallLimit())r.small++;}}
  if(st?.teachers!=null){r.teachers+=st.teachers;r.nT++;}
 }
 return {...r,perClass:r.pcC?r.pcS/r.pcC:null,perTeacher:r.ptT?r.ptS/r.ptT:null};
}
const studentsOf=s=>alrimiStats.get(s.SD_SCHUL_CODE)?.students;
// 기준값: 숫자 하나만 보면 많고 적음을 가늠할 수 없어, 비율 지표 아래에 시도 전체(지역을 골랐을 때)와 전국 값을 작게 적는다.
// 자료는 시도교육청 화면과 같은 학교알리미 공시 요약(alrimi/summary.json)이라 화면끼리 기준이 같다.
const refRows=(withSido=true)=>{if(!officeSummary||state.demo)return [];const sido=officeSummary.rows.find(r=>r.code===state.loadedOffice);return [withSido&&state.loadedDistrict&&sido?[officeShort[state.loadedOffice]+' 전체',sido]:null,['전국',officeSummary.nation]].filter(Boolean);};
const refLine=(key,f,title,withSido=true)=>{const rows=refRows(withSido).filter(([,r])=>r[key]!=null);return rows.length?`<span class="kpi-ref" title="${esc(title)}">${rows.map(([l,r])=>`${esc(l)} <b>${f(r[key])}</b>`).join(' · ')}</span>`:'';};
const refText=(key,f)=>{const rows=refRows().filter(([,r])=>r[key]!=null);return rows.length?' ('+rows.map(([l,r])=>esc(l)+' '+f(r[key])).join(' · ')+')':'';};
const needSummary=()=>{if(!officeSummary&&!summaryError)loadSummary();};
// --- 입학 예정 코호트: 주민등록 인구(행정안전부, 12월 말 기준 0~7세, scripts/fetch-population.mjs → population/cohort.json)를
// 출생 연도 + 7 = 초등 입학 연도로 읽는다. 12월 말의 만 a세는 (기준 연도 − a)년생이므로 입학 연도는 기준 연도 + 7 − a이고, 0세가 가장 먼 해(lastYear)다.
// 파일이 없거나 못 받으면 조용히 건너뛴다(표의 칸은 '—', 한눈에 보기 카드는 없음).
let cohortData=null,cohortPromise=null;
function loadCohort(){return cohortPromise??=Promise.all([fetch('population/cohort.json').then(r=>r.ok?r.json():null),regionsData()]).then(([d,regions])=>{
 if(!d?.sidos)return;const baseYear=Number(String(d.base).slice(0,4)),sum=list=>list.reduce((a,v)=>a.map((x,i)=>x+(v[i]||0))),byOffice={};
 for(const code of Object.keys(offices)){const sido=regions[sidoNameOf(code)]?.code,districts=d.sidos[sido];if(districts&&Object.keys(districts).length)byOffice[code]={districts,total:sum(Object.values(districts)),regrouped:d.regrouped?.[sido]||[]};}
 if(!Object.keys(byOffice).length)return;
 cohortData={baseYear,lastYear:baseYear+7,byOffice,nation:sum(Object.values(byOffice).map(o=>o.total))};render();}).catch(()=>{});}
const needCohort=()=>{if(!cohortPromise)loadCohort();};
// 기준이 되는 입학 연도 = 공시 연도(올해 초1이 입학한 해). 공시를 아직 못 받았으면 인구 기준 연도의 다음 해.
const officeFrom=()=>Number(officeSummary?.years?.at(-1))||(cohortData?cohortData.baseYear+1:0);
const cohortFrom=()=>state.allSchools.reduce((m,s)=>Math.max(m,Number(alrimiStats.get(s.SD_SCHUL_CODE)?.year)||0),0)||officeFrom();
// 입학 연도별 인구 [{year,n}](from부터 마지막 해까지)와 마지막 해 ÷ from 해의 비. from 해의 나이가 자료 범위(0~7세)를 벗어나면 비는 없다.
function cohortOf(ages,from){const series=[];if(ages&&cohortData)for(let y=from;y<=cohortData.lastYear;y++){const n=ages[cohortData.lastYear-y];if(n!=null)series.push({year:y,n});}
 return {series,ratio:series.length>1&&series[0].year===from&&series[0].n?series.at(-1).n/series[0].n:null};}
// 데모의 가상 학교 옆에는 실제 인구를 두지 않는다(기준값 줄과 같은 원칙).
const cohortAges=(office,district)=>{const o=!state.demo&&cohortData?.byOffice[office];return o?(district?o.districts[district]:o.total)||null:null;};
const cohortSub=from=>cohortData?`${cohortData.lastYear} ÷ ${from}`:'주민등록 인구';
const cohortHint=from=>cohortData?`주민등록 인구(행정안전부, ${cohortData.baseYear}년 12월 말)에서 ${cohortData.lastYear}년에 초등학교에 들어갈 나이(${cohortData.baseYear}년생) ÷ ${from}년에 들어간 나이(${from-7}년생). 100%보다 낮으면 그만큼 입학생이 줄어든다는 뜻이며 막대의 세로선이 100%입니다. 입학 전 전출입은 반영되지 않습니다.`:'주민등록 인구 자료가 없습니다.';
const cohortDef=from=>cohortData?`<dt>입학 예정</dt><dd>주민등록 인구(행정안전부, ${cohortData.baseYear}년 12월 말)의 ${cohortData.lastYear}년 입학 나이(${cohortData.baseYear}년생) ÷ ${from}년 입학 나이(${from-7}년생). 아래 작은 숫자는 두 해의 인구입니다. 주민등록지 기준이라 재학생 수와 다르고, 입학 전 전출입·취학 유예는 반영되지 않습니다.</dd>`:'';
const monthLabel=()=>(state.month.getFullYear()===now.getFullYear()&&state.month.getMonth()===now.getMonth()?'이번 달':(state.month.getMonth()+1)+'월');
function kpiStrip(items,evList){
 const own=evList.filter(isSchoolEvent),a=agg(items),ready=state.eventsLoaded&&!state.busy||state.demo,years=[...new Set(items.map(s=>alrimiStats.get(s.SD_SCHUL_CODE)?.year).filter(Boolean))].sort();
 const cover=n=>n<items.length?` · ${fmt(n)}/${fmt(items.length)}개교`:'';
 const basis=n=>n?(years.join('·')||'학교알리미')+' 공시'+cover(n):state.demo?'데모에서는 제공하지 않음':alrimiError?'학교알리미 조회 실패':alrimiEnabled()?'학교알리미 공시':'중계 서버 미설정';
 const neisN=items.filter(s=>classTotal(s)!=null).length;
 const kinds=types.slice(1).map(t=>[t,items.filter(s=>s.SCHUL_KND_SC_NM===t).length]).filter(([,n])=>n).map(([t,n])=>`<span><i class="swatch ${color(t)}"></i>${t==='특수학교'?'특수':t[0]} ${fmt(n)}</span>`).join('');
 return [
  kpiCell('학교',items.length?fmt(items.length):'—','개교',kinds),
  kpiCell('학생',a.nS?fmt(a.students):'—','명',basis(a.nS)+changeRef(items,state.loadedDistrict||null)),
  kpiCell('학급',a.nC?fmt(a.classes):'—','학급',a.nC?(neisN===a.nC?ay()+'학년도 편성':neisN?'학년도 편성·공시':(years.join('·')||'학교알리미')+' 공시')+cover(a.nC):basis(0)),
  kpiCell('교사',a.nT?fmt(a.teachers):'—','명',basis(a.nT)),
  kpiCell('학급당 학생',dec(a.perClass),'명',(a.perTeacher!=null?`교사 1인당 ${dec(a.perTeacher)}명`:basis(0))+(a.perClass!=null?refLine('perClass',dec,'학급당 학생 수 기준값 · 학교알리미 공시 요약'):'')),
  kpiCell(monthLabel()+' 학교 일정',ready?fmt(own.length):'—','건',ready?`${fmt(new Set(own.map(e=>e.SD_SCHUL_CODE)).size)}개교 · 휴일 제외`:state.busy&&state.eventsLoaded?'불러오는 중…':'조회 전')
 ].join('');
}
function overviewCards(items,evList){
 if(!items.length)return `<article class="chart-card span-12">${chartEmpty(state.loadingSchools||state.busy?'학교 정보를 불러오는 중입니다.':'조회 조건에 맞는 학교가 없습니다.','school')}</article>`;
 const scope=state.loadedDistrict||'전체 지역',all=agg(items);
 // 학교급별 현황: 도넛(학교 수) 옆의 규모 표가 범례를 겸한다.
 const block=(head,body)=>`<div class="sub-block"><p class="sub-head">${head}</p>${body}</div>`;
 const kindRows=types.slice(1).map(t=>{const list=items.filter(s=>s.SCHUL_KND_SC_NM===t);return {t,cls:color(t),n:list.length,a:agg(list)};});
 // 학교 비중(%)은 학교 수 아래에 작게 적는다(학교급 이름 옆에 두면 무엇의 비중인지 알 수 없다).
 const cells=(n,a,share)=>`<td class="num">${fmt(n)}${share?`<small>${share}</small>`:''}</td><td class="num">${a.nS?fmt(a.students):'—'}</td><td class="num">${a.nC?fmt(a.classes):'—'}</td><td class="num">${a.nT?fmt(a.teachers):'—'}</td><td class="num">${dec(a.perClass)}</td>`;
 const kindTable=`<div class="table-wrap"><table class="mini-table"><thead><tr><th>학교급</th><th class="num">학교<small>비중</small></th><th class="num">학생</th><th class="num">학급</th><th class="num">교사</th><th class="num">학급당<wbr> 학생<small>명</small></th></tr></thead><tbody>${kindRows.map(r=>`<tr class="${r.n?'':'is-zero'}"><td><span class="swatch ${r.cls}"></span>${r.t}</td>${cells(r.n,r.a,r.n?pct(r.n,items.length)+'%':'')}</tr>`).join('')}</tbody><tfoot><tr><td>합계</td>${cells(items.length,all,'')}</tr></tfoot></table></div>`;
 const fond=[['공립','accent'],['국립','accent-2'],['사립','neutral']].map(([f,cls])=>({label:f,value:items.filter(s=>s.FOND_SC_NM===f).length,cls})),fondStrip=stripChart(fond);
 const composition=chartCard({title:'학교급별 현황',caption:scope+(all.nS?' · 학생·교사 학교알리미 공시':''),body:`<div class="kind-split">${donutChart(kindRows,items.length)}${kindTable}</div>${fondStrip?block('설립 구분',fondStrip):''}`,span:7});
 const known=items.filter(s=>classesOf(s)!=null),bands=[['6학급 이하',0,6],['7~12학급',7,12],['13~24학급',13,24],['25학급 이상',25,Infinity]];
 const sizeRows=bands.map(([label,lo,hi])=>({label,value:known.filter(s=>{const c=classesOf(s);return c>=lo&&c<=hi;}).length}));
 // 학생 수 구간은 소규모 학교 기준(특수학교 제외)과 맞춰 초·중·고만 센다.
 const lim=smallLimit(),regular=items.filter(s=>s.SCHUL_KND_SC_NM!=='특수학교'&&studentsOf(s)!=null),studentBands=[[lim+'명 이하',0,lim],[(lim+1)+'~200명',lim+1,200],['201~600명',201,600],['601명 이상',601,Infinity]];
 const studentRows=studentBands.map(([label,lo,hi])=>({label,value:regular.filter(s=>studentsOf(s)>=lo&&studentsOf(s)<=hi).length}));
 // 두 분포는 같은 단위(개교)·같은 폭이라 눈금을 공유한다(따로 잡으면 272와 289가 같은 길이로 그려져 비교가 틀린다).
 const sizeTop=Math.max(1,...sizeRows.map(r=>r.value),...studentRows.map(r=>r.value));
 const sizeBody=(known.length?block('학급 수 기준',barChart({rows:sizeRows,unit:'개교',max:sizeTop})):chartEmpty(state.demo?'데모에서는 학급 정보를 제공하지 않습니다.':'지역을 선택하면 학급 수 기준 규모 분포가 표시됩니다.','layers'))+(regular.length?block('학생 수 기준 <small>초·중·고</small>',barChart({rows:studentRows,unit:'개교',max:sizeTop})):'');
 const sizeNote=known.length?`${known.length<items.length?`학급 정보 <b>${fmt(known.length)}</b>/${fmt(items.length)}개교 · `:''}평균 <b>${(known.reduce((x,s)=>x+classesOf(s),0)/known.length).toFixed(1)}</b>학급${all.regular?` · 학생 ${lim}명 이하 초·중·고 <b>${pct(all.small,all.regular)}%</b>${refText('smallRate',ratio)}`:''}`:'';
 const size=chartCard({title:'학교 규모 분포',caption:'학교 수',body:sizeBody,note:sizeNote,span:5});
 // 작은 학교 지도는 지역 선택 시 학교별 학생 수 옆에(학교가 많으면 소규모 학교는 아래 넓은 카드로), 전체 지역에서는 상위·소규모 학교와 한 줄에 둔다.
 const ranked=items.filter(s=>studentsOf(s)!=null).length,map=span=>miniMapCard(items,ranked?span:12);
 const regional=state.loadedDistrict?map(4)+schoolBarsCard(items,8)+(ranked>20?smallCard(items,12):'')+changeCard(items):districtCard(items)+map(4)+topCard(items,4)+smallCard(items,4)+changeCard(items);
 return composition+size+scheduleCards(evList)+cohortCard(items)+regional;
}
// 초등 입학 예정: 올해 초1이 입학한 해부터 6년 뒤까지, 그 해에 입학하는 나이의 주민등록 인구를 해마다 막대 하나로 그린다(같은 눈금, 0부터).
// 올해 초1 재학생(공시)은 학교 소재지 기준이라 막대에 섞지 않고 왼쪽 요약에 따로 적는다.
// 입학생 구성(입학생 현황 공시: 적령·유예 및 과령·조기)은 '출생 연도 + 7 = 입학 연도' 가정이 실제로 얼마나 맞는지 보여 준다.
function cohortCard(items){
 const from=cohortFrom(),{series,ratio:rate}=cohortOf(cohortAges(state.loadedOffice,state.loadedDistrict),from);
 if(rate==null)return '';
 const first=series[0],last=series.at(-1),office=cohortData.byOffice[state.loadedOffice],scope=state.loadedDistrict||officeShort[state.loadedOffice]+' 전체';
 const delta=n=>{const d=(n/first.n-1)*100;return (d>0?'+':d<0?'−':'')+Math.abs(d).toFixed(1)+'%';};
 // SVG의 높이와 너비에 같은 비율을 두고 화면 폭에 따라 한 축만 100%로 덮어쓴다.
 const max=Math.max(...series.map(c=>c.n));
 const columns=series.map(({year,n},i)=>{
  const extent=(n/max*100).toFixed(2)+'%',change=i?delta(n):'기준';
  return `<li title="${year-7}년생 · ${fmt(n)}명 · ${i?from+'년 대비 '+change:'올해 초1 기준'}"><span class="cohort-year">${year}년<small>${change}</small></span><div class="cohort-plot"><b>${fmt(n)}<small>명</small></b><svg aria-hidden="true" width="${extent}" height="${extent}"><rect width="100%" height="100%"/></svg></div></li>`;
 }).join('');
 const refs=[state.loadedDistrict?[officeShort[state.loadedOffice]+' 전체',cohortOf(office.total,from).ratio]:null,['전국',cohortOf(cohortData.nation,from).ratio]].filter(r=>r&&r[1]!=null);
 let g1=0,ent=null;
 for(const s of items)if(s.SCHUL_KND_SC_NM==='초등학교'){const st=alrimiStats.get(s.SD_SCHUL_CODE),e=st?.more?.entrants;g1+=st?.grades?.find(g=>g.label==='1학년')?.students||0;if(e){ent??={year:e.year,onAge:0,late:0,early:0,schools:0};ent.onAge+=e.onAge;ent.late+=e.late;ent.early+=e.early;ent.schools++;}}
 const entTotal=ent?ent.onAge+ent.late+ent.early:0;
 const entRow=entTotal?`<dt>${Number(ent.year)===from?'올해':esc(ent.year)+'년'} 입학생</dt><dd title="${esc(`학교알리미 입학생 현황(${ent.year} 공시, ${fmt(ent.schools)}개교) · 입학생 ${fmt(entTotal)}명 중 적령 ${fmt(ent.onAge)}명, 유예 및 과령 ${fmt(ent.late)}명, 조기 입학 ${fmt(ent.early)}명`)}">적령 <b>${pct(ent.onAge,entTotal)}</b>% · 유예·과령 <b>${fmt(ent.late)}</b>명 · 조기 <b>${fmt(ent.early)}</b>명</dd>`:'';
 const defs=g1||entRow?`<dl class="defs">${g1?`<dt>올해 초1 재학</dt><dd><b>${fmt(g1)}</b>명 · 같은 나이 주민등록 인구의 ${pct(g1,first.n)}%</dd>`:''}${entRow}</dl>`:'';
 const stat=`<div class="cohort-stat"><span class="kpi-label">${last.year}년 입학 예정 ÷ ${from}년 입학</span><strong>${(rate*100).toFixed(1)}<small>%</small></strong><span class="kpi-sub"><span>${fmt(first.n)}명 → ${fmt(last.n)}명</span>${refs.length?`<span class="kpi-ref" title="입학 예정 비 기준값 · 주민등록 인구">${refs.map(([l,v])=>`${esc(l)} <b>${ratio(v)}</b>`).join(' · ')}</span>`:''}</span>${defs}</div>`;
 const regrouped=office.regrouped.length&&(!state.loadedDistrict||office.regrouped.includes(state.loadedDistrict))?` ${office.regrouped.join('·')}는 구 개편 전 읍·면·동 인구를 새 구로 다시 묶은 값입니다.`:'';
 return chartCard({title:'초등 입학 예정',caption:`${scope} · 주민등록 인구 ${cohortData.baseYear}년 12월 말`,body:`<div class="cohort-split">${stat}<ul class="cohort-years" aria-label="입학 연도별 인구와 ${from}년 대비 증감률">${columns}</ul></div>`,note:`입학 연도는 출생 연도 + 7(취학 적령)로 잡았습니다(${from-7}년생 → ${from}년 입학). 주민등록지 기준이라 학교 소재지 기준인 재학생 수와 다르고, 입학 전 전출입·취학 유예·조기 입학은 반영되지 않습니다.${entRow?' 입학생 구성은 학교알리미 입학생 현황 공시로, 적령보다 늦게 입학하면 유예·과령, 일찍 입학하면 조기로 셉니다.':''}${regrouped}${state.loadedDistrict?'':' 시·군·구별 값은 <button type="button" class="link-button" data-view="districts">지역 비교</button>에 있습니다.'}`,span:12});
}
// 전체 길이로 순위를, 내부 색으로 학교급 구성을 나타낸다. 끝만 둥글게 잘라 작은 조각의 폭을 지킨다.
function stackedBar(name,label,total,unit,max,kinds){
 let offset=0;
 const segments=kinds.map(([t,n])=>{
  if(!n)return '';
  const x=offset/total*100;
  offset+=n;
  return `<rect class="bar-fill ${color(t)}" x="${x.toFixed(4)}%" width="${(n/total*100).toFixed(4)}%" height="100%"><title>${esc(name)} · ${t} ${fmt(n)}${unit} (${pct(n,total)}%)</title></rect>`;
 }).join('');
 const description=name+' '+label+' '+fmt(total)+unit+': '+kinds.map(([t,n])=>t+' '+fmt(n)).join(', ');
 return `<div class="sbar-track" role="img" aria-label="${esc(description)}"><svg width="${(total/max*100).toFixed(4)}%" height="100%">${segments}</svg></div>`;
}
// 지역별 현황(전체 지역): 시·군·구마다 학교급 구성 막대(모든 지역 같은 눈금)와 규모 지표. 지역 이름을 누르면 그 지역으로 좁힌다.
const districtCols=[['name','지역'],['schools','학교'],['students','학생'],['perClass','학급당 학생'],['small','소규모 학교',()=>`학생 ${smallLimit()}명 이하 · 비율`]];
function districtCard(items){
 const map=new Map();for(const s of items){const d=districtOf(s);if(!map.has(d))map.set(d,[]);map.get(d).push(s);}
 if(map.size<2)return '';
 const rows=[...map].map(([name,list])=>({name,list,a:agg(list),kinds:types.slice(1).map(t=>[t,list.filter(s=>s.SCHUL_KND_SC_NM===t).length])}));
 const key=state.districtSort,val={schools:r=>r.list.length,students:r=>r.a.nS?r.a.students:null,perClass:r=>r.a.perClass,small:r=>r.a.regular?r.a.small/r.a.regular:null}[key],byName=(a,b)=>a.name.localeCompare(b.name,'ko');
 rows.sort(val?(a,b)=>(val(b)??-1)-(val(a)??-1)||byName(a,b):byName);
 const max=Math.max(1,...rows.map(r=>r.list.length));
 const bar=r=>stackedBar(r.name,'학교',r.list.length,'개교',max,r.kinds);
 // 막대·숫자·정렬이 모두 '비율'을 가리키게 한다(지역 비교표와 같은 형식). 개수는 옆에 작게.
 const small=a=>a.regular?`${meter(a.small/a.regular)}<small>${fmt(a.small)}/${fmt(a.regular)}개교</small>`:'—';
 const head=sortHeads(districtCols,key,'district-sort');
 head.splice(1,0,'<th class="bar-col">학교급 구성</th>');
 const all=agg(items);
 const table=`<div class="table-wrap"><table class="district-table"><thead><tr>${head.join('')}</tr></thead><tbody>${rows.map(r=>`<tr><td><button type="button" class="text-button" data-district="${esc(r.name)}" title="${esc(r.name)}만 보기">${esc(r.name)}${icon('next')}</button></td><td class="bar-col">${bar(r)}</td><td class="num"><b>${fmt(r.list.length)}</b></td><td class="num">${r.a.nS?fmt(r.a.students):'—'}</td><td class="num">${dec(r.a.perClass)}</td><td class="num">${small(r.a)}</td></tr>`).join('')}</tbody><tfoot><tr><td>합계<small>${fmt(rows.length)}개 시·군·구</small></td><td class="bar-col"></td><td class="num"><b>${fmt(items.length)}</b></td><td class="num">${all.nS?fmt(all.students):'—'}</td><td class="num">${dec(all.perClass)}</td><td class="num">${small(all)}</td></tr></tfoot></table></div>`;
 return chartCard({title:'지역별 현황',caption:`${rows.length}개 시·군·구`,body:kindLegend+table,note:'지역 이름을 누르면 그 지역으로 좁혀 학사일정과 학급 편성까지 불러옵니다. 학급·교사 수, 소규모 학교 비율, 입학생 추세까지 나란히 보려면 <button type="button" class="link-button" data-view="districts">지역 비교</button>를 여세요.',span:12});
}
// 학교별 학생 수(지역 선택 시): 학교 수가 적으니 학교마다 막대 하나. 많으면 상위 20개교만 그리고 나머지는 합계로 적는다.
function schoolBarsCard(items,span){
 const ranked=items.filter(s=>studentsOf(s)!=null).sort((a,b)=>studentsOf(b)-studentsOf(a));
 if(!ranked.length)return '';
 const top=ranked.slice(0,20),rest=ranked.slice(20);
 const rows=top.map(s=>({label:s.SCHUL_NM,value:studentsOf(s),cls:color(s.SCHUL_KND_SC_NM),hint:s.SCHUL_KND_SC_NM}));
 return chartCard({title:'학교별 학생 수',caption:(state.loadedDistrict||'전체 지역')+' · 학교알리미 공시',body:kindLegendFor(ranked.map(s=>color(s.SCHUL_KND_SC_NM)))+barChart({rows,unit:'명',cols:rows.length>8?2:1}),note:rest.length?`학생 수 상위 ${top.length}개교입니다. 나머지 ${fmt(rest.length)}개교(학생 ${fmt(rest.reduce((x,s)=>x+studentsOf(s),0))}명)는 <button type="button" class="link-button" data-view="schools">학교별 현황</button>에서 확인하세요.`:'',span});
}
function topCard(items,span=6){
 const ranked=items.filter(s=>studentsOf(s)!=null).sort((a,b)=>studentsOf(b)-studentsOf(a));
 if(!ranked.length)return '';
 const rows=ranked.slice(0,8).map(s=>({label:s.SCHUL_NM,value:studentsOf(s),cls:color(s.SCHUL_KND_SC_NM),hint:s.SCHUL_KND_SC_NM+' · '+districtOf(s)}));
 return chartCard({title:'학생 수 상위 학교',caption:'학교알리미 공시',body:kindLegendFor(rows.map(r=>r.cls))+barChart({rows,unit:'명'}),span});
}
// 소규모 학교: 학생 수가 적은 순서. 특수학교는 시도교육청 화면과 같이 뺀다.
function smallCard(items,span){
 if(!items.some(s=>studentsOf(s)!=null))return '';
 const lim=smallLimit(),list=items.filter(s=>s.SCHUL_KND_SC_NM!=='특수학교'&&studentsOf(s)!=null&&studentsOf(s)<=lim).sort((a,b)=>studentsOf(a)-studentsOf(b)||a.SCHUL_NM.localeCompare(b.SCHUL_NM,'ko'));
 const shown=list.slice(0,8),where=s=>state.loadedDistrict?townOf(s):districtOf(s);
 const body=list.length?`<ul class="rank-list${span===12?' wide':''}">${shown.map(s=>`<li><button type="button" class="text-button" data-school="${esc(s.SD_SCHUL_CODE)}"><span class="swatch ${color(s.SCHUL_KND_SC_NM)}"></span><span>${esc(s.SCHUL_NM)}</span></button><span class="rank-meta">${esc(where(s))}</span><b>${fmt(studentsOf(s))}<small>명</small></b></li>`).join('')}</ul>`:chartEmpty(`학생 ${lim}명 이하인 초·중·고가 없습니다.`,'school');
 return chartCard({title:'소규모 학교',caption:`학생 ${lim}명 이하 · ${fmt(list.length)}개교`,body,note:list.length>shown.length?`학생 수가 적은 ${shown.length}개교입니다. 나머지 ${fmt(list.length-shown.length)}개교는 <button type="button" class="link-button" data-view="schools">학교별 현황</button>에서 확인하세요.`:'',span});
}
// 학생이 많이 줄어든 학교: 공시 이력의 가장 이른 연도 대비 감소율 순. 아주 작은 학교는 한두 명에도 비율이 크게 흔들려 기준 연도 20명 이상만 순위에 넣는다.
function changeCard(items){
 const trends=items.map(s=>[s,alrimiStats.get(s.SD_SCHUL_CODE)?.trend]).filter(([,t])=>t?.length>1);if(!trends.length)return '';
 const base=trends.map(([,t])=>t[0].year).reduce((a,b)=>a<b?a:b),latest=trends.map(([,t])=>t.at(-1).year).reduce((a,b)=>a>b?a:b),min=20;
 const rows=trends.filter(([,t])=>t[0].year===base&&t.at(-1).year===latest&&t[0].students>=min).map(([s,t])=>({s,then:t[0].students,now:t.at(-1).students})).filter(r=>r.now<r.then).sort((a,b)=>(a.now-a.then)/a.then-(b.now-b.then)/b.then||a.s.SCHUL_NM.localeCompare(b.s.SCHUL_NM,'ko'));
 const shown=rows.slice(0,12),where=s=>state.loadedDistrict?townOf(s):districtOf(s);
 const body=rows.length?`<ul class="rank-list wide">${shown.map(r=>`<li><button type="button" class="text-button" data-school="${esc(r.s.SD_SCHUL_CODE)}"><span class="swatch ${color(r.s.SCHUL_KND_SC_NM)}"></span><span>${esc(r.s.SCHUL_NM)}</span></button><span class="rank-meta">${esc(where(r.s))} · ${fmt(r.then)} → ${fmt(r.now)}명</span><b>${signedPct((r.now-r.then)/r.then)}</b></li>`).join('')}</ul>`:chartEmpty('학생이 줄어든 학교가 없습니다.','school');
 return chartCard({title:'학생이 많이 줄어든 학교',caption:`${base}→${latest} 공시 · 감소율 순 · ${fmt(rows.length)}개교`,body,note:`${base}년 학생이 ${min}명 이상이던 학교만 견줍니다(작은 학교는 한두 명에도 비율이 크게 달라집니다).${rows.length>shown.length?` 감소율이 큰 ${shown.length}개교입니다.`:''} 학교 이름을 누르면 연도별 학생·학급·교사 수를 볼 수 있습니다.`,span:12});
}
// 일정 카드: 유형·일별 분포와 다가오는 학교 일정(토요휴업일·공휴일 제외). 전체 지역은 학교가 많아 조회 버튼을 누를 때만 불러온다.
function scheduleCards(evList){
 const label=monthLabel();
 if(!state.demo&&(!state.eventsLoaded||state.busy)){
  const loading=state.eventsLoaded&&state.busy;
  return `<article class="chart-card span-12 banner">${icon('calendar-check')}<div><strong>${loading?label+' 학사일정을 불러오는 중입니다':label+' 학사일정은 아직 조회하지 않았습니다'}</strong><p>${loading?'학교 수가 많으면 시간이 걸립니다. 위 진행 막대에서 진행 상황을 볼 수 있습니다.':`관할 지역을 고르면 바로 조회되고, 전체 ${fmt(state.schools.length)}개교를 한 번에 조회할 수도 있습니다(시간이 걸릴 수 있습니다).`}</p></div>${loading?'':'<button type="button" class="button primary compact" data-load-all>전체 지역 일정·학급 불러오기</button>'}</article>`;
 }
 const own=evList.filter(isSchoolEvent),counts=new Map();for(const e of own){const t=eventType(e.EVENT_NM);counts.set(t,(counts.get(t)||0)+1);}
 const typeRows=[...eventRules.map(r=>r[0]),'기타'].map(t=>({label:t,value:counts.get(t)||0,muted:t==='기타'})).filter(r=>r.value).sort((a,b)=>(a.label==='기타')-(b.label==='기타')||b.value-a.value);
 const types_=chartCard({title:label+' 학교 일정 유형',caption:`${fmt(own.length)}건 · ${fmt(new Set(own.map(e=>e.SD_SCHUL_CODE)).size)}개교`,body:typeRows.length?barChart({rows:typeRows,unit:'건'})+`<p class="sub-head">날짜별 건수</p>`+dayStrip(own):chartEmpty('조회된 학교 일정이 없습니다.'),note:`학교 일정 집계는 토요휴업일·국가 공휴일을 제외합니다. 달력에는 토요휴업일을 뺀 나머지 일정이 표시됩니다. 전체 일정 ${fmt(evList.length)}건.`,span:5});
 const current=label==='이번 달',today=ymd(now),upcoming=current?own.filter(e=>e.AA_YMD>=today):own,shown=upcoming.slice(0,9);
 const groups=[];for(const e of shown){const last=groups[groups.length-1];if(last&&last[0]===e.AA_YMD)last[1].push(e);else groups.push([e.AA_YMD,[e]]);}
 const body=shown.length?`<ol class="agenda">${groups.map(([d,list])=>`<li><time${d===today?' class="is-today"':''}>${shortDate(d)}${d===today?'<em>오늘</em>':''}</time><ul>${list.map(e=>`<li><button type="button" class="agenda-item" data-event="${state.events.indexOf(e)}" title="${esc(e.SCHUL_NM+' · '+e.EVENT_NM)}"><span class="swatch ${color(e.SCHUL_KND_SC_NM)}"></span><b>${esc(e.SCHUL_NM)}</b><span>${esc(e.EVENT_NM)}</span></button></li>`).join('')}</ul></li>`).join('')}</ol>`:chartEmpty(current?'이번 달 남은 학교 일정이 없습니다.':'등록된 학교 일정이 없습니다.');
 const agenda=chartCard({title:current?'다가오는 학교 일정':label+' 학교 일정',caption:`${fmt(upcoming.length)}건 · 토요휴업일·공휴일 제외`,body,note:`${upcoming.length>shown.length?`외 ${fmt(upcoming.length-shown.length)}건 · `:''}<button type="button" class="link-button" data-view="calendar">학사일정에서 모두 보기</button>`,span:7});
 return types_+agenda;
}
// 카드는 한 번에 boardPage개까지 그리고(전체 지역 수백 개교 대비), 남는 학교가 적으면 한꺼번에 보여 준다.
const boardPage=120;
// --- 학교별 현황 보드: 학교마다 규모(학급·학생·교원), 학년별 학급, 이번 달 학교 일정을 카드 한 장에 모은다.
// 토요휴업일·국가 공휴일은 모든 학교에 똑같이 들어 있어 학교 일정에서 뺀다(달력·목록에서는 토요휴업일만 제외).
const commonDay=/^(토요휴업일|개천절|한글날|대체공휴일|추석(연휴)?|설날(연휴)?|성탄절|크리스마스|기독탄신일|현충일|광복절|어린이날|부처님오신날|석가탄신일|삼일절|3·1절|신정|.*선거일)$/;
const isSchoolEvent=e=>!commonDay.test(String(e.EVENT_NM||'').replace(/\s+/g,''));
const shortDate=d=>/^\d{8}$/.test(d||'')?`${+d.slice(4,6)}.${+d.slice(6,8)} (${'일월화수목금토'[new Date(+d.slice(0,4),+d.slice(4,6)-1,+d.slice(6,8)).getDay()]})`:d||'';
function townOf(s){const district=districtOf(s),town=(s.ORG_RDNMA||'').trim().split(/\s+/).slice(1,4).find(p=>/[읍면동]$/.test(p)&&p!==district);return district+(town?' '+town:'');}
function schoolEventIndex(){const map=new Map();state.events.forEach((e,i)=>{if(!isSchoolEvent(e))return;const list=map.get(e.SD_SCHUL_CODE);if(list)list.push(i);else map.set(e.SD_SCHUL_CODE,[i]);});for(const list of map.values())list.sort((a,b)=>state.events[a].AA_YMD.localeCompare(state.events[b].AA_YMD));return map;}
const alrimiShown=items=>items.some(s=>alrimiStats.has(s.SD_SCHUL_CODE))||(!state.demo&&alrimiEnabled()&&alrimiReady!==false);
function sortSchools(items,evCount){const val={classes:classesOf,students:s=>alrimiStats.get(s.SD_SCHUL_CODE)?.students,events:evCount}[state.schoolSort],name=(a,b)=>a.SCHUL_NM.localeCompare(b.SCHUL_NM,'ko');return [...items].sort(val?(a,b)=>(val(b)??-1)-(val(a)??-1)||name(a,b):name);}
// 학년별 막대: 학교알리미 공시가 있으면 학년별 학생 수, 없으면 NEIS 학급 편성의 학년별 학급 수를 쓴다.
// 막대는 학교마다 따로 눈금을 잡아 학년별 분포 모양을 보여 준다. 학교 간 규모 비교는 지표 숫자와 정렬이 맡는다
// (공유 눈금은 학년당 1~250명 범위에서 작은 학교 막대가 모두 납작해져 읽을 수 없었다).
const classesOf=s=>classTotal(s)??alrimiStats.get(s.SD_SCHUL_CODE)?.classes;
function gradeData(s){
 const st=alrimiStats.get(s.SD_SCHUL_CODE),grades=st?.grades.filter(g=>g.isGrade&&g.students!=null)||[];
 if(grades.length)return {unit:'students',head:'학년별 학생 수',note:(st.year?st.year+' ':'')+'공시',bars:grades.map(g=>({label:g.short,value:g.students,title:g.label+' '+fmt(g.students)+'명'+(g.classes!=null?' · '+g.classes+'학급':'')}))};
 const c=classCache.get(classKey(s));
 if(c?.total)return {unit:'classes',head:'학년별 학급',note:ay()+'학년도 편성',bars:c.bars.map(b=>({label:b.label,value:b.count,title:b.label+' '+b.count+'학급'}))};
 return null;
}
function gradeBars(data){
 const max=Math.max(1,...data.bars.map(b=>b.value)),unit=data.unit==='students'?'명':'학급';
 const description=data.head+' '+data.bars.map(b=>b.label+' '+fmt(b.value)+unit).join(', ');
 // 과정이 많은 특수학교는 같은 눈금을 유지하면서 두 줄로 나눈다.
 const bars=data.bars.map(b=>{
  const height=(b.value/max*100).toFixed(2);
  return `<div class="gbar" title="${esc(b.title)}"><div class="gbar-plot"><b>${fmt(b.value)}</b><svg width="100%" height="${height}%" aria-hidden="true"><rect width="100%" height="100%"/></svg></div><small>${esc(b.label)}</small></div>`;
 });
 const count=bars.length>7?Math.ceil(bars.length/2):bars.length;
 const row=items=>`<div class="gbar-row">${items.join('')}</div>`;
 return `<div class="gbars" role="img" aria-label="${esc(description)}">${row(bars.slice(0,count))}${count<bars.length?row(bars.slice(count)):''}</div>`;
}
function schoolCard(s,evIdx,withAlrimi){
 const code=s.SD_SCHUL_CODE,st=alrimiStats.get(code),cls=color(s.SCHUL_KND_SC_NM),loading=state.busy&&state.eventsLoaded,ready=((state.eventsLoaded&&!loading)&&!state.failedSchools.has(code))||state.demo;
 const list=evIdx.get(code)||[],m=state.month.getMonth()+1,current=state.month.getFullYear()===now.getFullYear()&&state.month.getMonth()===now.getMonth();
 const upcoming=current?list.filter(i=>state.events[i].AA_YMD>=ymd(now)):[],shown=(upcoming.length?upcoming:list).slice(0,3);
 const metric=(label,value,unit,text=fmt(value))=>`<div><dt>${label}</dt><dd${value==null?' class="is-na"':value===0?' class="is-zero"':''}>${value==null?'—':text+`<small>${unit}</small>`}</dd></div>`;
 const founded=/^\d{4}/.test(s.FOND_YMD||'')?Number(s.FOND_YMD.slice(0,4)):null,events=ready?list.length:null;
 const metrics=withAlrimi?[metric('학급',classesOf(s),'학급'),metric('학생',st?.students,'명'),metric('교사',st?.teachers,'명'),metric('학교 일정',events,'건')]:[metric('학급',classTotal(s),'학급'),metric('학교 일정',events,'건'),metric('설립',founded,'년',String(founded))];
 const grade=gradeData(s);
 const tags=[s.FOND_SC_NM,{'남':'남학교','여':'여학교'}[s.COEDU_SC_NM]].filter(Boolean).join(' · ');
 const eventsBody=!ready?`<p class="sc-na${state.failedSchools.has(code)?' error-text':''}">${loading?'불러오는 중…':state.failedSchools.has(code)?'일정 조회에 실패했습니다. 다시 조회해 주세요.':'학사일정 조회 전입니다.'}</p>`:!list.length?`<p class="sc-na sc-empty">${icon('calendar')}등록된 학교 일정이 없습니다.</p>`:`<ul class="sc-events">${shown.map(i=>{const e=state.events[i];return `<li><button class="sc-event" data-event="${i}" title="${esc(e.EVENT_NM)}"><time>${shortDate(e.AA_YMD)}</time><span>${esc(e.EVENT_NM)}</span></button></li>`;}).join('')}</ul>`;
 const more=ready&&list.length>shown.length?`<button class="sc-more" data-school="${esc(code)}">${m}월 일정 ${list.length-shown.length}건 더 보기${icon('next')}</button>`:'';
 const info=[tags,townOf(s),s.ORG_TELNO].filter(Boolean).map(esc).join(' · ');
 const summary=`<div class="sc-summary">
  <div class="sc-head"><div class="sc-title">
   <h3 class="sc-name"><button class="text-button" data-school="${esc(code)}">${esc(s.SCHUL_NM)}</button><span class="badge ${cls}">${esc(s.SCHUL_KND_SC_NM)}</span></h3>
   <p class="sc-sub">${info}</p>
  </div><button class="icon-button" data-school="${esc(code)}" aria-label="${esc(s.SCHUL_NM)} 상세정보">${icon('next')}</button></div>
  <dl class="sc-metrics m${metrics.length}">${metrics.join('')}</dl>
 </div>`;
 const grades=grade?`<div class="sc-sec"><p class="sc-sec-head">${grade.head}<small>${esc(grade.note)}</small></p>${gradeBars(grade)}</div>`:state.eventsLoaded&&!state.demo?`<div class="sc-sec"><p class="sc-sec-head">학년별 학급</p><p class="sc-na">${state.busy?'불러오는 중…':classCache.has(classKey(s))?'공개된 학급 정보가 없습니다.':'학급 정보를 불러오지 못했습니다.'}</p></div>`:'';
 const schedule=state.eventsLoaded||state.demo?`<div class="sc-sec sc-schedule"><div class="sc-sec-head">${upcoming.length?'다가오는 일정':m+'월 일정'}${more}</div>${eventsBody}</div>`:'';
 return `<article class="school-card k-${cls}"><div class="sc-content">${summary}${grades}${schedule}</div></article>`;
}
function schoolTable(sorted,withAlrimi,evCount,ready){return `<div class="table-wrap"><table><thead><tr><th>학교명</th><th>학교급</th><th class="num">학급 수</th>${withAlrimi?'<th class="num">학생 수</th><th class="num">교사 수</th>':''}<th class="num">학교 일정</th><th>설립</th><th>주소 · 관할</th><th>전화번호</th></tr></thead><tbody>${sorted.map(s=>`<tr><td><button class="text-button" data-school="${esc(s.SD_SCHUL_CODE)}">${esc(s.SCHUL_NM)}${icon('external')}</button></td><td><span class="badge ${color(s.SCHUL_KND_SC_NM)}">${esc(s.SCHUL_KND_SC_NM)}</span></td><td class="num">${fmt(classesOf(s))}</td>${withAlrimi?`<td class="num">${fmt(alrimiStats.get(s.SD_SCHUL_CODE)?.students)}</td><td class="num">${fmt(alrimiStats.get(s.SD_SCHUL_CODE)?.teachers)}</td>`:''}<td class="num">${state.failedSchools.has(s.SD_SCHUL_CODE)?'조회 실패':ready?fmt(evCount(s)):'—'}</td><td>${esc(s.FOND_SC_NM)}</td><td>${esc(s.ORG_RDNMA)}<small>${esc(s.JU_ORG_NM)}</small></td><td class="nowrap">${esc(s.ORG_TELNO||'—')}</td></tr>`).join('')}</tbody></table></div>`;}
function schoolBoard(items){
 const withAlrimi=alrimiShown(items),evIdx=schoolEventIndex(),evCount=s=>(evIdx.get(s.SD_SCHUL_CODE)||[]).length,ready=(state.eventsLoaded&&!state.busy)||state.demo;
 const sorted=sortSchools(items,evCount);
 const prompt=!state.demo&&!state.eventsLoaded?`<div class="board-prompt">${icon('calendar-check')}<div><strong>지역을 선택하면 학교별 학급·일정 현황이 채워집니다.</strong><p>위의 관할 지역 버튼을 누르거나, 전체 ${fmt(items.length)}개교를 한 번에 조회하세요. 학교 수가 많으면 시간이 걸릴 수 있습니다.</p></div><button type="button" class="button primary compact" data-load-all>전체 지역 일정·학급 불러오기</button></div>`:'';
 if(state.schoolLayout==='table')return (prompt?`<div class="board-note">${prompt}</div>`:'')+schoolTable(sorted,withAlrimi,evCount,ready);
 const limit=items.length<=state.cardLimit+30?items.length:state.cardLimit;let budget=limit;
 const groups=types.slice(1).map(t=>[t,sorted.filter(s=>s.SCHUL_KND_SC_NM===t)]).filter(([,list])=>list.length).map(([t,list])=>{
  if(budget<=0)return '';const visible=list.slice(0,budget);budget-=visible.length;
  const classes=list.map(classesOf).filter(n=>n!=null),students=list.map(s=>alrimiStats.get(s.SD_SCHUL_CODE)?.students).filter(n=>n!=null),total=a=>fmt(a.reduce((x,n)=>x+n,0));
  const summary=[classes.length?`학급 <b>${total(classes)}</b>`:'',students.length?`학생 <b>${total(students)}</b>명`:''].filter(Boolean).join(' · ');
  return `<section class="school-group" aria-label="${t}"><div class="group-head"><span class="swatch ${color(t)}"></span><h3>${t}</h3><span class="chip-count">${fmt(list.length)}</span>${summary?`<small>${summary}</small>`:''}</div><div class="school-grid">${visible.map(s=>schoolCard(s,evIdx,withAlrimi)).join('')}</div></section>`;
 }).join('');
 const more=items.length-limit;
 return `<div class="board">${prompt}${groups}${more>0?`<div class="board-more"><button type="button" class="button" data-more-schools>${fmt(more)}개교 더 보기</button></div>`:''}</div>`;
}
// --- 시도 비교: 공시 스냅숏 요약(alrimi/summary.json, scripts/alrimi-summary.mjs)으로 17개 시도교육청을 한 화면에서 비교한다.
const officeShort={B10:'서울',C10:'부산',D10:'대구',E10:'인천',F10:'광주',G10:'대전',H10:'울산',I10:'세종',J10:'경기',K10:'강원',M10:'충북',N10:'충남',P10:'전북',Q10:'전남',R10:'경북',S10:'경남',T10:'제주'};
let officeSummary=null,summaryPromise=null,summaryError='';
function loadSummary(){return summaryPromise??=Promise.all([fetch('alrimi/summary.json').then(r=>{if(!r.ok)throw new Error('summary');return r.json();}),regionsData()]).then(([summary,regions])=>{officeSummary=officeRows(summary,regions);render();}).catch(()=>{summaryPromise=null;summaryError='시도 비교 자료(학교알리미 공시 요약)를 불러오지 못했습니다. 브라우저에서 새로고침해 보세요.';render();});}
function officeRows(summary,regions){
 // 학생 증감은 공시 이력의 첫 연도와 마지막 연도 합계(그해 학생이 있던 학교 전부)를 견준다. 순전입은 전입 − 전출 합계.
 const span=summary.historyYears||[],y0=span[0],y1=span.at(-1),hasSpan=!!y0&&y0!==y1;
 const derive=r=>({...r,perClass:r.classes?r.students/r.classes:null,perTeacher:r.teachers?r.students/r.teachers:null,smallRate:r.regular?r.small/r.regular:null,entry:r.g6?r.g1/r.g6:null,change:hasSpan&&r.then?(r.nowT-r.then)/r.then:null,net:r.moveIn||r.moveOut?r.moveIn-r.moveOut:null});
 const rows=Object.keys(offices).map(code=>{const k=summary.sidos[regions[sidoNameOf(code)]?.code]||{},parts=Object.entries(k),total=f=>parts.reduce((a,[,x])=>a+(x[f]||0),0),at=y=>parts.reduce((a,[,x])=>a+(x.trend?.[y]?.students||0),0),regular=parts.filter(([kind])=>kind!=='05');
  return {code,name:officeShort[code],full:offices[code],kinds:Object.fromEntries(types.slice(1).map(t=>[t,k[kindCodes[t]]?.students||0])),schools:total('schools'),students:total('students'),classes:total('classes'),teachers:total('teachers'),regular:regular.reduce((a,[,x])=>a+x.schools,0),small:regular.reduce((a,[,x])=>a+(x.small||0),0),g1:k['02']?.grades?.[0]||0,g6:k['02']?.grades?.[5]||0,then:at(y0),nowT:at(y1),moveIn:total('moveIn'),moveOut:total('moveOut'),
   staffing:staffingSum(parts.map(([kind,x])=>x.staffing&&{n:x.staffing.schools,has:x.staffing.has,kinds:{[kindNames[kind]]:{n:x.staffing.schools,has:x.staffing.has}},years:[x.staffing.year]}))};}).filter(r=>r.schools);
 const nation=['schools','students','classes','teachers','regular','small','g1','g6','then','nowT','moveIn','moveOut'].reduce((o,f)=>(o[f]=rows.reduce((a,r)=>a+r[f],0),o),{code:'',name:'전국',full:'전국 합계',staffing:staffingSum(rows.map(r=>r.staffing))});
 return {rows:rows.map(derive),nation:derive(nation),years:summary.years||[],fetched:summary.fetched||'',smallSchool:summary.smallSchool||60,span:hasSpan?y0+'→'+y1:''};
}
// 파생 지표는 머리글 아래에 기준을 적고(sub), 마우스를 올리면 정의(hint)를 보여 준다.
const officeCols=[['name','시도교육청'],['schools','학교'],['students','학생'],['perClass','학급당','학생 수(명)'],['perTeacher','교사 1인당','학생 수(명)'],['smallRate','소규모 학교',n=>`학생 ${n}명 이하`,n=>`학생 수가 ${n}명 이하인 초·중·고 비율(특수학교 제외). 교육부 적정규모학교 권고기준(지역별 60~300명)과 다른 단순 기준입니다.`],['entry','초1 ÷ 초6','100% 기준선',()=>'초등 1학년 학생 수 ÷ 6학년 학생 수. 100%보다 낮을수록 입학생이 줄고 있다는 뜻이며, 막대의 세로선이 100%입니다.'],['cohort','입학 예정',()=>cohortSub(officeFrom()),()=>cohortHint(officeFrom())],['change','학생 증감',()=>officeSummary?.span||'공시 이력',()=>'공시 이력의 첫 연도와 최신 연도의 학생 수를 견준 증감률. 그 사이 폐교·통합된 학교의 예전 학생 수도 기준 연도에 넣습니다.'],['net','순전입','전입 − 전출',()=>'전입 학생 수 − 전출 학생 수(학교알리미 전·출입 공시, 직전 학년도 기준). 같은 범위 안에서 옮긴 학생은 서로 지워집니다.']];
// 비교표가 좁아지면 지역명과 정렬 순서는 유지하고 선택한 지표 묶음만 보여 준다.
const metricGroups=[
 ['size','학교 규모',['schools','students','classes','teachers']],
 ['staff','교육 여건',['perClass','perTeacher','smallRate']],
 ['entry','입학 추세',['entry','cohort']],
 ['flow','증감·이동',['change','net']]
];
const metricGroup=key=>metricGroups.find(([,,keys])=>keys.includes(key))?.[0];
const selectedMetrics={districts:'size',offices:'size'};
function metricControls(view){
 return `<div class="metric-tabs segmented" role="group" aria-label="비교 지표">${metricGroups.map(([id,title])=>
  `<button type="button" data-metrics="${id}" aria-pressed="${selectedMetrics[view]===id}">${title}</button>`).join('')}</div>`;
}
function metricCells(cols,values){
 return cols.slice(1).map(([key])=>`<td class="num" data-group="${metricGroup(key)}">${values[key]}</td>`).join('');
}
const transfers=(inCount,outCount)=>`<small class="transfers"><span>전입 ${fmt(inCount)}</span> <span>전출 ${fmt(outCount)}</span></small>`;
const ratio=v=>v==null?'—':(v*100).toFixed(1)+'%';
// 미터: 비율(0~1)을 56px 트랙에 채운다. ref를 주면 그 값(초1÷초6의 100%)에 세로 기준선을 긋고 눈금을 max까지 늘린다.
const meter=(v,{max=1,ref}={})=>{if(v==null)return '—';const p=x=>Math.min(100,x/max*100).toFixed(1);return `<span class="meter"><svg width="56" height="6" aria-hidden="true"><rect class="meter-track" width="100%" height="6" rx="3"/>${v>0?`<rect class="meter-fill" width="${p(v)}%" height="6" rx="3"/>`:''}${ref?`<line class="meter-ref" x1="${p(ref)}%" x2="${p(ref)}%" y1="-1" y2="7" shape-rendering="crispEdges"/>`:''}</svg>${ratio(v)}</span>`;};
// 입학 예정 칸: 비율 미터 아래에 두 해의 인구를 작게 적는다.
const cohortCell=(r,max)=>meter(r.cohort,{max,ref:1})+(r.cohort!=null?`<small>${fmt(r.co[0].n)} → ${fmt(r.co.at(-1).n)}명</small>`:'');
// 초1÷초6·입학 예정 눈금: 기본 150%, 자료의 최댓값이 더 크면 0.5 단위로 올린다(모든 행이 같은 눈금).
const entryScale=(rows,key='entry')=>Math.max(1.5,Math.ceil(Math.max(0,...rows.map(r=>r[key]||0))*2)/2);
function officesView(){
 if(!officeSummary)return summaryError?`<div class="empty">${icon('layers')}<strong>자료를 불러오지 못했습니다</strong><p>${esc(summaryError)}</p></div>`:`<div class="empty">${icon('layers')}<p>시도 비교 자료를 불러오는 중…</p></div>`;
 const {years,fetched,smallSchool}=officeSummary,basis=(years.join('·')||'학교알리미')+' 공시';
 const from=officeFrom(),withCohort=(r,ages)=>{const co=cohortOf(ages,from);return {...r,co:co.series,cohort:co.ratio};};
 const rows=officeSummary.rows.map(r=>withCohort(r,cohortData?.byOffice[r.code]?.total)),nation=withCohort(officeSummary.nation,cohortData?.nation);
 const tiles=[['학교',fmt(nation.schools),'개교',rows.length+'개 시도교육청'],['학생',fmt(nation.students),'명',basis],['학급',fmt(nation.classes),'학급',basis],['교사',fmt(nation.teachers),'명',basis],['학급당 학생',dec(nation.perClass),'명',`교사 1인당 ${dec(nation.perTeacher)}명`],['소규모 학교',nation.smallRate==null?'—':(nation.smallRate*100).toFixed(1),'%',`학생 ${smallSchool}명 이하 초·중·고`]].map(([label,n,unit,note])=>kpiCell(label,n,unit,esc(note))).join('');
 // 학생 수 순위 막대(학교급별 누적). 막대 길이는 모든 시도가 같은 눈금이다.
 const byStudents=[...rows].sort((a,b)=>b.students-a.students),max=Math.max(1,...rows.map(r=>r.students));
 const bars=byStudents.map(r=>{
  const bar=stackedBar(r.full,'학생',r.students,'명',max,types.slice(1).map(t=>[t,r.kinds[t]]));
  return `<div class="sbar-row${r.code===state.loadedOffice&&!state.demo?' is-current':''}"><button class="text-button sbar-label" data-office="${r.code}" title="${esc(r.full)} 학교별 현황 보기">${esc(r.name)}</button>${bar}<b class="bar-value">${fmt(r.students)}<small>명</small></b></div>`;
 }).join('');
 const legend=`<ul class="strip-legend">${types.slice(1).map(t=>`<li><span class="swatch ${color(t)}"></span>${t} <b>${fmt(rows.reduce((a,r)=>a+r.kinds[t],0))}</b></li>`).join('')}</ul>`;
 const chart=chartCard({title:'시도교육청별 학생 수',caption:basis+' · 학교급별',body:legend+`<div class="sbars">${bars}</div>`,note:'시도 이름을 누르면 그 교육청의 학교별 현황으로 이동합니다.',wide:true});
 const key=state.officeSort,sorted=[...rows].sort((a,b)=>key==='name'?Object.keys(offices).indexOf(a.code)-Object.keys(offices).indexOf(b.code):(b[key]??-Infinity)-(a[key]??-Infinity)||0);
 const entryMax=entryScale(rows),cohortMax=entryScale(rows,'cohort');
 const cells=r=>metricCells(officeCols,{
  schools:fmt(r.schools),students:fmt(r.students),perClass:dec(r.perClass),perTeacher:dec(r.perTeacher),
  smallRate:meter(r.smallRate),entry:meter(r.entry,{max:entryMax,ref:1}),cohort:cohortCell(r,cohortMax),
  change:signedPct(r.change)+(r.change!=null?`<small>${signed(r.nowT-r.then)}명</small>`:''),
  net:signed(r.net)+(r.net!=null?transfers(r.moveIn,r.moveOut):'')
 });
 // 시도 이름 자체가 '학교별 현황'으로 가는 링크라 별도의 '학교 보기' 열은 두지 않는다.
 const table=`${metricControls('offices')}<div class="table-wrap" data-metrics-view="${selectedMetrics.offices}"><table class="office-table"><thead><tr>${sortHeads(officeCols,key,'office-sort',smallSchool).join('')}</tr></thead><tbody>${sorted.map(r=>`<tr class="${r.code===state.loadedOffice&&!state.demo?'is-current':''}"><td><button type="button" class="text-button" data-office="${r.code}" title="${esc(r.full)} 학교별 현황 보기"><b>${esc(r.name)}</b>${icon('next')}</button><small>${esc(r.full)}</small></td>${cells(r)}</tr>`).join('')}</tbody><tfoot><tr><td><b>전국</b><small>${fmt(rows.length)}개 시도교육청</small></td>${cells(nation)}</tr></tfoot></table></div>`;
 const compare=chartCard({title:'시도교육청 비교표',caption:`${rows.length}개 시도교육청 · 시도 이름을 누르면 학교별 현황`,body:table,note:`<dl class="defs"><dt>학교 수</dt><dd>학생이 있는 공시 학교(분교·방송통신중 포함)</dd><dt>학급당·교사 1인당</dt><dd>시도 합계 학생 수를 학급·교사 수로 나눈 값</dd><dt>소규모 학교</dt><dd>학생 ${smallSchool}명 이하 초·중·고 비율(특수학교 제외). 교육부 적정규모학교 권고기준(지역별 60~300명)과 다른 단순 기준입니다.</dd><dt>초1 ÷ 초6</dt><dd>초등 1학년 학생 수 ÷ 6학년 학생 수. 100% 미만이면 입학생이 줄고 있다는 뜻이며 막대의 세로선이 100%입니다.</dd>${cohortDef(from)}<dt>학생 증감</dt><dd>${esc(officeSummary.span||"공시 이력")} 공시의 학생 수를 견준 증감률. 그 사이 폐교·통합된 학교의 예전 학생 수도 기준 연도에 넣습니다.</dd><dt>순전입</dt><dd>전입 학생 수 − 전출 학생 수(학교알리미 전·출입 공시, 직전 학년도 기준). 같은 범위 안에서 옮긴 학생은 서로 지워집니다.</dd><dt>출처</dt><dd>학교알리미 ${esc(basis)}(${esc(fetched)} 수집)${cohortData?' · 행정안전부 주민등록 인구통계':''}</dd></dl>`,wide:true});
 const staffing=staffingCard({rows,total:nation,first:'시도교육청',current:r=>r.code===state.loadedOffice&&!state.demo,
  order:(a,b)=>Object.keys(offices).indexOf(a.code)-Object.keys(offices).indexOf(b.code),
  nameCell:r=>`<button type="button" class="text-button" data-office="${r.code}" title="${esc(r.full)} 학교별 현황 보기"><b>${esc(r.name)}</b>${icon('next')}</button><small>${esc(r.full)}</small>`,
  totalCell:`<b>전국</b><small>${fmt(rows.length)}개 시도교육청</small>`});
 return `<section class="kpis card even" aria-label="전국 지표">${tiles}</section><div class="overview">${chart}${compare}${staffing}</div>`;
}
// --- 지역 비교: 불러온 교육청 안의 시·군·구를 학교알리미 공시(스냅숏)로 나란히 비교한다. NEIS 일정 호출이 없다.
// 지역은 학교 도로명 주소의 시·군·구 기준이고, 선택한 관할 지역과 관계없이 교육청 전체 학교를 쓴다.
const compareCols=[['name','지역'],['schools','학교'],['students','학생'],['classes','학급'],['teachers','교사'],['perClass','학급당','학생 수(명)'],['perTeacher','교사 1인당','학생 수(명)'],['smallRate','소규모 학교',()=>`학생 ${smallLimit()}명 이하`,()=>`학생 수가 ${smallLimit()}명 이하인 초·중·고 비율(특수학교 제외). 교육부 적정규모학교 권고기준(지역별 60~300명)과 다른 단순 기준입니다.`],['entry','초1 ÷ 초6','100% 기준선',()=>'초등 1학년 학생 수 ÷ 6학년 학생 수. 100%보다 낮을수록 입학생이 줄고 있다는 뜻이며, 막대의 세로선이 100%입니다.'],['cohort','입학 예정',()=>cohortSub(cohortFrom()),()=>cohortHint(cohortFrom())],['change','학생 증감',()=>trendSpan||'공시 이력',()=>'공시 이력의 첫 연도와 최신 연도의 학생 수를 견준 증감률. 그 사이 폐교·통합된 학교의 예전 학생 수도 기준 연도에 넣습니다.'],['net','순전입','전입 − 전출',()=>'전입 학생 수 − 전출 학생 수(학교알리미 전·출입 공시, 직전 학년도 기준). 같은 범위 안에서 옮긴 학생은 서로 지워집니다.']];
let trendSpan='';
const compareVal={change:r=>r.change?.rate,net:r=>r.move?.net,schools:r=>r.list.length,students:r=>r.a.nS?r.a.students:null,classes:r=>r.a.nC?r.a.classes:null,teachers:r=>r.a.nT?r.a.teachers:null,perClass:r=>r.a.perClass,perTeacher:r=>r.a.perTeacher,smallRate:r=>r.smallRate,entry:r=>r.entry,cohort:r=>r.cohort};
// 정렬 머리글: 이름은 가나다순(위 화살표), 나머지는 큰 값부터(아래 화살표). 화살표 아이콘은 모든 열에 두고 CSS가 th의 aria-sort로 상태를 그린다.
// sub·hint는 문자열이거나 arg(시도교육청 화면의 소규모 학교 기준 등)를 받는 함수.
function sortHeads(cols,key,attr,arg){const text=f=>typeof f==='function'?f(arg):f||'';return cols.map(([k,label,sub,hint])=>`<th${metricGroup(k)&&attr!=='district-sort'?` data-group="${metricGroup(k)}"`:''} class="${k==='name'?'':'num'}"${key===k?` aria-sort="${k==='name'?'ascending':'descending'}"`:''}><button type="button" class="sort-th${key===k?' is-sorted':''}" data-${attr}="${k}"${hint?` title="${esc(text(hint))}"`:''}><span class="sort-label">${label}${icon('next')}</span>${sub?`<small>${esc(text(sub))}</small>`:''}</button></th>`);}
// district: 지역 이름, 합계는 빈 문자열(입학 예정은 교육청 전체 인구, 학생 증감은 교육청 전체 폐교를 쓴다).
function compareRow(name,list,from,district=name){
 const a=agg(list,true),kinds=Object.fromEntries(types.slice(1).map(t=>{const l=list.filter(s=>s.SCHUL_KND_SC_NM===t);return [t,{n:l.length,students:l.reduce((x,s)=>x+(studentsOf(s)||0),0)}];}));
 let g1=0,g6=0;for(const s of list){if(s.SCHUL_KND_SC_NM!=='초등학교')continue;const gs=alrimiStats.get(s.SD_SCHUL_CODE)?.grades||[];g1+=gs.find(g=>g.label==='1학년')?.students||0;g6+=gs.find(g=>g.label==='6학년')?.students||0;}
 const co=cohortOf(cohortAges(state.loadedOffice,district),from);
 return {name,list,a,kinds,smallRate:a.regular?a.small/a.regular:null,entry:g6?g1/g6:null,change:changeOf(list,district||null),move:moveOf(list),co:co.series,cohort:co.ratio,staffing:staffingOf(list)};
}
function compareData(){
 const map=new Map();for(const s of state.allSchools){const d=districtOf(s);if(!map.has(d))map.set(d,[]);map.get(d).push(s);}
 const from=cohortFrom(),total=compareRow('합계',state.allSchools,from,'');trendSpan=total.change?total.change.base+'→'+total.change.latest:'';
 return {rows:[...map].map(([name,list])=>compareRow(name,list,from)),total,from};
}
// 학교급 누적 가로막대(모든 지역 같은 눈금). 지역 이름을 누르면 그 지역의 한눈에 보기로 간다.
function stackBars(rows,{value,part,unit,label}){
 const max=Math.max(1,...rows.map(value));
 return `<div class="sbars">${rows.map(r=>{
  const total=value(r),bar=stackedBar(r.name,label,total,unit,max,types.slice(1).map(t=>[t,part(r,t)]));
  return `<div class="sbar-row wide${r.name===state.loadedDistrict?' is-current':''}"><button type="button" class="text-button sbar-label" data-district="${esc(r.name)}" data-go="overview" title="${esc(r.name)} 한눈에 보기">${esc(r.name)}</button>${bar}<b class="bar-value">${fmt(total)}<small>${unit}</small></b></div>`;
 }).join('')}</div>`;
}
const kindTotals=(rows,part)=>`<ul class="strip-legend">${types.slice(1).map(t=>`<li><span class="swatch ${color(t)}"></span>${t} <b>${fmt(rows.reduce((x,r)=>x+part(r,t),0))}</b></li>`).join('')}</ul>`;
const regroupedDef=()=>{const g=cohortData?.byOffice[state.loadedOffice]?.regrouped||[];return g.length?`<dt>구 개편</dt><dd>${esc(g.join('·'))}의 입학 예정 인구는 개편 전 읍·면·동 인구를 새 구로 다시 묶은 값입니다.</dd>`:'';};
function compareView(){
 if(!state.allSchools.length)return `<div class="chart-card span-12">${chartEmpty(state.loadingSchools||state.busy?'학교 정보를 불러오는 중입니다.':'교육청을 선택해 학교를 불러오세요.','layers')}</div>`;
 const {rows,total,from}=compareData(),t=total.a,years=[...new Set(state.allSchools.map(s=>alrimiStats.get(s.SD_SCHUL_CODE)?.year).filter(Boolean))].sort();
 const basis=t.nS?(years.join('·')||'학교알리미')+' 공시'+(t.nS<total.list.length?` · ${fmt(t.nS)}/${fmt(total.list.length)}개교`:''):state.demo?'데모에서는 제공하지 않음':'학교알리미 공시 불러오는 중…';
 const tiles=[['학교',fmt(total.list.length),'개교',`${rows.length}개 시·군·구`],['학생',t.nS?fmt(t.students):'—','명',basis,changeRef(total.list,null)],['학급',t.nC?fmt(t.classes):'—','학급',basis],['교사',t.nT?fmt(t.teachers):'—','명',basis],['학급당 학생',dec(t.perClass),'명',t.perTeacher!=null?`교사 1인당 ${dec(t.perTeacher)}명`:basis,t.perClass!=null?refLine('perClass',dec,'학급당 학생 수 기준값 · 학교알리미 공시 요약',false):''],['소규모 학교',total.smallRate==null?'—':(total.smallRate*100).toFixed(1),'%',t.regular?`${fmt(t.small)}개교 · 학생 ${smallLimit()}명 이하`:basis,total.smallRate!=null?refLine('smallRate',ratio,'소규모 학교 비율 기준값 · 학교알리미 공시 요약',false):'']].map(([label,n,unit,note,extra])=>kpiCell(label,n,unit,esc(note)+(extra||''))).join('');
 const bySchools=[...rows].sort((a,b)=>b.list.length-a.list.length||a.name.localeCompare(b.name,'ko'));
 const schoolsChart=chartCard({title:'지역별 학교 수',caption:'학교급별',body:kindTotals(rows,(r,k)=>r.kinds[k].n)+stackBars(bySchools,{value:r=>r.list.length,part:(r,k)=>r.kinds[k].n,unit:'개교',label:'학교'}),span:6});
 const byStudents=[...rows].sort((a,b)=>(b.a.students||0)-(a.a.students||0)||a.name.localeCompare(b.name,'ko'));
 const studentsChart=chartCard({title:'지역별 학생 수',caption:basis+' · 학교급별',body:t.nS?kindTotals(rows,(r,k)=>r.kinds[k].students)+stackBars(byStudents,{value:r=>r.a.students||0,part:(r,k)=>r.kinds[k].students,unit:'명',label:'학생'}):chartEmpty(state.demo?'데모에서는 학생 수를 제공하지 않습니다.':'학교알리미 공시 자료를 불러오는 중입니다.','users'),span:6});
 const key=state.compareSort,val=compareVal[key],byName=(a,b)=>a.name.localeCompare(b.name,'ko');
 const sorted=[...rows].sort(val?(a,b)=>(val(b)??-Infinity)-(val(a)??-Infinity)||byName(a,b):byName);
 const kindLine=r=>types.slice(1).map(k=>r.kinds[k].n?`<span>${k==='특수학교'?'특수':k[0]} ${r.kinds[k].n}</span>`:'').filter(Boolean).join(' ');
 const entryMax=entryScale(rows),cohortMax=entryScale(rows,'cohort');
 const cells=r=>metricCells(compareCols,{
  schools:`<b>${fmt(r.list.length)}</b><small class="kind-counts">${kindLine(r)}</small>`,
  students:r.a.nS?fmt(r.a.students):'—',classes:r.a.nC?fmt(r.a.classes):'—',teachers:r.a.nT?fmt(r.a.teachers):'—',
  perClass:dec(r.a.perClass),perTeacher:dec(r.a.perTeacher),
  smallRate:meter(r.smallRate)+(r.a.regular?`<small>${fmt(r.a.small)}/${fmt(r.a.regular)}개교</small>`:''),
  entry:meter(r.entry,{max:entryMax,ref:1}),cohort:cohortCell(r,cohortMax),
  change:signedPct(r.change?.rate)+(r.change?`<small>${signed(r.change.delta)}명</small>`:''),
  net:signed(r.move?.net)+(r.move?transfers(r.move.moveIn,r.move.moveOut):'')
 });
 const table=`${metricControls('districts')}<div class="table-wrap" data-metrics-view="${selectedMetrics.districts}"><table class="office-table compare-table">
  <thead><tr>${sortHeads(compareCols,key,'compare-sort').join('')}</tr></thead>
  <tbody>${sorted.map(r=>`<tr class="${r.name===state.loadedDistrict?'is-current':''}">
   <td><button type="button" class="text-button" data-district="${esc(r.name)}" data-go="overview" title="${esc(r.name)} 한눈에 보기"><b>${esc(r.name)}</b></button>
   <button type="button" class="text-button" data-district="${esc(r.name)}" data-go="schools" aria-label="${esc(r.name)} 학교 보기">학교 보기${icon('next')}</button></td>
   ${cells(r)}</tr>`).join('')}</tbody>
  <tfoot><tr><td><b>합계</b><small>${fmt(rows.length)}개 시·군·구</small></td>${cells(total)}</tr></tfoot>
 </table></div>`;
 const compare=chartCard({title:'지역 비교표',caption:`${rows.length}개 시·군·구`,body:table,note:`<dl class="defs"><dt>지역</dt><dd>학교 도로명 주소의 시·군·구 기준(교육지원청 관할 구역과 다를 수 있습니다). 이름을 누르면 그 지역의 한눈에 보기로, '학교 보기'는 학교별 현황으로 이동합니다.</dd><dt>학생·학급·교사</dt><dd>학교알리미 ${esc(years.join('·')||'')} 공시를 학교별로 더한 값. 학급당·교사 1인당 학생도 그 합계로 나눈 값</dd><dt>소규모 학교</dt><dd>학생 ${smallLimit()}명 이하 초·중·고 비율(특수학교 제외)</dd><dt>초1 ÷ 초6</dt><dd>초등 1학년 학생 수 ÷ 6학년 학생 수. 100% 미만이면 입학생이 줄고 있다는 뜻이며 막대의 세로선이 100%입니다.</dd><dt>학생 증감</dt><dd>${esc(trendSpan||"공시 이력")} 공시의 학생 수를 견준 증감률. 그 사이 폐교·통합된 학교의 예전 학생 수도 기준 연도에 넣습니다. 폐교는 학교알리미 지역명의 시·군·구로 나눕니다.</dd><dt>순전입</dt><dd>전입 학생 수 − 전출 학생 수(학교알리미 전·출입 공시, 직전 학년도 기준). 같은 범위 안에서 옮긴 학생은 서로 지워집니다.</dd>${state.demo?'':cohortDef(from)+regroupedDef()}</dl>`,span:12});
 const staffing=staffingCard({rows,total,first:'지역',order:byName,current:r=>r.name===state.loadedDistrict,
  nameCell:r=>`<button type="button" class="text-button" data-district="${esc(r.name)}" data-go="overview" title="${esc(r.name)} 한눈에 보기"><b>${esc(r.name)}</b></button>`,
  totalCell:`<b>합계</b><small>${fmt(rows.length)}개 시·군·구</small>`});
 return `<section class="kpis card even" aria-label="교육청 지표">${tiles}</section><div class="overview">${schoolsChart}${studentsChart}${compare}${staffing}</div>`;
}
// --- 비교과 교사 배치: 보건·영양·전문상담·사서교사가 1명 이상인 초·중·고의 비율(학교알리미 자격종별 교원 64, 스냅숏 전용).
// 자격 기준이라 기간제 교원도 자격대로 들어가고(직위별 22에서는 '기간제교사' 한 칸), 다른 학교 소속 순회·겸임 교사와 직원(영양사·사서)은 빠진다.
const nonSubjectRoles=[['nurse','보건교사'],['dietitian','영양교사'],['counselor','전문상담교사'],['librarian','사서교사']];
const regularKinds=['초등학교','중학교','고등학교'];
// 배치 집계 {n: 대상 학교, has: 역할별 배치 학교, kinds: 학교급별 {n, has}, years: 공시 연도}를 더한다. 대상이 없으면 null.
function staffingSum(parts){
 const r={n:0,has:[0,0,0,0],kinds:{},years:[]};
 for(const p of parts){
  if(!p?.n)continue;
  r.n+=p.n;p.has.forEach((v,i)=>r.has[i]+=v);
  for(const [t,k] of Object.entries(p.kinds)){const o=r.kinds[t]??={n:0,has:[0,0,0,0]};o.n+=k.n;k.has.forEach((v,i)=>o.has[i]+=v);}
  for(const y of p.years)if(!r.years.includes(y))r.years.push(y);
 }
 r.years.sort();
 return r.n?r:null;
}
// 학교 목록(NEIS)의 비교과 교사 배치. 특수학교와 공시가 없는 학교(부설 방송통신중 등)는 대상에서 뺀다.
function staffingOf(list){return staffingSum(list.map(s=>{const x=alrimiStats.get(s.SD_SCHUL_CODE)?.more?.nonSubject,t=s.SCHUL_KND_SC_NM;if(!x||!regularKinds.includes(t))return null;const has=x.counts.map(v=>v>0?1:0);return {n:1,has,kinds:{[t]:{n:1,has}},years:[x.year]};}));}
const staffingRate=(r,i)=>r.staffing?r.staffing.has[i]/r.staffing.n:null;
// CSV 열: 대상 학교 수와 역할별 배치 학교 수·비율(%).
const staffingCsvHead=['비교과 교사 대상 학교(초·중·고)',...nonSubjectRoles.flatMap(([,l])=>[`${l} 배치 학교`,`${l} 배치 비율(%)`])];
const staffingCsv=s=>s?[s.n,...s.has.flatMap(v=>[v,(v/s.n*100).toFixed(1)])]:staffingCsvHead.map(()=>'');
// 지역 비교·시도 비교 공용 카드. 칸 아래 작은 글씨는 배치 학교/대상 학교, 툴팁은 학교급별 수. order는 이름순 정렬, current는 지금 보는 행.
function staffingCard({rows,total,first,nameCell,totalCell,order,current}){
 if(!total?.staffing)return '';
 const key=state.staffingSort,idx=nonSubjectRoles.findIndex(([k])=>k===key);
 const sorted=[...rows].sort(idx<0?order:(a,b)=>(staffingRate(b,idx)??-Infinity)-(staffingRate(a,idx)??-Infinity)||order(a,b));
 const cols=[['name',first],...nonSubjectRoles.map(([k,label])=>[k,label,'배치 학교',`${label}가 1명 이상인 초·중·고 비율(자격 기준, 기간제 포함)`])];
 const cells=r=>nonSubjectRoles.map((_,i)=>{const s=r.staffing;if(!s)return '<td class="num">—</td>';const by=regularKinds.filter(t=>s.kinds[t]).map(t=>`${t[0]} ${fmt(s.kinds[t].has[i])}/${fmt(s.kinds[t].n)}`).join(' · ');return `<td class="num">${meter(s.has[i]/s.n)}<small title="${esc(by)}">${fmt(s.has[i])}/${fmt(s.n)}개교</small></td>`;}).join('');
 const table=`<div class="table-wrap"><table class="office-table staffing-table"><thead><tr>${sortHeads(cols,key,'staffing-sort').join('')}</tr></thead><tbody>${sorted.map(r=>`<tr class="${current(r)?'is-current':''}"><td>${nameCell(r)}</td>${cells(r)}</tr>`).join('')}</tbody><tfoot><tr><td>${totalCell}</td>${cells(total)}</tr></tfoot></table></div>`;
 const years=total.staffing.years.join('·');
 const note=`<dl class="defs"><dt>배치 학교</dt><dd>그 자격으로 근무하는 교원이 1명 이상인 학교의 비율. 칸 아래 숫자는 배치 학교 수/대상 학교 수이고, 마우스를 올리면 학교급별 수가 나옵니다.</dd><dt>대상 학교</dt><dd>자격종별 교원 공시가 있는 초·중·고(특수학교 제외)</dd><dt>자격 기준</dt><dd>자격종별 교원 현황이라 기간제 교원도 가진 자격대로 셉니다. 직위별 교원 현황은 기간제 교원을 '기간제교사' 한 칸에 묶어 네 교사가 더 적게 나옵니다.</dd><dt>세지 않는 사람</dt><dd>다른 학교나 교육지원청 소속의 순회·겸임 교사와 영양사·사서 같은 직원. 급식을 이웃 학교에서 조리해 받거나 통합운영학교라 교사가 한 학교에만 잡히면, 실제로 그 일을 맡는 사람이 있어도 배치되지 않은 학교로 셉니다.</dd><dt>출처</dt><dd>학교알리미 자격종별 교원 현황(${esc(years)} 공시)</dd></dl>`;
 return chartCard({title:'비교과 교사 배치',caption:`보건·영양·전문상담·사서교사 · ${years} 공시 · 초·중·고 ${fmt(total.staffing.n)}개교`,body:table,note,span:12});
}
// 지역을 하나 골라 불러온 경우 다른 지역 학교의 공시 수치가 아직 없으므로, 지역 비교를 열 때 교육청 전체를 한 번 맞춘다.
let alrimiAllOffice='',alrimiAllBusy=false;
function ensureAllAlrimi(){
 if(state.demo||!state.allSchools.length||state.loadingSchools||alrimiAllOffice===state.loadedOffice)return;
 alrimiAllOffice=state.loadedOffice;alrimiAllBusy=true;
 loadAlrimi(state.allSchools).then(()=>{alrimiAllBusy=false;if(state.view==='districts'||state.view==='map')render();},()=>{alrimiAllBusy=false;alrimiAllOffice='';});
}
// --- 학교 지도: 시·군·구 경계(geo/<교육청 코드>.json, scripts/build-geo.mjs)와 학교 좌표(geo/schools-<시도 코드>.json, npm run fetch:geo)로
// 교육청 전체를 인라인 SVG 지도로 그린다. 시·군·구는 고른 지표의 분위수 단계(회색 5단)로 칠하고, 학교는 학교급 색 점(클수록 학생이 많음)으로 찍는다.
// 관할 지역을 고르면 그 지역으로 확대한다. 좌표는 학교알리미 학교 코드로 잇기 때문에 공시와 매칭된 학교만 점이 찍힌다.
// 지역 값은 지역 비교와 같이 공시 값만 쓴다(agg(list,true)).
state.mapMetric='students';state.mapHide=new Set();
// 지형 음영(geo/<교육청>-relief.png)은 기본으로 끄고, 사용자가 바꾸면 그 선택을 기억한다.
state.mapRelief=(()=>{try{return localStorage.getItem('mapRelief')==='1';}catch{return false;}})();
// 행정구역 원본(d)은 그대로 두고, 해안선을 반영한 경로(land)가 있으면 지도 전체를 육지에 맞춰 자른다.
// 읍면 경계의 바깥쪽 반 획까지 잘라야 바다에 점선이 남지 않는다. 학교 점과 이름은 자르지 않는다.
const displayPath=d=>d.land||d.d;
function coastLayers(shape,id,marks){
 if(!marks||!shape.districts.some(d=>d.land))return marks;
 const paths=shape.districts.map(d=>`<path clip-rule="evenodd" d="${displayPath(d)}"/>`).join('');
 return `<defs><clipPath id="${id}">${paths}</clipPath></defs><g clip-path="url(#${id})">${marks}</g>`;
}
const coastCredit=shape=>shape.districts.some(d=>d.land)?' 해안선 · <a href="https://openfreemap.org/" target="_blank" rel="noopener">OpenFreeMap</a> © <a href="https://openmaptiles.org/" target="_blank" rel="noopener">OpenMapTiles</a> · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">© OpenStreetMap contributors</a>':'';
// 지형 음영 그림: 시·군·구 색 위, 읍·면 경계·학교 점 아래에 지도 전체 크기로 깐다.
// 그림이 시·군·구 사이 흰 경계선을 덮으므로 경계선만 그 위에 한 번 더 긋는다.
const reliefMark=()=>state.mapRelief?`<image class="map-relief" href="geo/${mapData.office}-relief.png" x="0" y="0" width="${mapData.shape.w}" height="${mapData.shape.h}" preserveAspectRatio="none"/><g class="map-borders">${mapData.shape.districts.map(d=>`<path d="${displayPath(d)}"/>`).join('')}</g>`:'';
const reliefSource='지형 음영: AWS Terrain Tiles(SRTM 등 고도 자료)';
// 지형 음영 켜기·끄기 스위치. 학교 지도와 한눈에 보기의 작은 지도가 같은 설정(state.mapRelief)을 쓴다.
const reliefToggle=()=>`<button type="button" class="relief-toggle" role="switch" aria-checked="${state.mapRelief}" data-map-relief><span class="switch" aria-hidden="true"></span>지형 음영</button>`;
// 초등학교 통학구역(geo/<교육청>-zones.json, scripts/build-zones.mjs)은 학교 지도에서 지역을 고르고 스위치를 켰을 때만 받는다. 기본은 끔, 선택은 기억한다.
// 교육청 코드 → {source, base, zones:{시·군·구:[{n:이름, g:0 통학구역|1 공동통학구역, d:경로}]}}.
state.mapZones=(()=>{try{return localStorage.getItem('mapZones')==='1';}catch{return false;}})();
const mapZoneFiles=new Map();
function zonesFor(office){if(!mapZoneFiles.has(office)){mapZoneFiles.set(office,null);geoFile(office+'-zones.json').then(d=>d,()=>({zones:{},failed:true})).then(d=>{mapZoneFiles.set(office,d);if(state.view==='map'&&state.loadedOffice===office)renderMap();});}return mapZoneFiles.get(office);}
const zoneToggle=()=>`<button type="button" class="relief-toggle" role="switch" aria-checked="${state.mapZones}" data-map-zones title="초등학교 통학구역 경계를 겹쳐 봅니다"><span class="switch" aria-hidden="true"></span>통학구역</button>`;
// '거진초통학구역' → '거진초 통학구역'. 기준일 '2026-09-20' → '2026.9.20'.
const zoneLabel=n=>String(n||'').replace(/(제한적)?(공동(?:\(일방\))?통학구역|통학구역)$/,m=>' '+m);
const zoneBase=d=>String(d||'').replace(/^(\d{4})-(\d\d)-(\d\d)$/,(m,y,mo,da)=>`${y}.${+mo}.${+da}`);
const zoneSource=data=>`통학구역: ${data.source||'한국교육시설안전원 초등학교통학구역'}${data.base?`(${zoneBase(data.base)} 기준)`:''}`;
const geoFiles=new Map();
const geoFile=name=>{if(!geoFiles.has(name))geoFiles.set(name,fetch('geo/'+name).then(r=>{if(!r.ok)throw new Error(name);return r.json();}).catch(error=>{geoFiles.delete(name);throw error;}));return geoFiles.get(name);};
// mapFailed: 지도 자료를 받지 못한 교육청. 다시 그릴 때마다 재요청하지 않도록(새로고침해야 다시 받는다) 기억한다.
// mapExportInfo: 마지막으로 그린 학교 지도의 제목·부제·출처·파일 이름(내보내기에 쓴다).
let mapExportInfo=null;
let mapData=null,mapError='',mapLoading='',mapFailed='',mapPx=720,mapView=null,mapLabels={districts:[],schools:[],towns:[]};
// 읍·면 경계(geo/<교육청>-towns.json)는 지역을 골랐을 때만 받는다. 교육청 코드 → {towns:{시·군·구:[{name,d,lx,ly}]}}.
const mapTowns=new Map();
function townsFor(office){if(!mapTowns.has(office)){mapTowns.set(office,null);geoFile(office+'-towns.json').then(d=>d,()=>({towns:{}})).then(d=>{mapTowns.set(office,d);if(state.view==='map'&&state.loadedOffice===office)renderMap();});}return mapTowns.get(office);}// mapPx: 지도가 실제로 그려진 폭(px). 점·글자 크기를 화면 px로 맞추는 데 쓴다.
// 경로 문자열(M x,y L x,y … Z)의 경계 상자 [x1,y1,x2,y2].
function pathBox(d){const n=d.match(/-?\d+(?:\.\d+)?/g).map(Number),b=[Infinity,Infinity,-Infinity,-Infinity];for(let i=0;i+1<n.length;i+=2){b[0]=Math.min(b[0],n[i]);b[1]=Math.min(b[1],n[i+1]);b[2]=Math.max(b[2],n[i]);b[3]=Math.max(b[3],n[i+1]);}return b;}
function loadMap(){
 const office=state.loadedOffice;if(state.demo||mapData?.office===office||mapLoading===office||mapFailed===office)return;
 mapLoading=office;mapError='';
 regionsData().then(regions=>{const sido=regions[sidoNameOf(office)]?.code;return Promise.all([geoFile(office+'.json'),sido?geoFile('schools-'+sido+'.json'):{}]);})
  .then(([shape,points])=>{if(state.loadedOffice===office)mapData={office,shape,points,boxes:new Map(shape.districts.map(d=>[d.name,pathBox(displayPath(d))]))};})
  .catch(()=>{mapFailed=office;mapError='지도 자료를 불러오지 못했습니다. 새로고침해 다시 시도하세요.';})
  .finally(()=>{if(mapLoading===office)mapLoading='';if(state.view==='map'||state.view==='overview')render();});
}
// 학교 좌표 → 지도 좌표(build-geo.mjs와 같은 투영). 본토 가까이 옮겨 그린 섬 지역(울릉군·옹진군)은 학교도 같이 옮긴다.
function mapPoint(s){
 const code=alrimiStats.get(s.SD_SCHUL_CODE)?.code,ll=code&&mapData.points[code];if(!ll)return null;
 let [lat,lng]=ll;const {proj,insets=[]}=mapData.shape;
 for(const i of insets)if(lng>=i.lng[0]&&lng<=i.lng[1]&&lat>=i.lat[0]&&lat<=i.lat[1]){lng+=i.dx;lat+=i.dy;break;}
 return [(lng-proj.lng0)*proj.kx+proj.pad,(proj.lat0-lat)*proj.ky+proj.pad];
}
// [이름, 지역 값, 숫자 표기, 단위]. '색칠 없음'은 지역을 한 가지 회색으로 두고 학교 점만 본다.
const mapMetrics={students:['학생 수',r=>r.a.nS?r.a.students:null,fmt,'명'],perClass:['학급당 학생',r=>r.a.perClass,dec,'명'],small:['소규모 학교 비율',r=>r.a.regular?r.a.small/r.a.regular:null,v=>(v*100).toFixed(1),'%'],none:['색칠 없음']};
// 분위수 단계: 값이 있는 지역을 다섯 묶음(값 종류가 적으면 그만큼)으로 나누고 회색 램프 0~4에 고르게 펼친다. 범례는 묶음마다 실제 최소~최대.
function mapScale(rows,val){
 const vals=rows.map(val).filter(v=>v!=null).sort((a,b)=>a-b),k=Math.min(5,new Set(vals).size);if(!k)return null;
 const breaks=Array.from({length:k-1},(_,i)=>vals[Math.floor((i+1)*vals.length/k)]),classOf=v=>breaks.filter(b=>v>=b).length,step=i=>k===1?2:Math.round(i*4/(k-1));
 const groups=Array.from({length:k},(_,i)=>{const list=vals.filter(v=>classOf(v)===i);return list.length?{step:step(i),lo:list[0],hi:list[list.length-1]}:null;}).filter(Boolean);
 return {stepOf:v=>v==null?-1:step(classOf(v)),groups};
}
// 지도 학교 이름표: 퇴계초·춘천여고·춘천교대부설초·건국대사대부고·기린진동분교처럼 줄인다. 특수학교(○○학교)는 그대로.
const shortSchool=n=>String(n||'').replace(/\s+/g,'').replace(/(초등학교|중학교)(.+)분교장$/,'$2분교').replace('교육대학교','교대').replace(/대학교사범대학부[설속]/,'대사대부').replace(/대학교부[설속]/,'대부').replace(/여자(중|고)/,'여$1').replace(/초등학교$/,'초').replace(/중학교$/,'중').replace(/고등학교$/,'고');
// 점 반지름(화면 px): 학생 수의 제곱근에 비례(면적이 학생 수를 따라가게), 공시가 없는 학교는 가장 작은 점.
const dotPx=(n,max)=>n==null?2.2:2.6+8.4*Math.sqrt(n/max);
// 보이는 범위 [x,y,w,h]: 전체 지역은 교육청 전체, 지역을 고르면 그 지역 상자를 25% 넓혀 지도와 같은 비율로 맞춘다(너무 작은 구는 1/8까지만 확대).
function mapFrame(focus){
 const {shape}=mapData,box=focus&&mapData.boxes.get(focus),aspect=shape.w/shape.h;if(!box)return [0,0,shape.w,shape.h];
 let w=(box[2]-box[0])*1.25;const h=(box[3]-box[1])*1.25;if(w/h<aspect)w=h*aspect;w=Math.max(w,shape.w/8);const vh=w/aspect;
 return [(box[0]+box[2]-w)/2,(box[1]+box[3]-vh)/2,w,vh];
}
// 한눈에 보기의 작은 학교 지도: 시·군·구 경계(한 가지 회색)와 학교급 점만 그린다. 확대·이름표는 학교 지도 화면에 맡기고,
// 시·군·구를 누르면 그 지역으로 좁히고 점을 누르면 학교 정보를 연다. 점 크기는 기준 폭 miniPx에 맞춰 지도 단위로 바꾼다.
const miniPx=380,miniShift=16;
// 해안에 모인 점을 벌리다 중심이 바다로 넘어가면 원래 좌표 근처의 빈 육지를 먼저 찾는다.
function keepMiniDotsOnLand(dots,inside){
 school:for(const a of dots){
  if((a.x===a.ox&&a.y===a.oy)||inside(a.x,a.y)||!inside(a.ox,a.oy))continue;
  for(let dist=2;dist<=miniShift;dist+=2){
   for(let i=0;i<16;i++){
    const angle=i*Math.PI/8,x=a.ox+dist*Math.cos(angle),y=a.oy+dist*Math.sin(angle);
    if(dots.some(b=>b!==a&&(b.x-x)**2+(b.y-y)**2<(a.px+b.px+1)**2))continue;
    if(inside(x,y)){a.x=x;a.y=y;continue school;}
   }
  }
  // 좁은 섬처럼 빈자리가 없으면 점 아래에 원래 위치로 이어지는 선을 남긴다.
  a.link=Math.hypot(a.x-a.ox,a.y-a.oy)>a.px+1;
 }
}
function miniMapCard(items,span){
 if(state.demo||!items.length)return '';
 if(mapData?.office!==state.loadedOffice){loadMap();return chartCard({title:'학교 지도',body:chartEmpty(mapError||'지도를 준비하고 있습니다.','pin'),span});}
 const {shape}=mapData,focus=mapData.boxes.has(state.loadedDistrict)?state.loadedDistrict:'',[vx,vy,vw,vh]=mapFrame(focus),u=vw/miniPx,f=n=>+n.toFixed(2);
 const areas=shape.districts.map(d=>`<path class="map-area ${d.name===focus?'q-focus':'q-flat'}${focus&&d.name!==focus?' is-dim':''}" d="${displayPath(d)}" data-mini-district="${esc(d.name)}"><title>${esc(d.name)}</title></path>`).join('');
 const outline=focus?`<path class="map-focus" d="${displayPath(shape.districts.find(d=>d.name===focus))}"/>`:'';
 const insets=focus?'':(shape.boxes||[]).map(b=>`<g class="map-inset"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${f(4*u)}"/></g>`).join('');
 const maxS=Math.max(1,...items.map(s=>studentsOf(s)||0)),dots=[];let missing=0;
 for(const s of items){
  const p=mapPoint(s);
  if(!p){missing++;continue;}
  dots.push({s,x:(p[0]-vx)/u,y:(p[1]-vy)/u,px:dotPx(studentsOf(s),maxS)});
 }
 // 학교 수의 제곱근에 반비례해 반지름을 줄이면 점들이 차지하는 총면적을 제한할 수 있다.
 const k=Math.min(focus?.7:.55,Math.max(.2,4/Math.sqrt(dots.length||1)));
 for(const d of dots){d.px=Math.max(1,d.px*k);d.r=d.px+1.8*k;}
 dots.sort((a,b)=>b.px-a.px);
 spreadMapDots(dots,true);
 const land=focus&&shape.districts.find(d=>d.name===focus)?.land;
 if(land&&window.Path2D){
  const ctx=document.createElement('canvas').getContext('2d'),path=new Path2D(land);
  if(ctx)keepMiniDotsOnLand(dots,(x,y)=>ctx.isPointInPath(path,vx+x*u,vy+y*u,'evenodd'));
 }
 const links=dots.filter(d=>d.link).map(({x,y,ox,oy})=>`<path class="mini-link" d="M${f(vx+ox*u)},${f(vy+oy*u)}L${f(vx+x*u)},${f(vy+y*u)}"/>`).join('');
 const marks=links+dots.map(({s,x,y,px})=>`<circle class="map-dot ${color(s.SCHUL_KND_SC_NM)}${studentsOf(s)==null?' is-na':''}" cx="${f(vx+x*u)}" cy="${f(vy+y*u)}" r="${f(px*u)}" data-mini-school="${esc(s.SD_SCHUL_CODE)}"><title>${esc(s.SCHUL_NM)} · 학생 ${fmt(studentsOf(s))}명</title></circle>`).join('');
 const scope=focus||'전체 지역';
 const body=`<div class="map-wrap mini-map"><svg class="map-svg" viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}" role="img" aria-label="${esc(scope+' 학교 위치: '+fmt(dots.length)+'개교')}">${areas}${coastLayers(shape,'mini-coast',reliefMark())}${insets}${outline}${marks}</svg></div><div class="mini-foot">${kindLegendFor(dots.map(d=>color(d.s.SCHUL_KND_SC_NM)))}${reliefToggle()}</div>`;
 const note=`점 크기는 학생 수를 나타내며, 겹치는 점은 조금씩 벌려 표시합니다.${missing&&!alrimiAllBusy?` 위치 미확인 ${fmt(missing)}개교.`:''} 시·군·구를 누르면 그 지역${focus?'으로 옮기고':'으로 좁히고'}, 확대·학교 이름은 <button type="button" class="link-button" data-view="map">학교 지도</button>에서 봅니다.${coastCredit(shape)}`;
 return chartCard({title:'학교 지도',caption:`${scope} · ${fmt(dots.length)}개교`,body,note,span});
}
function mapRows(){const groups=new Map();for(const s of state.allSchools){const d=districtOf(s);if(!groups.has(d))groups.set(d,[]);groups.get(d).push(s);}return [...groups].map(([name,list])=>({name,list,a:agg(list,true)}));}
function schoolMap(){
 const empty=text=>`<div class="overview"><article class="chart-card span-12">${chartEmpty(text,'pin')}</article></div>`;
 if(state.demo)return empty('데모에서는 학교 지도를 제공하지 않습니다. NEIS 인증키를 연결하면 실제 학교 위치를 볼 수 있습니다.');
 if(!state.allSchools.length||mapData?.office!==state.loadedOffice)return empty(mapError||(state.loadingSchools||mapLoading?'지도를 준비하고 있습니다.':'교육청을 선택해 학교를 불러오세요.'));
 const {shape}=mapData,metric=mapMetrics[state.mapMetric]?state.mapMetric:'students',[mLabel,mVal,mNum,mUnit]=mapMetrics[metric],hidden=state.mapHide;
 const rows=mapRows(),byName=new Map(rows.map(r=>[r.name,r])),scale=mVal?mapScale(rows.filter(r=>mapData.boxes.has(r.name)),mVal):null;
 const focus=mapData.boxes.has(state.loadedDistrict)?state.loadedDistrict:'';
 let [vx,vy,vw,vh]=mapFrame(focus);
 // 지도 안 확대·이동(mapView)은 교육청·지역이 같으면 다시 그려도 유지한다. base는 처음 범위(되돌리기·이동 한계).
 const key=state.loadedOffice+'|'+focus;if(mapView?.key!==key)mapView={key,x:vx,y:vy,w:vw,h:vh,base:{x:vx,y:vy,w:vw,h:vh}};
 ({x:vx,y:vy,w:vw,h:vh}=mapView);
 // u: 화면 1px에 해당하는 지도 단위(그려진 폭 mapPx 기준). 점·글자는 data-px(화면 px)를 두고 applyMapView가 확대 배율에 맞춰 다시 잰다.
 const u=vw/mapPx,f=n=>+n.toFixed(2),dim=name=>focus&&name!==focus?' is-dim':'';
 // 지역을 고르면 시·군·구끼리 비교하는 색칠은 의미가 없으므로 빼고, 고른 지역은 흰 바탕, 이웃은 옅은 회색으로 둔다(학교 점이 주인공).
 const areas=shape.districts.map(d=>{const r=byName.get(d.name),step=scale&&r?scale.stepOf(mVal(r)):-1;return `<path class="map-area ${focus?(d.name===focus?'q-focus':'q-flat'):metric==='none'?'q-flat':step<0?'q-na':'q'+step}${dim(d.name)}" d="${displayPath(d)}" data-map-district="${esc(d.name)}"/>`;}).join('');
 // 맞닿은 선만 그리면 공동구역이나 자료 공백 옆에서 경계가 끊긴다. 구역별 닫힌 경로를 그대로 쓰고 군 경계는 맨 위에 덧그린다.
 const zoneData=focus&&state.mapZones&&!state.demo?zonesFor(state.loadedOffice):null,zones=zoneData?.zones?.[focus]||[],zoneShared=zones.filter(z=>z.g).length;
 const zoneMarks=zones.length?`<g class="map-zones">${zones.map((z,i)=>`<path class="map-zone${z.g?' is-shared':''}" d="${z.d}" fill-rule="evenodd" data-map-zone="${i}"/>`).join('')}</g>`:'';
 // 읍·면과 통학구역은 경계가 다르다. 통학구역을 표시할 때는 읍·면 이름만 남긴다.
 const towns=focus?townsFor(state.loadedOffice)?.towns?.[focus]||[]:[];
 const showTownLines=!state.mapZones||(zoneData&&!zones.length);
 const townMarks=towns.length&&showTownLines?`<g class="map-towns">${towns.map(t=>`<path class="map-town" d="${t.d}"/>`).join('')}</g>`:'';
 const outline=focus?`<path class="map-focus" d="${displayPath(shape.districts.find(d=>d.name===focus))}"/>`:'';
 const insets=(shape.boxes||[]).map(b=>`<g class="map-inset"><rect x="${b.x}" y="${b.y}" width="${b.w}" height="${b.h}" rx="${f(6*u)}"/><text x="${f(b.x+b.w/2)}" y="${f(b.y+b.h+12*u)}" font-size="${f(10.5*u)}">위치 옮김</text></g>`).join('');
 const maxS=Math.max(1,...state.allSchools.map(s=>studentsOf(s)||0));let missing=0;const dots=[];
 for(const s of state.allSchools){const p=mapPoint(s);if(!p){if(!focus||districtOf(s)===focus)missing++;continue;}if(!hidden.has(s.SCHUL_KND_SC_NM))dots.push({s,p,px:dotPx(studentsOf(s),maxS)});}
 dots.sort((a,b)=>b.px-a.px);// 큰 점을 먼저 그려 작은 학교가 가려지지 않게 한다.
 const dotMarks=dots.map(({s,p,px})=>`<circle class="map-dot ${color(s.SCHUL_KND_SC_NM)}${studentsOf(s)==null?' is-na':''}${dim(districtOf(s))}" cx="${f(p[0])}" cy="${f(p[1])}" r="${f(px*u)}" data-px="${f(px)}" data-map-school="${esc(s.SD_SCHUL_CODE)}"/>`).join('');
 // 지역·학교 이름은 지도 위 덧층(.map-overlay)에 화면 px로 그린다. 크게 확대하면 지도 단위로 아주 작은 글자를 키워 그리게 되어 글자가 깨지기 때문이다.
 // 다른 지역 학교는 위치만 남겨 이름표가 그 점을 가리지 않게 한다. 학생 수가 많은 학교부터 배치한다.
 mapLabels={districts:shape.districts.filter(d=>d.name!==focus).map(d=>({name:d.name,x:d.lx,y:d.ly,dim:!!dim(d.name)})),schools:dots.map(({s,p,px})=>({name:!focus||districtOf(s)===focus?shortSchool(s.SCHUL_NM):'',x:f(p[0]),y:f(p[1]),px:f(px)})),towns:towns.filter(t=>t.name!=='동 지역').map(t=>({name:t.name,x:t.lx,y:t.ly}))};
 const scopeName=focus||sidoNameOf(state.loadedOffice);
 const svg=`<div class="map-wrap"><svg class="map-svg"${focus?' data-focus="1"':''} viewBox="${f(vx)} ${f(vy)} ${f(vw)} ${f(vh)}" role="img" aria-label="${esc(scopeName+' 학교 지도: '+fmt(dots.length)+'개교'+(scale&&!focus?', 시·군·구 색은 '+mLabel:''))}">${areas}${coastLayers(shape,'map-coast',reliefMark()+townMarks+zoneMarks)}${outline}${insets}${dotMarks}</svg><svg class="map-overlay" aria-hidden="true"></svg><div class="map-tip" hidden></div><div class="map-zoom" role="group" aria-label="지도 확대"><button type="button" class="icon-button" data-map-zoom="in" aria-label="확대">${icon('plus')}</button><button type="button" class="icon-button" data-map-zoom="out" aria-label="축소">${icon('minus')}</button><button type="button" class="icon-button" data-map-zoom="reset" aria-label="처음 범위로">${icon('reset')}</button></div></div>`;
 // 학교급 칩의 개수는 지금 보는 범위(지역을 고르면 그 지역)의 학교 수. 칩 종류는 교육청 기준으로 두어 지역을 바꿔도 칩 자리가 그대로다.
 const kinds=types.slice(1).filter(t=>state.allSchools.some(s=>s.SCHUL_KND_SC_NM===t)),scoped=focus?state.allSchools.filter(s=>districtOf(s)===focus):state.allSchools;
 const toolbar=`<div class="map-toolbar">${focus?'':`<div class="segmented" role="group" aria-label="시·군·구 색칠 기준">${Object.entries(mapMetrics).map(([k,[label]])=>`<button type="button" data-map-metric="${k}" class="${k===metric?'selected':''}" aria-pressed="${k===metric}">${label}</button>`).join('')}</div>`}<div class="chips" role="group" aria-label="지도에 표시할 학교급">${kinds.map(t=>`<button type="button" class="chip${hidden.has(t)?'':' active'}" data-map-kind="${t}" aria-pressed="${!hidden.has(t)}"><span class="swatch ${color(t)}"></span>${t==='특수학교'?'특수':t.replace('학교','')}<span class="chip-count">${fmt(scoped.filter(s=>s.SCHUL_KND_SC_NM===t).length)}</span></button>`).join('')}</div><div class="map-actions">${focus&&!state.demo?zoneToggle():''}${reliefToggle()}<div class="map-export" role="group" aria-label="지도 내보내기"><button type="button" class="button compact" data-map-export="png" title="보이는 범위를 PNG 이미지로 저장">${icon('download')}PNG</button><button type="button" class="button compact" data-map-export="svg" title="보이는 범위를 SVG(벡터)로 저장">${icon('download')}SVG</button></div></div></div>`;
 const range=g=>g.lo===g.hi?mNum(g.lo):mNum(g.lo)+' ~ '+mNum(g.hi);
 const ramp=scale&&!focus?`<div class="map-legend-block"><p class="sub-head">${mLabel}<small>${mUnit} · 시·군·구</small></p><ul class="map-ramp">${scale.groups.map(g=>`<li><span class="map-swatch q${g.step}"></span>${range(g)}</li>`).join('')}</ul></div>`:'';
 const refs=[30,100,300,1000,2000].filter(n=>n<=maxS).slice(-3),sizes=`<div class="map-legend-block"><p class="sub-head">점 크기<small>학생 수</small></p><ul class="map-sizes">${refs.map(n=>{const r=dotPx(n,maxS);return `<li><svg width="${Math.ceil(r*2+2)}" height="${Math.ceil(r*2+2)}" aria-hidden="true"><circle cx="${f(r+1)}" cy="${f(r+1)}" r="${f(r)}"/></svg>${fmt(n)}명</li>`;}).join('')}</ul></div>`;
 const zoneLegend=zones.length?`<div class="map-legend-block zone-legend">
  <p class="sub-head">초등학교 통학구역<small>${esc(zoneBase(zoneData.base))} 기준</small></p>
  <ul class="map-ramp">
   <li><span class="map-swatch zone"></span>일반 ${fmt(zones.length-zoneShared)}곳</li>
   ${zoneShared?`<li><span class="map-swatch zone-shared"></span>공동통학구역 ${fmt(zoneShared)}곳</li>`:''}
   <li><span class="map-swatch zone-empty"></span>자료에 구역 표시 없음</li>
  </ul>
 </div>`:'';
 const zoneNote=!zoneData?'':zones.length?` 초록색 실선은 일반 통학구역${zoneShared?', 주황색 점선은 공동통학구역':''}입니다.${towns.length?' 통학구역을 끄면 읍·면 경계가 보입니다.':''} 구역에 마우스를 올리면 이름이 보입니다. 흰색 부분은 자료에 구역이 표시되지 않은 곳입니다(${esc(zoneSource(zoneData))}).`:zoneData.failed?' 통학구역 자료를 불러오지 못했습니다.':' 이 지역의 통학구역 자료가 없습니다.';
 const ver=/^\d{8}$/.test(shape.version||'')?`${shape.version.slice(0,4)}.${+shape.version.slice(4,6)}.${+shape.version.slice(6,8)}`:'';
 const pending=alrimiAllBusy?'학교알리미 공시를 맞추는 중이라 일부 학교가 아직 보이지 않습니다. · ':'';
 const shownN=focus?dots.filter(d=>districtOf(d.s)===focus).length:dots.length;
 const note=`${pending}<b>${fmt(shownN)}</b>개교 표시${missing&&!alrimiAllBusy?` · 위치 미확인 ${fmt(missing)}개교(공시 자료와 이어지지 않았거나 좌표 없음)`:''}. 점을 누르면 학교 정보, 시·군·구를 누르면 그 지역으로 확대합니다. 이름이 보이는 지도에서는 겹친 점을 조금씩 벌려 표시합니다. 확대하면 더 많은 학교 이름이 보입니다. 지도 안에서는 +/− 버튼이나 ⌘(Ctrl)+스크롤·핀치로 확대하고 끌어서 옮깁니다. 경계는 통계청 행정동 경계${ver?`(${ver} 기준)`:''}를 시·군·구로 합쳤고, 위치는 학교알리미 학교기본정보 좌표입니다.${state.mapRelief?' '+reliefSource+'.':''}${zoneNote}${coastCredit(shape)}`;
 mapExportInfo={title:(focus?sidoNameOf(state.loadedOffice)+' '+focus:sidoNameOf(state.loadedOffice))+' 학교 지도',sub:`${fmt(shownN)}개교${scale&&!focus?' · 시·군·구 색: '+mLabel:''} · 점 크기: 학생 수`,source:`위치: 학교알리미 학교기본정보 좌표 · 학생 수: 학교알리미 공시 · 경계: 통계청 행정동 경계${ver?`(${ver} 기준)`:''}를 시·군·구로 합침${state.mapRelief?' · '+reliefSource:''}${zones.length?' · '+zoneSource(zoneData):''}${shape.districts.some(d=>d.land)?' · 해안선: OpenFreeMap © OpenMapTiles · © OpenStreetMap contributors (openstreetmap.org/copyright)':''} · 학교지표 ${ymd(now).replace(/^(\d{4})(\d\d)(\d\d)$/,(m,y,mo,d)=>`${y}.${+mo}.${+d}`)} 저장`,file:`${state.demo?'데모_':''}${sidoNameOf(state.loadedOffice)}${focus?'_'+focus:''}_학교지도_${ymd(now)}`};
 const mapCard=chartCard({title:(focus||'전체 지역')+' 지도',caption:`${fmt(shownN)}개교 · 학교알리미 공시`,body:toolbar+zoneLegend+svg+`<div class="map-legend">${ramp}${sizes}</div>`,note,span:12});
 return `<div class="overview">${mapCard}${focus?mapFocusCard(byName.get(focus)):mapRankCard(rows,metric,scale)}</div>`;
}
// 지도 아래 카드(전체 지역): 고른 지표 순서의 시·군·구 목록. 지도에 칠한 단계 색을 같이 보여 지도와 목록을 잇는다.
function mapRankCard(rows,metric,scale){
 const key=metric==='none'?'students':metric,[label,val,num,unit]=mapMetrics[key],ranked=rows.filter(r=>mapData.boxes.has(r.name)&&val(r)!=null).sort((a,b)=>val(b)-val(a)||a.name.localeCompare(b.name,'ko'));
 if(!ranked.length)return chartCard({title:'지역 순위',body:chartEmpty(alrimiAllBusy?'학교알리미 공시를 맞추고 있습니다.':'공시 자료가 없습니다.','layers'),span:12});
 const body=`<ol class="rank-list map-rank map-list">${ranked.map(r=>`<li><button type="button" class="text-button" data-district="${esc(r.name)}" title="${esc(r.name)} 지도로 확대"><span class="map-swatch q${metric==='none'?'-flat':scale?.stepOf(val(r))??'-na'}"></span><span>${esc(r.name)}</span></button><span class="rank-meta">${fmt(r.list.length)}개교</span><b>${num(val(r))}<small>${unit}</small></b></li>`).join('')}</ol>`;
 return chartCard({title:'지역 순위',caption:label+' 높은 순',body,note:'지역 이름을 누르면 지도를 그 지역으로 확대하고, 학사일정과 학급 편성도 불러옵니다.',span:12});
}
// 지도 아래 카드(지역 선택): 그 지역의 요약 숫자와 학생 수 순 학교 목록.
function mapFocusCard(r){
 const a=r.a,ranked=[...r.list].sort((x,y)=>(studentsOf(y)??-1)-(studentsOf(x)??-1)||x.SCHUL_NM.localeCompare(y.SCHUL_NM,'ko')),shown=ranked.slice(0,24);
 const facts=`<p class="facts"><span>학교 <b>${fmt(r.list.length)}</b>개교</span><span>학생 <b>${a.nS?fmt(a.students):'—'}</b>명</span><span>학급당 <b>${dec(a.perClass)}</b>명</span><span>소규모 학교 <b>${a.regular?fmt(a.small):'—'}</b>${a.regular?`<small>/${fmt(a.regular)}개교</small>`:''}</span></p>`;
 const list=`<ul class="rank-list map-list">${shown.map(s=>`<li><button type="button" class="text-button" data-school="${esc(s.SD_SCHUL_CODE)}"><span class="swatch ${color(s.SCHUL_KND_SC_NM)}"></span><span>${esc(s.SCHUL_NM)}</span></button><span class="rank-meta">${esc(townOf(s).replace(r.name,'').trim())}</span><b>${fmt(studentsOf(s))}<small>명</small></b></li>`).join('')}</ul>`;
 const more=ranked.length>shown.length?`학생이 많은 ${shown.length}개교입니다. 나머지 ${fmt(ranked.length-shown.length)}개교는 <button type="button" class="link-button" data-view="schools">학교별 현황</button>에서 확인하세요.`:'';
 return chartCard({title:r.name,caption:'학교알리미 공시',body:facts+list+`<div><button type="button" class="button compact" data-district="">${icon('prev')}전체 지역 지도</button></div>`,note:more,span:12});
}
// 그린 뒤 실제 폭(mapPx)을 재서 점·글자 크기를 화면 px에 맞춘다(휴대폰에서 글자·점이 너무 작아지지 않게).
// 높이 제한(max-height)에 걸리면 실제 그림 폭은 상자 폭보다 좁으므로 높이×비율과 비교한다.
function renderMap(){const view=$('#map-view');view.innerHTML=schoolMap();const svg=view.querySelector('.map-svg');if(!svg)return;const r=svg.getBoundingClientRect(),w=Math.min(r.width,r.height*mapView.w/mapView.h);if(w)mapPx=w;applyMapView(svg);}
// 지도 안 확대·이동: viewBox만 바꾸고, 점 반지름·글자 크기는 화면 px(data-px)를 유지하도록 다시 맞춘다(확대할수록 겹친 점이 벌어진다).
function applyMapView(svg){
 const v=mapView,u=v.w/mapPx,n=x=>x.toFixed(2);svg.setAttribute('viewBox',`${n(v.x)} ${n(v.y)} ${n(v.w)} ${n(v.h)}`);
 const dots=svg.querySelectorAll('.map-dot');
 for(const c of dots){
  c.setAttribute('r',n(c.dataset.px*u));
  // 확대·이동할 때마다 원래 좌표에서 다시 시작한다.
  c.removeAttribute('transform');
 }
 for(const t of svg.querySelectorAll('.map-inset text'))t.setAttribute('font-size',n(10.5*u));
 const zoomed=v.w<v.base.w*.98,wrap=svg.closest('.map-wrap'),btn=k=>wrap.querySelector(`[data-map-zoom="${k}"]`);
 wrap.classList.toggle('is-zoomed',zoomed);btn('in').disabled=v.w<=mapMinW()*1.01;btn('out').disabled=!zoomed;btn('reset').disabled=!zoomed;
 drawMapLabels(svg,wrap.querySelector('.map-overlay'),v.w<=v.base.w/3,dots);
}
// 학교 지도와 한눈에 보기의 작은 지도에서 겹친 점을 벌린다. r은 점 반지름과 여백의 합이다.
function spreadMapDots(dots,mini=false){
 const sorted=[...dots].sort((a,b)=>a.x-b.x||a.y-b.y);
 const maxR=Math.max(0,...dots.map(d=>d.r));
 for(const d of dots){d.ox=d.x;d.oy=d.y;}
 // 좌표가 완전히 같은 학교들은 서로 다른 방향에서 시작해야 세 곳 이상도 분리된다.
 for(let i=0;i<sorted.length;){
  let j=i+1;
  while(j<sorted.length&&sorted[i].x===sorted[j].x&&sorted[i].y===sorted[j].y)j++;
  if(j>i+1)for(let k=i;k<j;k++){
   const d=sorted[k],angle=2*Math.PI*(k-i)/(j-i);
   d.x+=Math.sin(angle)*d.r;d.y-=Math.cos(angle)*d.r;
  }
  i=j;
 }
 function move(d,dx,dy){
  const x=d.x+dx-d.ox,y=d.y+dy-d.oy,k=Math.min(1,(mini?miniShift:d.r+2)/Math.hypot(x,y));
  d.x=d.ox+x*k;d.y=d.oy+y*k;
 }
 // 작은 지도는 수천 개 점이 한꺼번에 모일 수 있어 매번 현재 위치에서 가까운 점만 비교한다.
 for(let pass=0;pass<(mini?40:10);pass++){
  let moved=false,overlap=false;
  if(mini)sorted.sort((a,b)=>a.x-b.x);
  for(let i=0;i<sorted.length;i++){
   const a=sorted[i];
   for(let j=i+1;j<sorted.length;j++){
    const b=sorted[j],dx=b.x-a.x,dy=b.y-a.y,sum=a.r+b.r;
    if(mini?dx>a.r+maxR:b.ox-a.ox>2*(a.r+maxR)+4)break;
    const d2=dx*dx+dy*dy;
    if(d2>=(sum-.05)**2)continue;
    const dist=Math.sqrt(d2),gap=1-dist/sum,x=dist?gap*dx/dist:0,y=dist?gap*dy/dist:1;
    if(mini&&dist<a.px+b.px)overlap=true;
    move(a,-x*a.r,-y*a.r);move(b,x*b.r,y*b.r);
    moved=true;
   }
  }
  if(!moved)break;
  // 작은 지도에서 10회 조정 후에도 점 자체가 겹치면 더 멀리 옮기는 대신 같은 비율로 줄인다.
  if(overlap&&pass%10===9){
   for(const d of dots){d.px=Math.max(.85,d.px*.85);d.r=Math.max(d.px+.25,d.r*.85);}
  }
 }
}
// 글꼴과 자간이 반영된 SVG 경계를 한꺼번에 재고, 확대·이동 중에는 같은 측정값을 다시 쓴다.
const labelSizes=new Map();
const labelText=(a,x,y)=>`<text class="${a.cls}" x="${x.toFixed(1)}" y="${y.toFixed(1)}" text-anchor="middle" font-size="${a.size}" stroke-width="${a.stroke}">${esc(a.name)}</text>`;
function measureMapLabels(overlay,items){
 const missing=new Map();
 for(const a of items){
  a.key=a.cls+'|'+a.size+'|'+a.name;
  if(!labelSizes.has(a.key))missing.set(a.key,a);
 }
 if(missing.size){
  overlay.innerHTML=Array.from(missing.values(),a=>labelText(a,0,0)).join('');
  const texts=overlay.querySelectorAll('text');
  let i=0;
  for(const key of missing.keys()){
   const {x,y,width,height}=texts[i++].getBBox();
   labelSizes.set(key,{w:width/2+4,h:height/2+3,dx:x+width/2,dy:y+height/2});
  }
 }
 for(const a of items)Object.assign(a,labelSizes.get(a.key));
}
document.fonts?.addEventListener('loadingdone',()=>{
 labelSizes.clear();
 const svg=$('#map-view .map-svg');
 if(state.view==='map'&&mapView&&svg)applyMapView(svg);
});

// 학교가 밀집한 곳에서도 가까운 점과 이름표만 검사하도록 화면을 가로 띠로 나눈다.
// 예약한 상자마다 주인을 함께 적는다. add는 점·조작 버튼처럼 옮길 수 없는 상자(주인 없음)를,
// hold는 자리를 옮길 수 있는 학교 이름표와 지시선(주인은 그 학교)을 예약한다.
function labelSpace(width,height){
 const rows=new Map(),row=y=>Math.floor(y/24),none=[];
 function hold(box,owner){
  for(let i=row(box[1]);i<=row(box[3]);i++){
   if(!rows.has(i))rows.set(i,{boxes:[],owners:[]});
   const band=rows.get(i);
   band.boxes.push(box);
   band.owners.push(owner);
  }
 }
 const add=box=>hold(box,null);
 function remove(box){
  for(let i=row(box[1]);i<=row(box[3]);i++){
   const band=rows.get(i),at=band?band.boxes.lastIndexOf(box):-1;
   if(at<0)continue;
   band.boxes.splice(at,1);
   band.owners.splice(at,1);
  }
 }
 function free([l,t,r,b],ignore){
  if(l<2||r>width-2||t<2||b>height-2)return false;
  for(let i=row(t);i<=row(b);i++){
   for(const p of rows.get(i)?.boxes||none)if(p!==ignore&&l<p[2]&&r>p[0]&&t<p[3]&&b>p[1])return false;
  }
  return true;
 }
 // 상자를 막고 있는 주인들을 found에 더한다. 화면 밖이거나 주인 없는 상자와 겹쳐서 비울 수 없으면 false다.
 function owners([l,t,r,b],ignore,found){
  if(l<2||r>width-2||t<2||b>height-2)return false;
  for(let i=row(t);i<=row(b);i++){
   const band=rows.get(i);
   if(!band)continue;
   for(let k=0;k<band.boxes.length;k++){
    const p=band.boxes[k];
    if(p===ignore||!(l<p[2]&&r>p[0]&&t<p[3]&&b>p[1]))continue;
    if(!band.owners[k])return false;
    if(!found.includes(band.owners[k]))found.push(band.owners[k]);
   }
  }
  return true;
 }
 return {add,hold,remove,free,owners};
}

const leaderAngles=[-90,90,0,180,-35,35,-145,145,-65,65,-115,115,-18,18,-162,162].map(d=>[Math.cos(d*Math.PI/180),Math.sin(d*Math.PI/180)]);
// 이름이 빠진 학교에 자리를 만들어 주는 일은 화면을 한 번 그릴 때 이름표를 치워 보는 횟수와 살펴보는 학교 수를 이만큼으로 제한한다.
// 지도를 끌거나 확대할 때마다 다시 배치하므로 한도가 없으면 학교가 많은 지역에서 움직임이 끊긴다.
// 화면에 보이는 학교가 labelRoomSchools곳보다 많으면 그 비율만큼 횟수를 더 줄인다(학교가 많을수록 그리는 시간도 길어서).
const labelRoomTries=100,labelRoomSchools=24;
function placeMapLabels(space,schools,places){
 const box=(a,x,y)=>[x-a.w,y-a.h,x+a.w,y+a.h],reach=[12,24,40,60];
 // 학교마다 놓인 자리. 자리를 바꿀 때마다 이전 자리를 trail에 남겨 되돌릴 수 있게 한다.
 const spots=new Map(),trail=[];
 function assign(a,spot,keep=true){
  const old=spots.get(a)||null;
  if(old)for(const b of old.boxes)space.remove(b);
  if(spot)for(const b of spot.boxes)space.hold(b,a);
  if(spot)spots.set(a,spot);else spots.delete(a);
  if(keep)trail.push([a,old]);
 }
 function rewind(mark){
  while(trail.length>mark){
   const [a,old]=trail.pop();
   assign(a,old,false);
  }
 }
 // 후보 자리를 가까운 것부터 fn에 넘기고 fn이 받아들이면(true) 멈춘다: 점 바로 오른쪽·왼쪽, 그다음 지시선 끝(짧은 선부터 16방향).
 function eachSpot(a,distances,fn){
  const gap=a.r+3+a.w;
  if(fn({x:a.x+gap,y:a.y})||fn({x:a.x-gap,y:a.y}))return true;
  if(!distances.length)return false;
  // 같은 부지에 있는 학교는 겹쳐 보이는 점의 바깥에서 지시선을 시작한다.
  let radius=a.r;
  for(const b of schools){
   if(Math.abs(a.x-b.x)>3||Math.abs(a.y-b.y)>3)continue;
   const delta=Math.hypot(a.x-b.x,a.y-b.y);
   if(delta<=3)radius=Math.max(radius,delta+b.r);
  }
  for(const dist of distances){
   for(const [u,v] of leaderAngles){
    const sx=a.x+u*(radius+2),sy=a.y+v*(radius+2),ex=sx+u*dist,ey=sy+v*dist,vertical=Math.abs(u)<.1;
    if(fn({x:vertical?ex:ex+Math.sign(u)*a.w,y:vertical?ey+Math.sign(v)*a.h:ey,sx,sy,ex,ey,u,v,dist}))return true;
   }
  }
  return false;
 }
 // 자리가 차지할 상자(이름표와 지시선)를 test로 하나씩 확인하고, 모두 통과하면 그 상자들을 돌려준다.
 // 지시선은 흰 테두리까지 예약해 다음 글자나 다른 지시선이 가로지르지 않게 한다. 자기 점에서 시작하므로 자기 점과는 겹쳐도 된다.
 function claim(a,spot,test){
  const boxes=[box(a,spot.x,spot.y)];
  if(!test(boxes[0]))return null;
  for(let i=0;i<=spot.dist;i+=2){
   const px=spot.sx+spot.u*i,py=spot.sy+spot.v*i,b=[px-1.6,py-1.6,px+1.6,py+1.6];
   if(!test(b,a.dot))return null;
   boxes.push(b);
  }
  return boxes;
 }
 // 비어 있는 첫 후보 자리에 놓는다.
 function seat(a,distances){
  return eachSpot(a,distances,spot=>{
   const boxes=claim(a,spot,space.free);
   if(boxes)assign(a,{...spot,boxes});
   return !!boxes;
  });
 }
 // 빈자리가 없는 학교는 후보 자리를 막고 있는 이름표(두 곳까지)를 치우고 그 자리에 놓은 뒤, 치운 학교를 다른 빈자리로 옮긴다.
 // 옮길 빈자리가 없으면 그 학교에도 같은 방법으로 자리를 만들어 준다(depth 단계까지). 이번에 자리를 정한 학교(fixed)는 다시 치우지 않는다.
 // 치운 학교 가운데 하나라도 다시 놓지 못하면 모두 되돌리므로 이미 붙은 이름은 사라지지 않는다.
 const limit=Math.round(labelRoomTries*Math.min(1,labelRoomSchools/schools.length));
 let tries=0;
 function makeRoom(a,depth,fixed){
  return eachSpot(a,reach,spot=>{
   if(tries>=limit)return false;
   const found=[];
   const boxes=claim(a,spot,(b,ignore)=>space.owners(b,ignore,found)&&found.length<3&&!found.some(s=>fixed.has(s)));
   if(!boxes)return false;
   if(found.length)tries++;
   const mark=trail.length,held=new Set(fixed).add(a);
   for(const b of found)assign(b,null);
   assign(a,{...spot,boxes});
   if(found.every(b=>(seat(b,reach)||depth>1&&makeRoom(b,depth-1,held))&&held.add(b)))return true;
   rewind(mark);
   return false;
  });
 }
 // 학생 수가 많은 학교부터 놓는다. 겹쳐서 벌린 학교가 옆자리를 못 쓰면 가까운 빈 곳에 먼저 연결한다.
 const pending=[],missed=[];
 for(const a of schools)if(!seat(a,a.shifted?[12]:[]))pending.push(a);
 for(const a of pending)if(!seat(a,reach))missed.push(a);
 // 그래도 이름이 빠진 학교는 큰 학교부터 자리를 만들어 본다. 먼저 치운 이름표를 빈자리로만 옮겨 보고(1단계),
 // 그래도 남은 학교는 치운 이름표에도 자리를 만들어 주며 다시 해 본다(2단계).
 for(const depth of [1,2]){
  for(const a of missed.slice(0,labelRoomSchools)){
   if(tries>=limit)break;
   if(!spots.has(a))makeRoom(a,depth,new Set());
  }
 }
 const leaders=[],names=[];
 for(const a of schools){
  const spot=spots.get(a);
  if(!spot)continue;
  if(spot.dist){
   const coords=`x1="${spot.sx.toFixed(1)}" y1="${spot.sy.toFixed(1)}" x2="${spot.ex.toFixed(1)}" y2="${spot.ey.toFixed(1)}"`;
   leaders.push(`<line class="map-leader-halo" ${coords}/><line class="map-leader" ${coords}/>`);
  }
  names.push(labelText(a,spot.x-a.dx,spot.y-a.dy));
 }
 // 학교 이름을 우선하고 읍면과 인접 지역 이름은 빈 곳에만 둔다.
 for(const a of places){
  for(const [dx,dy] of [[0,0],[0,-20],[0,20],[-32,0],[32,0],[0,-38],[0,38]]){
   const b=box(a,a.x+dx,a.y+dy);
   if(space.free(b)){
    space.add(b);
    names.push(labelText(a,a.x+dx-a.dx,a.y+dy-a.dy));
    break;
   }
  }
 }
 return leaders.join('')+names.join('');
}

function drawMapLabels(svg,overlay,deep,dots){
 const m=svg.getScreenCTM();if(!overlay||!m)return;
 const wr=overlay.getBoundingClientRect();if(!wr.width||!wr.height)return;
 const P=(x,y)=>[m.a*x+m.c*y+m.e-wr.left,m.b*x+m.d*y+m.f-wr.top];
 const small=mapPx<500,show=svg.dataset.focus||deep,schools=[],places=[],space=labelSpace(wr.width,wr.height);
 const control=svg.closest('.map-wrap').querySelector('.map-zoom').getBoundingClientRect();
 space.add([control.left-wr.left-4,control.top-wr.top-4,control.right-wr.left+4,control.bottom-wr.top+4]);
 const visible=(x,y,r=0)=>x>=-r&&x<=wr.width+r&&y>=-r&&y<=wr.height+r;
 if(show){
  for(const [i,s] of mapLabels.schools.entries()){
   const [x,y]=P(s.x,s.y),r=s.px+1.5;
   if(!visible(x,y,r))continue;
   if(s.name&&visible(x,y))schools.push({name:s.name,x,y,r,el:dots[i],cls:'map-school-label',size:small?12:13,stroke:3});
   else space.add([x-r,y-r,x+r,y+r]);
  }
  spreadMapDots(schools);
  for(const s of schools){
   const {x,y,ox,oy,r}=s;
   // 실제 원을 옮겨 클릭·툴팁·내보내기와 이름표가 같은 위치를 가리키게 한다.
   s.shifted=x!==ox||y!==oy;
   if(s.shifted)s.el.setAttribute('transform',`translate(${((x-ox)/m.a).toFixed(4)} ${((y-oy)/m.d).toFixed(4)})`);
   s.dot=[x-r,y-r,x+r,y+r];space.add(s.dot);
  }
  for(const t of mapLabels.towns){
   const [x,y]=P(t.x,t.y);
   if(visible(x,y))places.push({name:t.name,x,y,cls:'map-town-label',size:small?11:12,stroke:3});
  }
 }
 for(const d of mapLabels.districts){
  const [x,y]=P(d.x,d.y);
  if(visible(x,y))places.push({name:d.name,x,y,cls:'map-label'+(d.dim?' is-dim':''),size:small?12:13.5,stroke:3.5});
 }
 overlay.setAttribute('viewBox',`0 0 ${wr.width} ${wr.height}`);
 measureMapLabels(overlay,[...schools,...places]);
 overlay.innerHTML=placeMapLabels(space,schools,places);
}
// --- 지도 내보내기(PNG·SVG): 지금 보이는 범위(확대·이동 포함)의 지도와 덧층 이름표를 한 장으로 합치고 제목·범례·출처를 붙인다.
// 내려받은 파일에는 페이지 CSS가 없으므로 계산된 모양을 SVG 표현 속성(fill·stroke 등)으로 요소마다 옮겨 적는다(style 속성은 CSP에 걸린다).
const exportProps=['fill','fill-opacity','stroke','stroke-width','stroke-dasharray','stroke-linejoin','stroke-linecap','stroke-opacity','opacity','vector-effect'],exportTextProps=['paint-order','font-weight','letter-spacing','text-anchor','dominant-baseline'];
function inlineSvg(src){
 const dst=src.cloneNode(true),a=[src,...src.querySelectorAll('*')],b=[dst,...dst.querySelectorAll('*')];
 a.forEach((el,i)=>{const cs=getComputedStyle(el),o=b[i];for(const p of el.tagName==='text'?[...exportProps,...exportTextProps]:exportProps){const v=cs.getPropertyValue(p);if(v&&v!=='normal')o.setAttribute(p,v);}o.removeAttribute('class');for(const k of Object.keys(o.dataset))delete o.dataset[k];});
 for(const k of ['role','aria-label','aria-hidden'])dst.removeAttribute(k);
 return dst;
}
async function mapExportSvg(){
 const wrap=$('#map-view .map-wrap'),svg=wrap?.querySelector('.map-svg'),overlay=wrap?.querySelector('.map-overlay'),card=wrap?.closest('.chart-card');if(!svg||!overlay||!mapExportInfo)return null;
 const css=getComputedStyle(document.documentElement),tok=k=>css.getPropertyValue(k).trim(),font=getComputedStyle(document.body).fontFamily,ink=tok('--ink'),muted=tok('--muted'),n=x=>+x.toFixed(2);
 const r=wrap.getBoundingClientRect(),W=Math.round(r.width),H=Math.round(r.height),pad=28,top=pad+58,TW=W+pad*2;
 const ctx=document.createElement('canvas').getContext('2d'),tw=(t,size,weight=500)=>{ctx.font=`${weight} ${size}px ${font}`;return ctx.measureText(t).width;};
 const text=(x,y,t,size,fill,weight=500)=>`<text x="${n(x)}" y="${n(y)}" font-size="${size}" font-weight="${weight}" fill="${fill}" dominant-baseline="middle">${esc(t)}</text>`;
 const place=(el,src)=>{const b=src.getBoundingClientRect();el.setAttribute('x',n(pad+b.left-r.left));el.setAttribute('y',n(top+b.top-r.top));el.setAttribute('width',n(b.width));el.setAttribute('height',n(b.height));return new XMLSerializer().serializeToString(el);};
 // 범례: 화면 범례(학교급 칩·색칠 단계·점 크기)를 그대로 읽어 묶음마다 머리말+조각을 흘려 놓는다. 줄이 넘치면 다음 줄로.
 const blocks=[],headOf=el=>{const small=el.querySelector('small')?.textContent||'';return el.textContent.replace(small,'').trim()+(small?' ('+small+')':'');};
 blocks.push({head:'학교급',items:[...card.querySelectorAll('.map-toolbar .chips .chip.active')].map(c=>{const fill=getComputedStyle(c.querySelector('.swatch')).backgroundColor,count=c.querySelector('.chip-count')?.textContent||'',t=c.textContent.replace(count,'').trim()+' '+count;return {w:14+tw(t,13),h:20,draw:(x,y)=>`<circle cx="${n(x+5)}" cy="${n(y)}" r="5" fill="${fill}" stroke="#fff" stroke-width="1"/>`+text(x+14,y,t,13,muted)};})});
 for(const block of card.querySelectorAll('.map-legend-block')){
  const head=headOf(block.querySelector('.sub-head')),items=[];
  for(const li of block.querySelectorAll('.map-ramp li')){
   const cs=getComputedStyle(li.querySelector('.map-swatch')),t=li.textContent.trim();
   const stroke=cs.borderTopStyle==='none'?'rgba(9,30,66,.15)':cs.borderTopColor,dash=cs.borderTopStyle==='dashed'?' stroke-dasharray="3 2"':'';
   items.push({w:20+tw(t,13),h:20,draw:(x,y)=>`<rect x="${n(x)}" y="${n(y-5)}" width="14" height="10" rx="3" fill="${cs.backgroundColor}" stroke="${stroke}" stroke-width="1"${dash}/>`+text(x+20,y,t,13,muted)});
  }
  for(const li of block.querySelectorAll('.map-sizes li')){const c=li.querySelector('circle'),rr=+c.getAttribute('r'),cs=getComputedStyle(c),t=li.textContent.trim();items.push({w:rr*2+6+tw(t,13),h:Math.max(20,rr*2+4),draw:(x,y)=>`<circle cx="${n(x+rr)}" cy="${n(y)}" r="${rr}" fill="${cs.fill}" stroke="${cs.stroke}" stroke-width="1"/>`+text(x+rr*2+6,y,t,13,muted)});}
  if(items.length)blocks.push({head,items});
 }
 // 줄 나누기를 먼저 하고, 한 줄의 조각은 그 줄의 가운데 높이에 맞춰 그린다(점 크기 범례가 글자보다 높다).
 const rows=[[]];let x=0;
 const put=(w,h,draw,gap=0)=>{if(x&&x+gap+w>W){rows.push([]);x=0;gap=0;}rows[rows.length-1].push({x:x+gap,h,draw});x+=gap+w;};
 for(const b of blocks){put(tw(b.head,12.5,700)+10,20,(x0,y0)=>text(x0,y0,b.head,12.5,ink,700),x?28:0);for(const it of b.items)put(it.w+14,it.h,it.draw);}
 const out=[];let y=top+H+18;
 for(const row of rows){const h=Math.max(20,...row.map(i=>i.h));for(const i of row)out.push(i.draw(pad+i.x,y+h/2));y+=h+6;}
 // 출처: 폭에 맞춰 단어 단위로 줄바꿈.
 y+=12;const lines=[];let line='';for(const word of mapExportInfo.source.split(' ')){const t=line?line+' '+word:word;if(line&&tw(t,11.5)>W){lines.push(line);line=word;}else line=t;}if(line)lines.push(line);
 lines.forEach((t,i)=>out.push(text(pad,y+i*17,t,11.5,muted)));
 const TH=Math.ceil(y+(lines.length-1)*17+pad);
 const head=text(pad,pad+12,mapExportInfo.title,22,ink,800)+text(pad,pad+40,mapExportInfo.sub,13,muted);
 // 지형 음영 그림은 파일 안에 data: URL로 넣는다(내려받은 SVG와 PNG 변환용 이미지는 바깥 파일을 읽지 못한다).
 const mapClone=inlineSvg(svg);
 for(const im of mapClone.querySelectorAll('image')){const blob=await fetch(im.getAttribute('href')).then(r=>r.ok?r.blob():null).catch(()=>null);if(!blob){im.remove();continue;}im.setAttribute('href',await new Promise(ok=>{const fr=new FileReader();fr.onload=()=>ok(fr.result);fr.readAsDataURL(blob);}));}
 const body=`<rect width="${TW}" height="${TH}" fill="#fff"/>${head}<rect x="${pad}" y="${top}" width="${W}" height="${H}" rx="10" fill="${tok('--surface-2')||'#f4f6fa'}"/>${place(mapClone,svg)}${place(inlineSvg(overlay),overlay)}${out.join('')}`;
 return {text:`<svg xmlns="http://www.w3.org/2000/svg" width="${TW}" height="${TH}" viewBox="0 0 ${TW} ${TH}" font-family="${esc(font)}">${body}</svg>`,w:TW,h:TH};
}
async function exportMap(kind){
 const out=await mapExportSvg();if(!out){notice('내보낼 지도가 없습니다.');return;}
 const name=mapExportInfo.file;
 if(kind==='svg'){saveBlob(new Blob([out.text],{type:'image/svg+xml;charset=utf-8'}),name+'.svg');return;}
 // PNG: SVG를 이미지로 읽어 2배 해상도 캔버스에 그린다(CSP img-src가 data:를 허용). 글꼴은 시스템 글꼴로 바뀔 수 있다.
 const img=new Image(),k=2;
 img.onload=()=>{const c=document.createElement('canvas');c.width=out.w*k;c.height=out.h*k;const g=c.getContext('2d');g.scale(k,k);g.drawImage(img,0,0,out.w,out.h);c.toBlob(b=>b?saveBlob(b,name+'.png'):notice('PNG를 만들지 못했습니다. SVG로 저장해 보세요.'),'image/png');};
 img.onerror=()=>notice('PNG를 만들지 못했습니다. SVG로 저장해 보세요.');
 img.src='data:image/svg+xml;charset=utf-8,'+encodeURIComponent(out.text);
}
const mapMinW=()=>mapData.shape.w/25;// 가장 크게 확대했을 때 보이는 폭(교육청 지도 폭의 1/25, 강원이면 약 10km)
// cx·cy(지도 단위)를 중심으로 factor배 확대. 처음 범위보다 넓게 줄이지 않고, 보이는 범위가 처음 범위 밖으로 나가지 않게 한다.
function zoomMap(factor,cx,cy){const v=mapView,b=v.base,w=Math.min(b.w,Math.max(mapMinW(),v.w/factor)),k=w/v.w;cx??=v.x+v.w/2;cy??=v.y+v.h/2;v.x=cx-(cx-v.x)*k;v.y=cy-(cy-v.y)*k;v.w=w;v.h=w*b.h/b.w;clampMap();const svg=$('#map-view .map-svg');if(svg)applyMapView(svg);}
function clampMap(){const v=mapView,b=v.base;v.x=Math.min(Math.max(v.x,b.x),b.x+b.w-v.w);v.y=Math.min(Math.max(v.y,b.y),b.y+b.h-v.h);}
const toMap=(svg,x,y)=>{const p=new DOMPoint(x,y).matrixTransform(svg.getScreenCTM().inverse());return [p.x,p.y];};
{let timer=0;window.addEventListener('resize',()=>{clearTimeout(timer);timer=setTimeout(()=>{if(state.view==='map'&&!$('#map-view').hidden)renderMap();},200);});}
// 지도 툴팁: 점은 학교 규모, 시·군·구는 지역 요약. 위치는 CSSOM(style 속성 아님)으로 옮겨 CSP와 충돌하지 않는다.
function mapTip(el){
 // 통학구역: 이름과, 구역 이름이 그 지역 초등학교 이름과 맞으면 그 학교의 학생·학급 수(공동통학구역은 여러 학교라 이름만).
 if(el.dataset.mapZone!=null){const z=mapZoneFiles.get(state.loadedOffice)?.zones?.[state.loadedDistrict]?.[el.dataset.mapZone];if(!z)return '';const short=z.n.replace(/통학구역$/,''),s=z.g?null:state.allSchools.find(x=>x.SCHUL_KND_SC_NM==='초등학교'&&districtOf(x)===state.loadedDistrict&&shortSchool(x.SCHUL_NM)===short),st=s&&alrimiStats.get(s.SD_SCHUL_CODE);return `<strong>${esc(zoneLabel(z.n))}</strong><span class="map-tip-sub"><i class="swatch ${z.g?'zone-shared':color('초등학교')}"></i>${z.g?'초등학교 공동통학구역':'초등학교 통학구역'}</span>${st?`<span>${esc(s.SCHUL_NM)} 학생 <b>${fmt(st.students)}</b>명 · 학급 <b>${fmt(st.classes)}</b></span>`:''}`;}
 if(el.dataset.mapSchool){const s=state.allSchools.find(x=>x.SD_SCHUL_CODE===el.dataset.mapSchool);if(!s)return '';const st=alrimiStats.get(s.SD_SCHUL_CODE);return `<strong>${esc(s.SCHUL_NM)}</strong><span class="map-tip-sub"><i class="swatch ${color(s.SCHUL_KND_SC_NM)}"></i>${esc(s.SCHUL_KND_SC_NM)} · ${esc(townOf(s))}</span><span>학생 <b>${fmt(st?.students)}</b>명 · 학급 <b>${fmt(st?.classes)}</b> · 교사 <b>${fmt(st?.teachers)}</b>명</span>`;}
 // 구역 경로 대신 선택한 시·군·구 바탕이 잡히면 해당 위치에는 구역 자료가 없다.
 if(state.mapZones&&el.dataset.mapDistrict===state.loadedDistrict&&mapZoneFiles.get(state.loadedOffice)?.zones?.[state.loadedDistrict]?.length)
  return `<strong>${esc(state.loadedDistrict)}</strong><span>이 위치는 자료에 통학구역이 표시되지 않습니다.</span>`;
 const r=mapRows().find(x=>x.name===el.dataset.mapDistrict);if(!r)return `<strong>${esc(el.dataset.mapDistrict)}</strong><span>학교 자료 없음</span>`;
 return `<strong>${esc(r.name)}</strong><span>학교 <b>${fmt(r.list.length)}</b>개교 · 학생 <b>${r.a.nS?fmt(r.a.students):'—'}</b>명</span><span>학급당 <b>${dec(r.a.perClass)}</b>명 · 소규모 <b>${r.a.regular?ratio(r.a.small/r.a.regular):'—'}</b></span>`;
}
{const view=$('#map-view');let tipFor=null;
 view.addEventListener('pointermove',e=>{const tip=view.querySelector('.map-tip');if(!tip||dragged)return;const el=e.target.closest('[data-map-school],[data-map-zone],[data-map-district]');if(!el){tip.hidden=true;tipFor=null;return;}
  if(el!==tipFor){tipFor=el;tip.innerHTML=mapTip(el);}tip.hidden=false;
  const box=tip.parentElement.getBoundingClientRect(),x=e.clientX-box.left,y=e.clientY-box.top;
  tip.style.left=Math.max(4,Math.min(x+14,box.width-tip.offsetWidth-4))+'px';tip.style.top=(y+tip.offsetHeight+20>box.height?y-tip.offsetHeight-12:y+16)+'px';});
 view.addEventListener('pointerleave',()=>{const tip=view.querySelector('.map-tip');if(tip)tip.hidden=true;tipFor=null;});
 // 다른 지역 학교의 점을 누르면 그 지역으로 좁힌 뒤(학교 상세는 선택 지역의 학교에서 찾는다) 상세창을 연다.
 // ⌘/Ctrl+스크롤과 트랙패드 핀치(브라우저가 ctrlKey 휠로 보냄)로 확대·축소한다. 그냥 스크롤은 페이지를 내린다.
 view.addEventListener('wheel',e=>{const svg=e.target.closest('.map-svg');if(!svg||!mapView||!(e.ctrlKey||e.metaKey))return;e.preventDefault();const [x,y]=toMap(svg,e.clientX,e.clientY);zoomMap(Math.exp(-Math.max(-60,Math.min(60,e.deltaY))*.01),x,y);},{passive:false});
 // 끌어서 이동(확대했을 때만)과 두 손가락 핀치. 끈 뒤의 click은 학교·지역 선택으로 치지 않는다.
 const pointers=new Map();let drag=null,dragged=false;
 const anchor=()=>{const [p]=[...pointers.values()];Object.assign(drag,{x:p[0],y:p[1],vx:mapView.x,vy:mapView.y,dist:0});};
 view.addEventListener('pointerdown',e=>{const svg=e.target.closest('.map-svg');if(!svg||!mapView||e.button!==0)return;pointers.set(e.pointerId,[e.clientX,e.clientY]);if(pointers.size===1){dragged=false;drag={svg};anchor();}else if(pointers.size===2&&drag){const [p,q]=[...pointers.values()];drag.dist=Math.hypot(p[0]-q[0],p[1]-q[1]);drag.w=mapView.w;}});
 view.addEventListener('pointermove',e=>{
  if(!drag||!pointers.has(e.pointerId))return;pointers.set(e.pointerId,[e.clientX,e.clientY]);
  if(pointers.size===2&&drag.dist){const [p,q]=[...pointers.values()],[mx,my]=toMap(drag.svg,(p[0]+q[0])/2,(p[1]+q[1])/2);zoomMap(mapView.w/(drag.w*drag.dist/Math.hypot(p[0]-q[0],p[1]-q[1])),mx,my);dragged=true;return;}
  const dx=e.clientX-drag.x,dy=e.clientY-drag.y;if(!drag.svg.closest('.map-wrap').classList.contains('is-zoomed')||(!dragged&&Math.hypot(dx,dy)<5))return;
  if(!dragged){dragged=true;drag.svg.setPointerCapture(e.pointerId);drag.svg.classList.add('is-dragging');const tip=view.querySelector('.map-tip');if(tip)tip.hidden=true;}
  const s=mapView.w/drag.svg.getBoundingClientRect().width;mapView.x=drag.vx-dx*s;mapView.y=drag.vy-dy*s;clampMap();applyMapView(drag.svg);
 });
 const release=e=>{pointers.delete(e.pointerId);if(!drag)return;if(pointers.size===1)anchor();else if(!pointers.size){drag.svg.classList.remove('is-dragging');drag=null;}};
 view.addEventListener('pointerup',release);view.addEventListener('pointercancel',release);
 view.addEventListener('click',e=>{
  if(dragged){dragged=false;return;}
  const dot=e.target.closest('[data-map-school]');
  if(dot){const s=state.allSchools.find(x=>x.SD_SCHUL_CODE===dot.dataset.mapSchool);if(!s)return;if(!state.schools.includes(s))selectDistrict(districtOf(s));schoolDetail(s.SD_SCHUL_CODE);return;}
  // 고른 지역을 다시 눌러도 전체로 돌아가지 않는다(끌어서 옮기다 누르는 일이 잦다). 전체로는 지도 아래 카드의 '전체 지역 지도' 버튼으로.
  const area=e.target.closest('[data-map-district]');if(area&&area.dataset.mapDistrict!==state.loadedDistrict)selectDistrict(area.dataset.mapDistrict);
 });}
// 한눈에 보기의 작은 지도: 점은 학교 정보, 시·군·구는 그 지역으로 좁힌다(이미 고른 지역은 그대로).
$('#overview').addEventListener('click',e=>{const dot=e.target.closest('[data-mini-school]');if(dot){schoolDetail(dot.dataset.miniSchool);return;}const area=e.target.closest('[data-mini-district]');if(area&&area.dataset.miniDistrict!==state.loadedDistrict)selectDistrict(area.dataset.miniDistrict);});
// 화면 이름과 부제. 키 순서는 왼쪽 메뉴 순서와 같다: 관내 학교(고른 지역을 따르는 네 화면) → 지역·시도 비교(관할 지역을 고르지 않고 모든 시·군·구나 시도를 나란히 놓는 두 화면).
const viewText={overview:['한눈에 보기','관내 학교의 규모와 구성, 학교 일정, 초등 입학 예정을 한 화면에서 확인하세요.'],map:['학교 지도','관내 학교의 위치와 규모를 시·군·구 지도 위에서 확인하세요. 시·군·구를 누르면 그 지역으로 확대합니다.'],schools:['학교별 현황','학교마다 학급·학생·교사 수와 학교 일정을 카드나 표로 확인하세요.'],calendar:['학사일정','관내 학교의 학사일정을 달력과 목록으로 확인하세요.'],districts:['지역 비교','교육청 안의 시·군·구를 학생 규모, 소규모 학교 비율, 입학 예정, 학생 증감, 비교과 교사 배치로 나란히 비교하세요.'],offices:['시도 비교','전국 시도교육청을 학생 규모, 소규모 학교 비율, 입학 예정, 학생 증감, 비교과 교사 배치로 나란히 비교하세요.']};
function setHeading(){
 const [title,subtitle]=viewText[state.view];$('#heading').textContent=title;$('#subtitle').textContent=subtitle;document.title=title+' · 학교지표';
 document.querySelectorAll('.nav[data-view]').forEach(b=>{const on=b.dataset.view===state.view;b.classList.toggle('active',on);if(on)b.setAttribute('aria-current','page');else b.removeAttribute('aria-current');});
}
function renderOffices(){
 if(!officeSummary&&!summaryError)loadSummary();
 needCohort();
 $('#scope-summary').textContent='전국 / 17개 시도교육청';
 $('#view-status').textContent=officeSummary?`${officeSummary.rows.length}개 시도교육청 자료를 표시했습니다.`:summaryError||'시도 비교 자료를 불러오는 중입니다.';
 $('#offices-view').innerHTML=officesView();
 setHeading();
}
const byDate=list=>[...list].sort((a,b)=>a.AA_YMD.localeCompare(b.AA_YMD)||a.SCHUL_NM.localeCompare(b.SCHUL_NM,'ko'));
function render(){draw();syncUrl();}
function renderBasis(){
 const parts=[];
 if(state.demo)parts.push('데모 · 학교와 일정은 가상 자료');
 else if(snapshotIndex)parts.push('학생·교사 '+snapshotIndex.years.join('·')+' 공시 · '+snapshotIndex.fetched+' 수집');
 else parts.push('학생·교사 학교알리미 공시');
 if(state.view==='districts')parts.push('전체 지역 '+fmt(state.allSchools.length)+'개교 · 공시 기준 비교');
 else if(state.view!=='offices')parts.push(state.loadingSchools?'학교 목록 조회 중':state.busy?'일정 조회 중':!state.eventsLoaded?'학사일정 조회 전':state.failures?'학사일정 일부 결과':'학사일정 '+state.month.getFullYear()+'.'+String(state.month.getMonth()+1).padStart(2,'0'));
 $('#data-basis').textContent=parts.join(' · ');
 $('#cancel-load').hidden=!state.busy||state.loadingSchools||state.view==='offices';
}
function draw(){
 $('#main').classList.toggle('calendar-page',state.view==='calendar');
 renderBasis();
 const officeView=state.view==='offices',overview=state.view==='overview',compare=state.view==='districts',map=state.view==='map';
 $('.scope').hidden=officeView;$('.status-row').hidden=officeView||(compare&&!state.busy);
 $('.district-field').hidden=compare;$('#compare-view').hidden=!compare;$('#map-view').hidden=!map;
 $('#progress').hidden=officeView||!state.busy;
 $('#stats').hidden=!overview;$('#overview').hidden=!overview;$('#surface').hidden=officeView||overview||compare||map;
 $('#offices-view').hidden=!officeView;
 if(officeView){$('#source').textContent='학교알리미 · 전국 공시';$('#source').classList.add('live');renderOffices();return;}
 renderDistricts();
 setHeading();
 $('#scope-summary').textContent=(state.demo?'데모 · ': '')+offices[state.loadedOffice].replace('교육청','')+' / '+(state.loadedDistrict||'전체 지역');
 $('#source').textContent=state.demo?'데모 · 가상 학교 및 일정':'NEIS · '+offices[state.loadedOffice];$('#source').classList.toggle('live',!state.demo);
 // 한눈에 보기는 학교급·검색 필터와 관계없이 선택한 지역 전체를 요약한다(필터는 아래 두 화면에만 보인다).
 if(compare){ensureAllAlrimi();needSummary();needCohort();$('#scope-summary').textContent=(state.demo?'데모 · ':'')+offices[state.loadedOffice].replace('교육청','')+' / '+(state.allSchools.length?new Set(state.allSchools.map(districtOf)).size+'개 ':'')+'시·군·구';$('#compare-view').innerHTML=compareView();return;}
 if(map){ensureAllAlrimi();loadMap();renderMap();return;}
 if(overview){needSummary();needCohort();const evAll=byDate(visibleEvents());$('#stats').innerHTML=kpiStrip(state.schools,evAll);$('#overview').innerHTML=overviewCards(state.schools,evAll);return;}
 const filtered=state.view==='calendar'?events():[],items=schools();
 $('#search').placeholder=state.view==='schools'?'학교명, 주소, 교육지원청 검색':'학교명, 일정, 내용 검색';
 $('#search').setAttribute('aria-label',state.view==='schools'?'학교명, 주소 또는 교육지원청 검색':'학교명, 일정 또는 내용 검색');
 $('#search-clear').hidden=!state.query;
 $('#filter-summary').hidden=!state.query&&state.type==='전체';
 $('#filter-result').textContent=(state.type==='전체'?'전체 학교급':state.type)+(state.query?' · “'+state.query+'”':'')+' · '+(state.view==='schools'?fmt(items.length)+'개교':fmt(filtered.length)+'건');
 $('#types').innerHTML=types.map(t=>{
  const count=state.schools.filter(s=>t==='전체'||s.SCHUL_KND_SC_NM===t).length;
  const label=t==='전체'?t:`<span class="swatch ${color(t)}"></span><span class="type-name">${t}</span><span class="type-short" aria-hidden="true">${t==='특수학교'?'특수':t[0]}</span>`;
  return `<button class="chip ${state.type===t?'active':''}" data-type="${t}" aria-pressed="${state.type===t}" aria-label="${t} ${count}개교">${label}<span class="chip-count">${count}</span></button>`;
 }).join('');
 $('#month-title').textContent=`${state.month.getFullYear()}년 ${state.month.getMonth()+1}월`;
 const awaiting=!state.eventsLoaded&&!state.demo;
 $('#event-count').textContent=awaiting?'조회 전':state.busy&&state.eventsLoaded?'불러오는 중…':`${state.failures?'일부 학교 미조회 · ':''}일정 ${fmt(filtered.length)}건 · 토요휴업일 제외`;
 if(state.view==='calendar'){
 const daily=new Map();for(const e of filtered){const list=daily.get(e.AA_YMD);if(list)list.push(e);else daily.set(e.AA_YMD,[e]);}
 const first=new Date(state.month); first.setDate(1-first.getDay());
 const cells=Math.ceil((state.month.getDay()+new Date(state.month.getFullYear(),state.month.getMonth()+1,0).getDate())/7)*7;
 $('#calendar').innerHTML=(awaiting?'<div class="calendar-prompt"><div>'+icon('calendar')+'<strong>어느 지역의 일정을 살펴볼까요?</strong><p>위에서 관할 지역을 선택하면 이번 달 일정이 표시됩니다.</p><button type="button" class="button primary" data-load-all>전체 지역 일정·학급 불러오기</button></div></div>':'')+'<div class="weekdays">'+['일','월','화','수','목','금','토'].map(d=>`<span>${d}</span>`).join('')+'</div><div class="calendar-grid">'+Array.from({length:cells},(_,i)=>{
  const d=new Date(first);d.setDate(first.getDate()+i);
  const current=d.getMonth()===state.month.getMonth();
  return calendarDay(d,current,current?daily.get(ymd(d))||[]:[]);
 }).join('')+'</div>';
 $('#event-list').innerHTML=!state.list?'':awaiting?'<div class="empty">'+icon('calendar')+'<strong>어느 지역의 일정을 살펴볼까요?</strong><p>위에서 관할 지역을 선택하거나 전체 지역 일정을 조회하세요.</p><button type="button" class="button primary" data-load-all>전체 지역 일정·학급 불러오기</button></div>':daily.size?scheduleList(daily):eventTable([],true);
 $('#calendar').classList.toggle('awaiting',!state.eventsLoaded&&!state.demo);
 $('#calendar').hidden=state.list;$('#event-list').hidden=!state.list;
 for(const [id,on] of [['#grid-btn',!state.list],['#list-btn',state.list]]){$(id).classList.toggle('selected',on);$(id).setAttribute('aria-pressed',String(on));}
 }
 if(state.view==='schools'){
  const withAlrimi=alrimiShown(items),sortSelect=$('#school-sort');
  sortSelect.querySelector('[value="students"]').disabled=!withAlrimi;
  sortSelect.value=state.schoolSort==='students'&&!withAlrimi?'name':state.schoolSort;
  document.querySelectorAll('[data-layout]').forEach(b=>{const on=b.dataset.layout===state.schoolLayout;b.classList.toggle('selected',on);b.setAttribute('aria-pressed',String(on));});
  $('#board-summary').innerHTML=`<b>${fmt(items.length)}</b>개교 · ${esc(state.loadedDistrict||'전체 지역')}${state.type==='전체'?'':' · '+esc(state.type)}<small>학교 일정은 토요휴업일·공휴일을 뺀 ${state.month.getMonth()+1}월 일정입니다.</small>`;
  $('#school-list').innerHTML=items.length?schoolBoard(items):'<div class="empty">'+icon('school')+'<strong>조회 조건에 맞는 학교가 없습니다.</strong><p>검색어나 학교급을 바꾸거나 필터를 초기화하세요.</p></div>';
 }
 $('#calendar-view').hidden=state.view!=='calendar';$('#schools-view').hidden=state.view!=='schools';
}
function eventTable(items,filtered=false){return items.length?`<div class="table-wrap"><table><thead><tr><th>일자</th><th>학교</th><th>일정</th></tr></thead><tbody>${items.map(e=>`<tr><td>${pretty(e.AA_YMD)}</td><td><button class="text-button" data-school="${esc(e.SD_SCHUL_CODE)}">${esc(e.SCHUL_NM)}</button><small>${esc(e.SCHUL_KND_SC_NM)}</small></td><td><button class="text-button" data-event="${state.events.indexOf(e)}">${esc(e.EVENT_NM)}</button></td></tr>`).join('')}</tbody></table></div>`:'<div class="empty">'+icon('calendar')+(filtered&&state.query?'검색 조건에 맞는 일정이 없습니다.<br>검색어나 학교급 필터를 바꿔 보세요.':filtered&&state.failures?'일부 학교의 조회가 실패해 일정을 확인할 수 없습니다.<br>새로고침으로 다시 조회해 주세요.':'조회된 일정이 없습니다.<br>다른 달이나 학교급을 선택해 보세요.')+'</div>';}
// 상세창: 본문을 바꾸고 맨 위로 되돌린 뒤 제목에 포커스를 둔다(처음 열 때 첫 링크로 포커스가 가거나, 재렌더 때 포커스가 body로 떨어지는 것을 막는다).
function showDetail(html){const d=$('#detail'),body=$('#detail-body');body.innerHTML=html;body.scrollTop=0;if(!d.open)d.showModal();$('#detail-title')?.focus({preventScroll:true});}
// 학교 기본 정보는 묶음별로 보여 주고 빈 값('', '—')은 만들지 않는다. 주소·전화·팩스는 연락처 블록, 학교 코드·영문명·수정일은 바닥 한 줄로 뺀다.
const fieldGroups=[['설립·운영',[['FOND_SC_NM','설립 구분'],['COEDU_SC_NM','남녀공학 구분'],['FOND_YMD','설립일'],['FOAS_MEMRD','개교기념일'],['JU_ORG_NM','관할 교육지원청'],['ATPT_OFCDC_SC_NM','시도교육청']]],['학교 구분',[['HS_SC_NM','고등학교 구분'],['HS_GNRL_BUSNS_SC_NM','일반·전문 구분'],['SPCLY_PURPS_HS_ORD_NM','특수목적고 계열'],['INDST_SPECL_CCCCL_EXST_YN','산업체 특별학급'],['ENE_BFE_SEHF_SC_NM','입시 전후기 구분'],['DGHT_SC_NM','주야 구분']]]];
const fieldValue=(s,key)=>{const v=String(s[key]??'').trim();if(!v||v==='—')return '';if(key.endsWith('YMD')||key==='FOAS_MEMRD')return pretty(v);if(key==='INDST_SPECL_CCCCL_EXST_YN')return {Y:'있음',N:'없음'}[v]||v;return v;};
function staffMarkup(staff){if(staff&&staff.error)return `<p class="error-text">직위별 교원 현황을 불러오지 못했습니다. ${esc(staff.error)}</p>`;return staff===null?'<p>직위별 교원 현황 공시 자료가 없습니다.</p>':`<p class="facts"><span>교원 총 <b>${fmt(staff.total)}</b><small>명</small></span>${staff.positions.map(([l,n])=>`<span>${esc(l)} <b>${fmt(n)}</b><small>명</small></span>`).join('')}${staff.leave?`<span class="muted">휴직 ${fmt(staff.leave)}명 포함</span>`:''}</p>`;}
// 상세창의 공시 이력(연도별 학생·학급·교사)과 추가 항목(성별·전입·전출·직원). 스냅숏에 없으면 그리지 않는다.
function trendMarkup(st){if(!st.trend||st.trend.length<2)return '';const a=st.trend[0],b=st.trend.at(-1),rows=st.trend.map((t,i)=>{const p=st.trend[i-1];return `<tr><td>${esc(t.year)}</td><td class="num">${fmt(t.students)}</td><td class="num">${p?signed(t.students-p.students):'—'}</td><td class="num">${fmt(t.classes)}</td><td class="num">${fmt(t.teachers)}</td></tr>`;}).join('');return `<p class="sub-head">학생 수 추이 <small>${esc(a.year)}→${esc(b.year)} ${signed(b.students-a.students)}명${a.students?' ('+signedPct((b.students-a.students)/a.students)+')':''}</small></p><div class="table-wrap"><table><thead><tr><th>공시 연도</th><th class="num">학생 수</th><th class="num">전년 대비</th><th class="num">학급 수</th><th class="num">교사 수</th></tr></thead><tbody>${rows}</tbody></table></div>`;}
function moreMarkup(st){const m=st.more;if(!m)return '';const f=[];if(m.male!=null)f.push(`<span>남학생 <b>${fmt(m.male)}</b><small>명</small></span><span>여학생 <b>${fmt(m.female)}</b><small>명</small></span>`);if(m.moveIn!=null)f.push(`<span title="학교알리미 전·출입 공시(직전 학년도 기준)">전입 <b>${fmt(m.moveIn)}</b><small>명</small></span><span title="학교알리미 전·출입 공시(직전 학년도 기준)">전출 <b>${fmt(m.moveOut)}</b><small>명</small></span>`);if(m.workers)f.push(`<span>직원 <b>${fmt(m.workers[0]+m.workers[1]+m.workers[2])}</b><small>명</small> <span class="muted">일반직 ${fmt(m.workers[0])} · 교육공무직 ${fmt(m.workers[2])}${m.workers[1]?' · 별정직 '+fmt(m.workers[1]):''}</span></span>`);return f.length?`<p class="sub-head">성별 · 전입·전출 · 직원</p><div class="facts">${f.join('')}</div>`:'';}
function alrimiSection(s){if(state.demo)return '';if(!alrimiEnabled())return '<section class="dialog-section"><h2>학생·교원 현황</h2><p>학교알리미 중계 서버가 설정되지 않아 학생 수와 교원 수를 표시할 수 없습니다.</p></section>';const st=alrimiStats.get(s.SD_SCHUL_CODE);if(!st){const tried=alrimiAttempted(s);return `<section class="dialog-section"><h2>학생·교원 현황</h2><p>${alrimiError&&!tried?esc(alrimiError):tried?'학교알리미에 같은 이름의 공시 자료가 없습니다. 분교나 명칭이 다른 학교일 수 있습니다.':'학교알리미 공시 자료를 아직 불러오지 않았습니다.'}</p>${tried&&!alrimiError?'':`<button class="button compact" data-load-alrimi="${esc(s.SD_SCHUL_CODE)}">${tried?'다시 시도':'학생·교원 현황 불러오기'}</button>`}</section>`;}const staff=alrimiStaff.get(s.SD_SCHUL_CODE);return `<section class="dialog-section"><h2>학생·교원 현황 <small>${esc(st.year)} 공시 · 학교알리미</small></h2><div class="facts"><span>학생 <b>${fmt(st.students)}</b><small>명</small></span><span>학급 <b>${fmt(st.classes)}</b><small>학급</small></span><span>학급당 <b>${fmt(st.perClass)}</b><small>명</small></span><span>교사 <b>${fmt(st.teachers)}</b><small>명</small></span><span>교사 1인당 <b>${fmt(st.perTeacher)}</b><small>명</small></span></div>${st.grades.length?`<div class="table-wrap"><table><thead><tr><th>구분</th><th class="num">학급 수</th><th class="num">학생 수</th><th class="num">학급당</th></tr></thead><tbody>${(()=>st.grades.map(g=>`<tr><td>${esc(g.label)}</td><td class="num">${fmt(g.classes)}</td><td class="num">${fmt(g.students)}</td><td class="num">${fmt(g.perClass)}</td></tr>`).join(''))()}</tbody></table></div>`:''}${trendMarkup(st)}${moreMarkup(st)}<p class="sub-head">직위별 교원</p><div id="staff-slot" data-code="${esc(s.SD_SCHUL_CODE)}">${staff===undefined?'<p>직위별 교원 현황을 불러오는 중…</p>':staffMarkup(staff)}</div>${nonSubjectMarkup(st)}</section>`;}
// 상세창의 비교과 교사(자격종별 교원 64). 직위별 표에서 '기간제교사'로 묶인 사람도 자격대로 나뉘어 있다.
function nonSubjectMarkup(st){const x=st.more?.nonSubject;if(!x)return '';return `<p class="sub-head">비교과 교사 <small>${esc(x.year)} 자격종별 공시 · 기간제 포함</small></p><p class="facts">${nonSubjectRoles.map(([,label],i)=>`<span>${label} <b>${fmt(x.counts[i])}</b><small>명</small></span>`).join('')}</p>`;}
function classSection(s){if(state.demo)return '';const c=classCache.get(classKey(s));if(!c)return `<section class="dialog-section"><h2>학급 현황</h2><p>${ay()}학년도 학급 정보를 아직 불러오지 않았습니다. 지역 일정을 조회하면 함께 불러옵니다.</p><button class="button compact" data-load-classes="${esc(s.SD_SCHUL_CODE)}">학급 정보 불러오기</button><p class="error-text" hidden></p></section>`;const grades=[...c.byGrade.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ko',{numeric:true})),simple=grades.every(([,info])=>!info.tracks.size);
 // 계열·학과가 없는 학교(초·중·일반고)는 4열 표 대신 학년별 학급 수 한 줄로 보여 준다(학급 이름은 툴팁).
 return `<section class="dialog-section"><h2>학급 현황 <small>${ay()}학년도 · 총 ${fmt(c.total)}학급</small></h2>${c.total?simple?`<p class="facts">${grades.map(([g,info])=>`<span title="${esc(info.names.join(', '))}">${esc(g)}학년 <b>${info.count}</b><small>학급</small></span>`).join('')}</p>`:`<div class="table-wrap"><table><thead><tr><th>학년</th><th class="num">학급 수</th><th>학급</th><th>계열 · 학과</th></tr></thead><tbody>${grades.map(([g,info])=>`<tr><td>${esc(g)}학년</td><td class="num">${info.count}</td><td>${esc(info.names.join(', '))}</td><td>${esc([...info.tracks].join(', ')||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p>공개된 학급 정보가 없습니다.</p>'}</section>`;}
function safeUrl(value){try{const u=new URL(/^https?:\/\//i.test(value)?value:'https://'+value);return ['http:','https:'].includes(u.protocol)?u.href:'';}catch{return '';}}
function schoolDetail(code){const s=state.schools.find(s=>s.SD_SCHUL_CODE===code);if(!s)return;if(!state.demo&&alrimiStats.has(code)&&!alrimiStaff.has(code))loadStaffFor(s).catch(error=>({error:error.message})).then(staff=>{const slot=$('#staff-slot');if(slot&&$('#detail').open&&slot.dataset.code===code)slot.innerHTML=staffMarkup(staff??null);});
 const homepage=s.HMPG_ADRES?safeUrl(s.HMPG_ADRES):'',clean=v=>{const t=String(v??'').trim();return t&&t!=='—'?t:'';};
 // 제목 아래 요약(학교급·설립·남녀공학·관할) → 연락처(주소·전화·팩스) → 공시·학급·일정 → 묶음별 기본 정보 순서.
 const meta=[clean(s.FOND_SC_NM),{'남':'남학교','여':'여학교'}[clean(s.COEDU_SC_NM)]||clean(s.COEDU_SC_NM),clean(s.JU_ORG_NM)].filter(Boolean).join(' · ');
 const addr=[clean(s.ORG_RDNMA),clean(s.ORG_RDNDA)].filter(Boolean).join(' '),zip=clean(s.ORG_RDNZC),tel=clean(s.ORG_TELNO),fax=clean(s.ORG_FAXNO);
 const contact=[addr?`<li><span>주소</span><b>${esc(addr)}${zip?` <small>(${esc(zip)})</small>`:''}</b></li>`:'',tel?`<li><span>전화</span><b><a href="tel:${esc(tel.replace(/[^\d+]/g,''))}">${esc(tel)}</a></b></li>`:'',fax?`<li><span>팩스</span><b>${esc(fax)}</b></li>`:''].join('');
 const groups=fieldGroups.map(([head,list])=>{const rows=list.map(([key,label])=>[label,fieldValue(s,key)]).filter(([,v])=>v);return rows.length?`<p class="sub-head">${head}</p><dl class="details">${rows.map(([label,v])=>`<div class="field"><dt>${label}</dt><dd>${esc(v)}</dd></div>`).join('')}</dl>`:'';}).join('');
 const foot=[`학교 코드 ${esc(s.SD_SCHUL_CODE)}`,esc(fieldValue(s,'ENG_SCHUL_NM')),fieldValue(s,'LOAD_DTM')?`자료 수정 ${esc(fieldValue(s,'LOAD_DTM'))}`:''].filter(Boolean).join(' · ');
 const own=visibleEvents().filter(e=>e.SD_SCHUL_CODE===code);
 showDetail(`<p class="eyebrow">학교 정보${state.demo?' · 데모':''}</p><h2 id="detail-title" tabindex="-1">${esc(s.SCHUL_NM)}</h2><p class="dialog-meta"><span class="badge ${color(s.SCHUL_KND_SC_NM)}">${esc(s.SCHUL_KND_SC_NM)}</span>${meta?`<span>${esc(meta)}</span>`:''}${homepage?`<a class="button compact" target="_blank" rel="noreferrer" href="${esc(homepage)}">학교 홈페이지${icon('external')}</a>`:''}</p>${contact?`<ul class="contact">${contact}</ul>`:''}${alrimiSection(s)}${classSection(s)}<section class="dialog-section"><h2>${monthLabel()} 학사일정 <small>${state.eventsLoaded&&!state.busy&&!state.failedSchools.has(code)||state.demo?fmt(own.length)+'건':'미확인'}</small></h2><div class="school-events">${!state.demo&&(!state.eventsLoaded||state.busy||state.failedSchools.has(code))?'<p>'+esc(state.busy?'학사일정을 불러오는 중입니다.':state.failedSchools.has(code)?'이 학교의 일정 조회에 실패했습니다. 새로고침으로 다시 조회해 주세요.':'학사일정을 아직 조회하지 않았습니다. 지역을 선택하거나 일정 불러오기를 눌러 주세요.')+'</p>':eventTable(own)}</div></section><section class="dialog-section"><h2>기본 정보</h2>${groups}<p class="dialog-foot">${foot}</p></section>${s.SCHUL_KND_SC_NM==='특수학교'?`<section class="dialog-section"><h2>특수학교 시간표</h2><p>학사행사와 별도로 과정·학년·학급·교시별 수업을 조회합니다.</p><label>조회 날짜 <input id="timetable-date" type="date" value="${state.month.getFullYear()}-${String(state.month.getMonth()+1).padStart(2,'0')}-01"></label> <button class="button" id="timetable-load" data-code="${esc(code)}">시간표 조회</button><div id="timetable-result" role="status"></div></section>`:''}`);}
async function api(endpoint,params,signal){
 if(mode==='direct'){
  const key=activeKey();if(!key)throw new Error('NEIS 인증키를 입력해 주세요.');
  const fetcher=(url,init={})=>fetch(url,{...init,signal:signal&&typeof AbortSignal.any==='function'?AbortSignal.any([signal,init.signal].filter(Boolean)):init.signal});
  return fetchRows(endpoint,params,key,fetcher);
 }
 const r=await fetch('api/'+endpoint+'?'+new URLSearchParams(params),{signal});const data=await r.json();if(!r.ok)throw new Error(data.error||'조회에 실패했습니다.');return data.rows;
}
function busy(value){state.busy=value;if(value)$('#progress').value=0;['#load','#office','#export'].forEach(s=>$(s).disabled=value);$('#load').textContent=value?'불러오는 중…':'새로고침';$('#progress').hidden=!value;$('#surface').setAttribute('aria-busy',String(value));renderBasis();renderDistricts();}
async function loadEvents(force=false){
 if(state.loadingSchools)return;
 scheduleController?.abort();const controller=new AbortController();scheduleController=controller;
 const revision=++state.revision;state.eventsLoaded=true;state.failedSchools.clear();
 if(state.demo){state.events=demoEvents();state.failures=0;render();return;}
 const selected=[...state.schools];state.events=[];state.failures=0;busy(true);render();
 const start=ymd(state.month),end=ymd(new Date(state.month.getFullYear(),state.month.getMonth()+1,0));const results=[];let cursor=0,done=0,failures=0;
 const scope=(state.loadedDistrict||'전체 지역')+' · '+selected.length+'개교';
 const alrimiTask=loadAlrimi(selected,controller.signal).then(()=>{if(revision===state.revision&&state.busy)render();}).catch(()=>{});
 const finish=()=>alrimiTask.then(()=>{if(revision!==state.revision)return;render();if(alrimiError&&!selected.some(s=>alrimiStats.has(s.SD_SCHUL_CODE)))notice($('#notice').textContent+' · 학생·교원 공시 조회 실패: '+alrimiError,true);});
 // 같은 교육청·지역·달의 저장본(24시간 안, 전부 성공한 조회만 저장)이 있으면 NEIS를 부르지 않고 바로 그린다.
 const storeKey=['events',state.loadedOffice,state.loadedDistrict,start].join('|');
 const saved=force?null:await store.get(storeKey);
 if(revision!==state.revision)return;
 const schoolCodes=selected.map(s=>s.SD_SCHUL_CODE).sort().join(',');
 if(saved&&Date.now()-saved.at<eventTtl&&saved.schoolCodes===schoolCodes&&saved.academicYear===ay()){
  for(const [k,v] of saved.classes||[])if(!classCache.has(k))classCache.set(k,v);
  const bySchool=new Map();for(const e of saved.events){const list=bySchool.get(e.SD_SCHUL_CODE);if(list)list.push(e);else bySchool.set(e.SD_SCHUL_CODE,[e]);}
  for(const s of selected)eventCache.set(s.ATPT_OFCDC_SC_CODE+s.SD_SCHUL_CODE+start,bySchool.get(s.SD_SCHUL_CODE)||[]);
  state.events=saved.events;busy(false);render();
  notice(scope+' / '+visibleEvents(saved.events).length+'건 · 토요휴업일 제외 · '+ago(saved.at)+' 조회해 저장한 자료 · 새로고침을 누르면 다시 조회합니다.');
  finish();return;
 }
 notice('학교 일정과 학급·학생·교원 정보를 불러오고 있습니다. 지역을 선택하면 조회 범위를 바꿀 수 있습니다.');
 await Promise.all(Array.from({length:Math.min(5,selected.length)},async()=>{while(cursor<selected.length&&!controller.signal.aborted){const school=selected[cursor++];const cacheKey=school.ATPT_OFCDC_SC_CODE+school.SD_SCHUL_CODE+start;try{let rows=force?null:eventCache.get(cacheKey);if(!rows){rows=await api('SchoolSchedule',{ATPT_OFCDC_SC_CODE:school.ATPT_OFCDC_SC_CODE,SD_SCHUL_CODE:school.SD_SCHUL_CODE,AA_FROM_YMD:start,AA_TO_YMD:end},controller.signal);controller.signal.throwIfAborted();eventCache.set(cacheKey,rows);}results.push(...rows.map(e=>({...e,SCHUL_KND_SC_NM:school.SCHUL_KND_SC_NM})));}catch(error){if(error.name==='AbortError')return;failures++;if(revision===state.revision)state.failedSchools.add(school.SD_SCHUL_CODE);}try{await loadClassesFor(school,controller.signal,force);}catch(error){if(error.name==='AbortError')return;}done++;if(revision===state.revision){$('#progress').value=done/selected.length;notice('일정·학급 정보 취합 중 · '+done+' / '+selected.length+'개교');}}}));
 if(revision!==state.revision)return;
 state.events=results;state.failures=failures;busy(false);render();
 if(!failures&&selected.every(s=>classCache.has(classKey(s))))store.set(storeKey,{schoolCodes,academicYear:ay(),events:results,classes:selected.map(s=>[classKey(s),classCache.get(classKey(s))]).filter(([,v])=>v),at:Date.now()});
 finish();
 notice(failures?failures+'개교 조회 실패 · 일부 결과만 표시합니다. 새로고침으로 다시 시도하세요.':scope+' / '+visibleEvents(results).length+'건 · 토요휴업일 제외 · '+new Date().toLocaleTimeString('ko-KR',{hour:'2-digit',minute:'2-digit'})+' 조회',!!failures);
}
async function loadSchools(force=false){
 if(state.busy)return;state.loadingSchools=true;eventCache.clear();busy(true);notice('학교 정보를 불러오고 있습니다.');
 const office=$('#office').value,storeKey='schools|'+office;
 try{
 const saved=force?null:await store.get(storeKey),fromStore=!!saved&&Date.now()-saved.at<schoolsTtl;
 const rows=fromStore?saved.rows:await api('schoolInfo',{ATPT_OFCDC_SC_CODE:office});
 if(!fromStore)store.set(storeKey,{rows,at:Date.now()});
 applySchools(office,rows);
 if(force)classCache.clear();
 const district=state.loadedDistrict;
 state.loadingSchools=false;state.events=[];state.eventsLoaded=false;state.failures=0;state.failedSchools.clear();busy(false);render();
 if(fromStore&&Date.now()-saved.at>refreshAfter)refreshSchools(office);
 if(district)await loadEvents(force);else{notice((fromStore?ago(saved.at)+' 받아 둔 학교 목록을 바로 표시했습니다.':'학교 정보가 준비되었습니다.')+' 관할 지역 버튼으로 일정을 바로 확인하세요.');loadAlrimi(state.schools).then(render,()=>{});}
 }catch(error){state.loadingSchools=false;$('#office').value=state.loadedOffice;busy(false);notice(error.message+' 현재 표시된 데이터는 유지됩니다.',true);if(mode==='direct')$('#config-status').textContent=error.message;if(state.demo)$('#config').showModal();}
}
// 학교 목록을 상태에 넣는다. 관할 지역은 같은 교육청을 다시 불러올 때만 유지하고, 목록에 없는 지역 이름(옛 저장값·잘못된 링크)은 전체 지역으로 돌린다.
function applySchools(office,rows){
 state.allSchools=rows.filter(s=>types.slice(1).includes(s.SCHUL_KND_SC_NM));
 const known=new Set(state.allSchools.map(districtOf)),district=office===state.loadedOffice&&known.has(state.loadedDistrict)?state.loadedDistrict:'';
 state.schools=state.allSchools.filter(s=>!district||districtOf(s)===district);
 state.demo=false;state.loadedOffice=office;state.loadedDistrict=district;
 try{localStorage.setItem('office',office);localStorage.setItem('district',district);}catch{}
}
// 저장본으로 먼저 그린 뒤 뒤에서 새 목록을 받아 저장하고, 조회 중이 아니고 학교가 달라졌을 때만 화면을 바꿔 넣는다.
function refreshSchools(office){
 api('schoolInfo',{ATPT_OFCDC_SC_CODE:office}).then(rows=>{
  store.set('schools|'+office,{rows,at:Date.now()});
  if(state.busy||state.demo||state.loadingSchools||state.loadedOffice!==office)return;
  const sig=list=>list.map(s=>s.SD_SCHUL_CODE+'@'+(s.LOAD_DTM||'')).join(),before=sig(state.allSchools);
  applySchools(office,rows);
  if(sig(state.allSchools)!==before){render();loadAlrimi(state.schools).then(render,()=>{});}
 }).catch(()=>{});
}
function startDemo(){scheduleController?.abort();state.revision++;state.loadingSchools=false;state.eventsLoaded=true;state.failedSchools.clear();state.demo=true;state.loadedOffice='K10';state.loadedDistrict='';$('#office').value='K10';state.allSchools=demoSchools();state.schools=state.allSchools;state.events=demoEvents();state.failures=0;busy(false);notice('데모 모드 · 아래 학교명과 일정은 모두 가상 자료입니다. 실제 학교 정보는 인증키 연결 후 조회하세요.');render();}
// 수식으로 읽힐 수 있는 값(=,+,@,-로 시작)은 작은따옴표를 붙여 글자로 만든다. 음수(학생 증감 등)는 숫자 그대로 둔다.
function csvCell(v){let value=String(v??'');if(/^[\s]*[=+@-]/.test(value)&&!/^-\d+(\.\d+)?$/.test(value))value="'"+value;return '"'+value.replace(/"/g,'""')+'"';}
function saveBlob(blob,name){const link=document.createElement('a');link.href=URL.createObjectURL(blob);link.download=name;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
function saveCsv(rows,name){const text='\uFEFF'+rows.map(row=>row.map(csvCell).join(',')).join('\r\n');saveBlob(new Blob([text],{type:'text/csv;charset=utf-8;'}),name);}
function download(){if(state.view==='districts'){if(!state.allSchools.length){notice('내려받을 자료가 없습니다.');return;}const {rows,total,from}=compareData(),staffCols=total.staffing?staffingCsvHead:[],coCols=total.co.map(c=>`${c.year}년 입학 나이 인구(주민등록 ${cohortData.baseYear}-12)`),line=r=>[r.name,r.list.length,...types.slice(1).map(t=>r.kinds[t].n),r.a.nS?r.a.students:'',r.a.nC?r.a.classes:'',r.a.nT?r.a.teachers:'',r.a.perClass?.toFixed(1)??'',r.a.perTeacher?.toFixed(1)??'',r.a.regular?r.a.small:'',r.smallRate==null?'':(r.smallRate*100).toFixed(1),r.entry==null?'':(r.entry*100).toFixed(1),...coCols.map((_,i)=>r.co[i]?.n??''),...(coCols.length?[r.cohort==null?'':(r.cohort*100).toFixed(1)]:[]),r.change?r.change.then:'',r.change?.rate==null?'':(r.change.rate*100).toFixed(1),r.move?r.move.moveIn:'',r.move?r.move.moveOut:'',...(staffCols.length?staffingCsv(r.staffing):[])];const years=[...new Set(state.allSchools.map(s=>alrimiStats.get(s.SD_SCHUL_CODE)?.year).filter(Boolean))].sort().join('-');saveCsv([['지역','학교','초등학교','중학교','고등학교','특수학교','학생','학급','교사','학급당 학생','교사 1인당 학생',`소규모 학교(학생 ${smallLimit()}명 이하 초·중·고)`,'소규모 학교 비율(%)','초1÷초6(%)',...coCols,...(coCols.length?[`입학 예정(${total.co.at(-1).year}÷${from}, %)`]:[]),`학생(${trendSpan.split('→')[0]||'기준 연도'} 공시)`,`학생 증감(${trendSpan||'공시 이력'}, %)`,'전입','전출',...staffCols],...rows.sort((a,b)=>b.list.length-a.list.length).map(line),line(total)],`${state.demo?'데모_':''}${sidoNameOf(state.loadedOffice)}_지역비교_${years||'공시'}.csv`);return;}if(state.view==='offices'){if(!officeSummary){notice('내려받을 자료가 없습니다.');return;}const from=officeFrom(),staffCols=officeSummary.nation.staffing?staffingCsvHead:[],co=r=>cohortOf(r.code?cohortData?.byOffice[r.code]?.total:cohortData?.nation,from),coYears=co(officeSummary.nation).series.map(c=>c.year),cols=['시도교육청','학교','학생','학급','교사','학급당 학생','교사 1인당 학생',`소규모 학교 비율(학생 ${officeSummary.smallSchool}명 이하, %)`,'초1÷초6(%)',...coYears.map(y=>`${y}년 입학 나이 인구(주민등록 ${cohortData.baseYear}-12)`),...(coYears.length?[`입학 예정(${coYears.at(-1)}÷${from}, %)`]:[]),`학생(${officeSummary.span.split('→')[0]||'기준 연도'} 공시)`,`학생 증감(${officeSummary.span||'공시 이력'}, %)`,'전입','전출',...staffCols],line=r=>[r.full,r.schools,r.students,r.classes,r.teachers,r.perClass?.toFixed(1),r.perTeacher?.toFixed(1),r.smallRate==null?'':(r.smallRate*100).toFixed(1),r.entry==null?'':(r.entry*100).toFixed(1),...coYears.map((_,i)=>co(r).series[i]?.n??''),...(coYears.length?[co(r).ratio==null?'':(co(r).ratio*100).toFixed(1)]:[]),r.then||'',r.change==null?'':(r.change*100).toFixed(1),r.net==null?'':r.moveIn,r.net==null?'':r.moveOut,...(staffCols.length?staffingCsv(r.staffing):[])];const text='\uFEFF'+[cols,...officeSummary.rows.map(line),line(officeSummary.nation)].map(row=>row.map(csvCell).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));link.download=`시도교육청현황_${officeSummary.years.join('-')}공시.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);return;}const calendarView=state.view==='calendar',histYears=new Set(),list=!calendarView?(state.view==='schools'?schools():state.schools).map(s=>{const st=alrimiStats.get(s.SD_SCHUL_CODE),m=st?.more,row={...s,CLASS_COUNT:classesOf(s)??'',STUDENTS:st?.students??'',TEACHERS:st?.teachers??'',MALE:m?.male??'',FEMALE:m?.female??'',MOVE_IN:m?.moveIn??'',MOVE_OUT:m?.moveOut??'',ALRIMI_CODE:st?.code??''};nonSubjectRoles.forEach(([k],i)=>{row['NS_'+k]=m?.nonSubject?.counts[i]??'';});for(const t of st?.trend||[]){histYears.add(t.year);row['S_'+t.year]=t.students;}return row;}):events();if(!list.length){notice('내려받을 자료가 없습니다.');return;}const cols=!calendarView?{SCHUL_NM:'학교명',SCHUL_KND_SC_NM:'학교급',CLASS_COUNT:'학급수',STUDENTS:'학생수',TEACHERS:'교사수',MALE:'남학생',FEMALE:'여학생',MOVE_IN:'전입',MOVE_OUT:'전출',...Object.fromEntries(nonSubjectRoles.map(([k,l])=>['NS_'+k,l+'(자격 기준)'])),...Object.fromEntries([...histYears].sort().map(y=>['S_'+y,`학생수(${y} 공시)`])),FOND_SC_NM:'설립',JU_ORG_NM:'관할',ORG_RDNMA:'주소',ORG_TELNO:'전화',ORG_FAXNO:'팩스',HMPG_ADRES:'홈페이지',SD_SCHUL_CODE:'학교코드',ALRIMI_CODE:'정보공시 학교코드'}:{AA_YMD:'날짜',SCHUL_NM:'학교명',SCHUL_KND_SC_NM:'학교급',EVENT_NM:'일정명',EVENT_CNTNT:'내용'};const text='\uFEFF'+[Object.values(cols),...list.map(x=>Object.keys(cols).map(k=>x[k]??''))].map(row=>row.map(csvCell).join(',')).join('\r\n');const link=document.createElement('a');link.href=URL.createObjectURL(new Blob([text],{type:'text/csv;charset=utf-8;'}));link.download=`${state.demo?'데모_':state.failures?'일부결과_':''}${calendarView?'학사일정':'학교정보'}_${ymd(state.month).slice(0,6)}.csv`;link.click();setTimeout(()=>URL.revokeObjectURL(link.href),1000);}
$('#load').onclick=()=>loadSchools(true);
$('#office').onchange=()=>loadSchools();
$('#settings').onclick=()=>$('#config').showModal();
let searchTimer;
function applySearch(){state.query=$('#search').value.trim();state.cardLimit=boardPage;render();}
$('#search').oninput=()=>{clearTimeout(searchTimer);searchTimer=setTimeout(applySearch,150);};
function clearSearch(resetType=false){clearTimeout(searchTimer);$('#search').value='';state.query='';if(resetType)state.type='전체';state.cardLimit=boardPage;render();$('#search').focus();}
$('#search-clear').onclick=()=>clearSearch();
$('#filter-reset').onclick=()=>clearSearch(true);
$('#search').onkeydown=e=>{if(e.key==='Escape')clearSearch();if(e.key==='Enter'){clearTimeout(searchTimer);applySearch();}};
$('#cancel-load').onclick=()=>{scheduleController?.abort();state.revision++;state.events=[];state.eventsLoaded=false;state.failures=0;state.failedSchools.clear();busy(false);render();notice('일정 조회를 중단했습니다. 지역을 선택하거나 일정 불러오기를 눌러 다시 조회할 수 있습니다.');};
$('#school-sort').onchange=e=>{state.schoolSort=e.target.value;try{localStorage.setItem('schoolSort',state.schoolSort);}catch{}render();};
$('#export').onclick=download;
for(const [id,delta] of [['prev',-1],['next',1],['today',0]])$('#'+id).onclick=()=>{state.month=delta?new Date(state.month.getFullYear(),state.month.getMonth()+delta,1):new Date(now.getFullYear(),now.getMonth(),1);if(!state.eventsLoaded&&!state.loadedDistrict&&!state.demo)render();else loadEvents();};
$('#grid-btn').onclick=()=>{state.list=false;render();};$('#list-btn').onclick=()=>{state.list=true;render();};
function dayDetail(ds){
 const items=events().filter(e=>e.AA_YMD===ds);
 showDetail(`<p class="eyebrow">날짜별 일정 · ${fmt(items.length)}건</p><h2 id="detail-title" tabindex="-1">${pretty(ds)} 일정</h2>${dailyEvents(items,eventIndices())}`);
}
// 정렬 머리글은 글자(버튼)뿐 아니라 칸 어디를 눌러도 정렬되게 하고, 정렬 뒤에는 다시 그린 머리글로 포커스를 되돌린다(키보드 사용자가 표 밖으로 튕기지 않게).
const refocus=sel=>document.querySelector(sel)?.focus();
document.addEventListener('click',async e=>{
 const b=e.target.closest('button');if(!b){const th=e.target.closest('th'),sortBtn=th?.querySelector('.sort-th');if(sortBtn){sortBtn.click();return;}const day=e.target.closest('.day[data-date]');if(day)dayDetail(day.dataset.date);return;}
 if(b.hasAttribute('data-district')){if(b.dataset.go){state.view=b.dataset.go;window.scrollTo(0,0);}else if(b.closest('#overview'))window.scrollTo({top:0,behavior:'smooth'});await selectDistrict(b.dataset.district);}
 if(b.hasAttribute('data-load-all')){if(state.busy)return;await loadEvents();}
 if(b.dataset.loadAlrimi){const s=state.schools.find(x=>x.SD_SCHUL_CODE===b.dataset.loadAlrimi);if(!s)return;b.disabled=true;b.textContent='불러오는 중…';await loadAlrimi([s],undefined,true).catch(()=>{});schoolDetail(s.SD_SCHUL_CODE);render();}
 if(b.dataset.loadClasses){const s=state.schools.find(x=>x.SD_SCHUL_CODE===b.dataset.loadClasses);if(!s)return;b.disabled=true;b.textContent='불러오는 중…';try{await loadClassesFor(s);schoolDetail(s.SD_SCHUL_CODE);render();}catch(error){b.disabled=false;b.textContent='다시 시도';const p=b.nextElementSibling;if(p?.classList.contains('error-text')){p.textContent=error.message;p.hidden=false;}}}
 if(b.hasAttribute('data-close'))b.closest('dialog').close();
 if(b.dataset.type){state.type=b.dataset.type;state.cardLimit=boardPage;render();}
 if(b.dataset.view){state.view=b.dataset.view;state.cardLimit=boardPage;window.scrollTo(0,0);render();}
 if(b.dataset.districtSort){state.districtSort=b.dataset.districtSort;render();refocus(`[data-district-sort="${state.districtSort}"]`);}
 if(b.dataset.metrics){
  selectedMetrics[state.view]=b.dataset.metrics;
  const tabs=b.closest('.metric-tabs');
  for(const button of tabs.children)button.setAttribute('aria-pressed',String(button===b));
  tabs.nextElementSibling.dataset.metricsView=b.dataset.metrics;
 }
 if(b.dataset.compareSort||b.dataset.officeSort){
  const group=metricGroup(b.dataset.compareSort||b.dataset.officeSort);
  if(group)selectedMetrics[state.view]=group;
 }
 if(b.dataset.compareSort){state.compareSort=b.dataset.compareSort;render();refocus(`[data-compare-sort="${state.compareSort}"]`);}
 // 비교과 교사 표는 지역 비교·시도 비교에 하나씩 있어(숨긴 화면에도 남는다) 지금 화면 안에서 초점을 되돌린다.
 if(b.dataset.staffingSort){state.staffingSort=b.dataset.staffingSort;render();refocus(`#${state.view==='offices'?'offices':'compare'}-view [data-staffing-sort="${state.staffingSort}"]`);}
 if(b.dataset.layout){state.schoolLayout=b.dataset.layout;try{localStorage.setItem('schoolLayout',state.schoolLayout);}catch{}render();}
 if(b.hasAttribute('data-more-schools')){state.cardLimit+=boardPage;render();}
 if(b.dataset.mapZoom&&mapView){if(b.dataset.mapZoom==='reset'){Object.assign(mapView,mapView.base);const svg=$('#map-view .map-svg');if(svg)applyMapView(svg);}else zoomMap(b.dataset.mapZoom==='in'?2:.5);}
 if(b.dataset.mapExport){b.disabled=true;try{await exportMap(b.dataset.mapExport);}catch{notice('지도를 내보내지 못했습니다.');}finally{b.disabled=false;}}
 if(b.hasAttribute('data-map-zones')){state.mapZones=!state.mapZones;try{localStorage.setItem('mapZones',state.mapZones?'1':'0');}catch{}render();refocus('#map-view [data-map-zones]');}
 if(b.hasAttribute('data-map-relief')){state.mapRelief=!state.mapRelief;try{localStorage.setItem('mapRelief',state.mapRelief?'1':'0');}catch{}render();refocus((state.view==='map'?'#map-view':'#overview')+' [data-map-relief]');}
 if(b.dataset.mapMetric){state.mapMetric=b.dataset.mapMetric;render();refocus(`[data-map-metric="${state.mapMetric}"]`);}
 if(b.dataset.mapKind){const t=b.dataset.mapKind;if(state.mapHide.has(t))state.mapHide.delete(t);else state.mapHide.add(t);render();refocus(`[data-map-kind="${t}"]`);}
 if(b.dataset.officeSort){state.officeSort=b.dataset.officeSort;render();refocus(`[data-office-sort="${state.officeSort}"]`);}
 if(b.dataset.office&&!state.busy){const same=b.dataset.office===state.loadedOffice&&!state.demo;$('#office').value=b.dataset.office;state.view='schools';state.cardLimit=boardPage;window.scrollTo(0,0);render();if(!same)await loadSchools();}
 if(b.dataset.school)schoolDetail(b.dataset.school);
 if(b.dataset.day)dayDetail(b.dataset.day);
 if(b.dataset.event!==undefined){const item=state.events[Number(b.dataset.event)];if(item)showDetail(`<p class="eyebrow">학교 일정${state.demo?' · 데모':''}</p><h2 id="detail-title" tabindex="-1">${esc(item.EVENT_NM)}</h2><p>${pretty(item.AA_YMD)} · ${esc(item.SCHUL_NM)}</p><p>${esc(item.EVENT_CNTNT||'추가 설명이 없습니다.')}</p><button class="button" data-school="${esc(item.SD_SCHUL_CODE)}">학교 상세정보 보기${icon('next')}</button>`);}
 if(b.id==='timetable-load'){
  const target=$('#timetable-result'),date=$('#timetable-date').value.replaceAll('-','');if(!date){target.textContent='조회 날짜를 선택하세요.';return;}
  if(state.demo){target.innerHTML='<p>데모에서는 시간표를 제공하지 않습니다. NEIS 인증키 연결 후 실제 특수학교를 선택하세요.</p>';return;}
  const s=state.schools.find(s=>s.SD_SCHUL_CODE===b.dataset.code);b.disabled=true;target.textContent='시간표 조회 중…';
  try{const rows=await api('spsTimetable',{ATPT_OFCDC_SC_CODE:s.ATPT_OFCDC_SC_CODE,SD_SCHUL_CODE:s.SD_SCHUL_CODE,TI_FROM_YMD:date,TI_TO_YMD:date});target.innerHTML=rows.length?`<div class="table-wrap"><table><thead><tr><th>과정</th><th>학년·반</th><th>교시</th><th>수업내용</th><th>강의실</th></tr></thead><tbody>${rows.map(r=>`<tr><td>${esc(r.SCHUL_CRSE_SC_NM)}</td><td>${esc(r.GRADE)}학년 ${esc(r.CLASS_NM)}반</td><td>${esc(r.PERIO)}</td><td>${esc(r.ITRT_CNTNT)}</td><td>${esc(r.CLRM_NM||'—')}</td></tr>`).join('')}</tbody></table></div>`:'<p>해당 날짜에 공개된 시간표가 없습니다.</p>';}catch(error){target.textContent=error.message;}finally{b.disabled=false;}
 }
});
// 상세창 바깥(배경)을 누르면 닫는다. 본문 글자를 드래그하다 배경에서 손을 떼는 경우는 닫지 않도록 pointerdown 자리도 확인한다.
{const dlg=$('#detail');let down=null;dlg.addEventListener('pointerdown',e=>{down=e.target;});dlg.addEventListener('click',e=>{if(e.target===dlg&&down===dlg)dlg.close();});}
// --- 주소(URL 해시)로 화면 상태를 주고받는다: #view=map&office=K10&district=고성군&month=202610&type=중학교
// 즐겨찾기·공유 링크로 같은 화면이 바로 열리고, 화면·교육청·지역이 바뀔 때는 기록을 남겨 뒤로 가기로 돌아갈 수 있다(달·학교급은 기록 없이 바꿔 쓴다).
// 검색어·정렬·지도 상태는 넣지 않는다. 데모에서는 교육청·지역을 적지 않는다.
const monthKey=d=>ymd(d).slice(0,6),urlKeys=['view','office','district','month','type'];
const urlState=()=>({view:state.view,office:state.demo?'':state.loadedOffice,district:state.demo?'':state.loadedDistrict,month:monthKey(state.month),type:state.type});
function readUrl(){const p=new URLSearchParams(location.hash.slice(1)),m=p.get('month')||'';return {view:Object.hasOwn(viewText,p.get('view'))?p.get('view'):'overview',office:Object.hasOwn(offices,p.get('office'))?p.get('office'):'',district:(p.get('district')||'').trim(),month:/^\d{6}$/.test(m)&&+m.slice(4)>=1&&+m.slice(4)<=12?m:monthKey(now),type:types.includes(p.get('type'))?p.get('type'):'전체'};}
function hashOf(u){const p=new URLSearchParams();if(u.view!=='overview')p.set('view',u.view);if(u.office)p.set('office',u.office);if(u.district)p.set('district',u.district);if(u.month!==monthKey(now))p.set('month',u.month);if(u.type!=='전체')p.set('type',u.type);const s=p.toString();return s?'#'+s:'';}
function syncUrl(){const next=urlState(),cur=readUrl();if(urlKeys.every(k=>next[k]===cur[k]))return;const jump=state.allSchools.length>0&&['view','office','district'].some(k=>next[k]!==cur[k]);try{history[jump?'pushState':'replaceState'](null,'',hashOf(next)||location.pathname+location.search);}catch{}}
window.addEventListener('popstate',async()=>{
 if(state.loadingSchools)return;
 const u=readUrl(),month=new Date(+u.month.slice(0,4),+u.month.slice(4)-1,1),monthChanged=monthKey(month)!==monthKey(state.month);
 state.view=u.view;state.type=u.type;state.month=month;state.cardLimit=boardPage;
 if(!state.demo&&u.office&&u.office!==state.loadedOffice){scheduleController?.abort();state.revision++;busy(false);$('#office').value=u.office;state.loadedOffice=u.office;state.loadedDistrict=u.district;await loadSchools();return;}
 const district=state.allSchools.some(s=>districtOf(s)===u.district)?u.district:'';
 if(!state.demo&&u.office&&district!==state.loadedDistrict){await selectDistrict(district);return;}
 if(monthChanged&&(state.eventsLoaded||state.loadedDistrict||state.demo)){await loadEvents();return;}
 render();
});
const initialUrl=readUrl();
if(initialUrl.office)$('#office').value=initialUrl.office;
state.view=initialUrl.view;state.type=initialUrl.type;state.month=new Date(+initialUrl.month.slice(0,4),+initialUrl.month.slice(4)-1,1);
$('#today-label').textContent=now.toLocaleDateString('ko-KR',{year:'numeric',month:'long',day:'numeric',weekday:'short'});
state.demo=false;render();notice('NEIS 연결을 확인하고 있습니다.');
// 조회 범위 복원: 주소에 교육청이 있으면 주소의 지역(없으면 전체 지역)을, 아니면 지난번 저장값을 쓴다.
function restoreScope(){try{state.loadedOffice=$('#office').value;state.loadedDistrict=initialUrl.office?initialUrl.district:localStorage.getItem('district')||'';}catch{}}
function keyStatus(){$('#config-status').textContent=direct.key?'이 브라우저에 저장된 개인 인증키로 NEIS에서 직접 조회합니다.':direct.shared?'공용 인증키로 NEIS에서 직접 조회합니다. 개인 인증키를 입력하면 그 키를 우선 사용합니다.':'인증키를 입력하면 실제 학교 정보와 학사일정을 조회합니다. 인증키가 없으면 가상 학교와 일정이 표시됩니다.';}
async function serverStatus(){try{const r=await fetch('api/status',{cache:'no-store'});if(!r.ok||!(r.headers.get('content-type')||'').includes('json'))return null;return await r.json();}catch{return null;}}
$('#key-form').onsubmit=e=>{e.preventDefault();const key=$('#api-key').value.trim();if(!key)return;direct.key=key;try{localStorage.setItem('neisKey',key);}catch{}keyStatus();$('#config').close();restoreScope();loadSchools();};
$('#key-clear').onclick=()=>{direct.key='';$('#api-key').value='';try{localStorage.removeItem('neisKey');}catch{}keyStatus();if(!state.busy){if(activeKey())loadSchools();else startDemo();}};
serverStatus().then(data=>{
 if(data){alrimiStatus();$('#config-status').textContent=data.configured?'인증키가 설정되어 있습니다. 교육청과 지역을 선택해 조회하세요.':'현재 인증키가 설정되어 있지 않습니다.';if(data.configured){restoreScope();loadSchools();}else startDemo();return;}
 mode='direct';alrimiStatus();$('#key-form').hidden=false;$('#settings').querySelector('span').textContent='인증키 설정';$('#api-key').value=direct.key;keyStatus();
 if(activeKey()){restoreScope();loadSchools();}else{startDemo();$('#config').showModal();}
});
