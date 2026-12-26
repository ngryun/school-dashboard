import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import vm from 'node:vm';
import {inside,projector,ringsOf} from './scripts/build-zones.mjs';

// 브라우저 진입 코드를 제외하고 실제 조회·캐시·표시 함수를 실행한다.
// DOM은 입력/출력 경계만 대체하고 비동기 조회와 취소 순서는 그대로 검증한다.
const source=(await readFile(new URL('./public/app.js',import.meta.url),'utf8'))
 .replace(/^import .*;\n/gm,'').split('const initialUrl=readUrl();')[0];
const school={SD_SCHUL_CODE:'7800001',ATPT_OFCDC_SC_CODE:'K10',SCHUL_NM:'테스트초등학교',SCHUL_KND_SC_NM:'초등학교',ORG_RDNMA:'강원특별자치도 고성군 테스트로 1'};
function app(fetcher=async()=>({ok:true,json:async()=>({rows:[]})}),getItem=()=>null){
 const nodes=new Map();
 const node=key=>{if(!nodes.has(key))nodes.set(key,{value:'',textContent:'',innerHTML:'',hidden:false,dataset:{},classList:{toggle(){},add(){},remove(){}},addEventListener(){},setAttribute(){},focus(){},querySelector(){return null;},querySelectorAll(){return [];}});return nodes.get(key);};
 const context=vm.createContext({config:{},school,fetch:fetcher,AbortController,AbortSignal,URLSearchParams,URL,setTimeout,clearTimeout,Date,writes:[],localStorage:{getItem(){return null;},setItem(){}},window:{addEventListener(){},scrollTo(){}},location:{hash:'',pathname:'/'},document:{querySelector:node,querySelectorAll(){return [];},addEventListener(){}}});
 context.localStorage.getItem=getItem;
 const run=code=>vm.runInContext(code,context);
 run(source);
 run("render=()=>{};renderDistricts=()=>{};renderBasis=()=>{};loadAlrimi=async()=>{};store.get=async()=>null;store.set=(key,value)=>writes.push({key,value});state.demo=false;state.loadedDistrict='고성군';state.schools=[school];state.allSchools=[school];");
 return {run,nodes,state:run('state'),context};
}
const ok=rows=>({ok:true,json:async()=>({rows})});

test('도넛의 작은 학교급도 구분 틈 때문에 사라지지 않는다',()=>{
 const a=app();
 const html=a.run("donutChart([{t:'초등학교',cls:'elementary',n:999},{t:'특수학교',cls:'special',n:1}],1000)");
 const lengths=[...html.matchAll(/stroke-dasharray="([\d.]+) /g)].map(m=>Number(m[1]));
 assert.equal(lengths.length,2);
 assert.ok(lengths[1]>0&&lengths[1]<lengths[0]);
 assert.match(html,/특수학교 1개교 \(0\.1%\)/);
});

test('누적 막대의 전체 길이는 공통 최댓값, 각 학교급의 폭은 지역 합계를 기준으로 한다',()=>{
 const a=app();
 const html=a.run("stackedBar('고성군','학교',20,'개교',80,[['초등학교',15],['중학교',5]])");
 const widths=[...html.matchAll(/width="([\d.]+)%"/g)].map(m=>Number(m[1]));
 assert.deepEqual(widths,[25,75,25]);
 const empty=a.run("stackedBar('고성군','학생',0,'명',1,[['초등학교',0]])");
 assert.doesNotMatch(empty,/NaN|Infinity|<rect/);
});

test('새로고침은 일정과 학급의 메모리 캐시를 모두 갱신한다',async()=>{
 const calls=[];
 const a=app(async url=>{calls.push(url);return ok(url.startsWith('api/classInfo')?[{GRADE:'1',CLASS_NM:'1'},{GRADE:'2',CLASS_NM:'1'}]:[{...school,AA_YMD:'20261110',EVENT_NM:'새 일정'}]);});
 a.run("classCache.set(classKey(school),{total:99});eventCache.set(school.ATPT_OFCDC_SC_CODE+school.SD_SCHUL_CODE+ymd(state.month),[{EVENT_NM:'옛 일정'}]);");
 await a.run('loadEvents(true)');
 assert.equal(calls.length,2);
 assert.equal(a.run('classTotal(school)'),2);
 assert.equal(a.state.events[0].EVENT_NM,'새 일정');
 assert.equal(a.context.writes[0].value.schoolCodes,school.SD_SCHUL_CODE);
});

test('학교 구성이나 학년도가 바뀌면 이전 지역 저장본을 사용하지 않는다',async()=>{
 for(const change of ["schoolCodes:'폐교코드',academicYear:ay()", "schoolCodes:school.SD_SCHUL_CODE,academicYear:'2000'"]){
  let calls=0;const a=app(async()=>{calls++;return ok([]);});
  a.run(`store.get=async()=>({at:Date.now(),${change},events:[{EVENT_NM:'옛 일정'}],classes:[]});`);
  await a.run('loadEvents()');
  assert.equal(calls,2);assert.equal(a.state.events.length,0);
 }
});

test('같은 학교 구성과 학년도의 저장본은 API 호출 없이 복원한다',async()=>{
 const a=app(async()=>{throw new Error('저장본을 쓰면 호출하지 않아야 합니다.');});
 a.run("store.get=async()=>({at:Date.now(),schoolCodes:school.SD_SCHUL_CODE,academicYear:ay(),events:[{...school,EVENT_NM:'저장 일정'}],classes:[[classKey(school),{total:6}]]});");
 await a.run('loadEvents()');
 assert.equal(a.state.events[0].EVENT_NM,'저장 일정');assert.equal(a.run('classTotal(school)'),6);
});

test('일정 조회 실패를 학교 카드와 표에 0건으로 표시하지 않는다',async()=>{
 const a=app(async url=>url.startsWith('api/SchoolSchedule')?{ok:false,json:async()=>({error:'일시 오류'})}:ok([]));
 await a.run('loadEvents()');
 assert.equal(a.state.failures,1);assert.equal(a.state.failedSchools.has(school.SD_SCHUL_CODE),true);
 assert.match(a.run('schoolCard(school,new Map(),false)'),/일정 조회에 실패/);
 assert.match(a.run('schoolTable([school],false,()=>0,true)'),/조회 실패/);
 assert.equal(a.context.writes.length,0);
});

test('학급 조회가 실패한 묶음을 완료된 영구 캐시로 저장하지 않는다',async()=>{
 const a=app(async url=>{if(url.startsWith('api/classInfo'))throw new Error('학급 조회 실패');return ok([]);});
 await a.run('loadEvents()');assert.equal(a.context.writes.length,0);
});

test('조회 중단 뒤 늦게 도착한 응답은 결과와 캐시에 반영하지 않는다',async()=>{
 let resolve,started;const began=new Promise(r=>started=r);
 const a=app(async()=>{started();return new Promise(r=>resolve=r);});
 const pending=a.run('loadEvents()');await began;
 a.nodes.get('#cancel-load').onclick();resolve(ok([{EVENT_NM:'취소 뒤 도착'}]));await pending;
 assert.equal(a.state.busy,false);assert.equal(a.state.eventsLoaded,false);assert.equal(a.state.events.length,0);
 assert.equal(a.run('eventCache.size'),0);assert.equal(a.context.writes.length,0);
 assert.match(a.nodes.get('#notice').textContent,/중단/);
});

test('학사일정 미조회와 실패를 학교 상세창에서 구분한다',()=>{
 const a=app();a.run("showDetail=html=>{captured=html;};schoolDetail(school.SD_SCHUL_CODE);");
 assert.match(a.run('captured'),/아직 조회하지 않았습니다/);assert.match(a.run('captured'),/미확인/);
 a.run('state.eventsLoaded=true;state.failedSchools.add(school.SD_SCHUL_CODE);schoolDetail(school.SD_SCHUL_CODE);');
 assert.match(a.run('captured'),/이 학교의 일정 조회에 실패/);
});

test('공시 조회 이력은 교육청별로 분리한다',()=>{
 const a=app();a.run("alrimiTried.set('K10||02',0);");
 assert.equal(a.run('alrimiAttempted(school)'),true);
 assert.equal(a.run("alrimiAttempted({...school,ATPT_OFCDC_SC_CODE:'S10'})"),false);
});

test('학교 검색은 띄어쓰기와 영문 대소문자를 정규화한다',()=>{
 const a=app();a.state.query='테스트 초등학교';assert.equal(a.run('schools().length'),1);
 a.state.query='ABC';assert.equal(a.run("matchesQuery(['abc 학교'])"),true);
});


test('잘못된 공유 링크의 프로토타입 속성을 화면이나 교육청으로 사용하지 않는다',()=>{
 const a=app();a.context.location.hash='#view=constructor&office=__proto__';
 assert.equal(a.run('readUrl().view'),'overview');assert.equal(a.run('readUrl().office'),'');
});


test('일부 학교가 실패해도 성공한 다른 학교의 빈 일정을 실패로 표시하지 않는다',()=>{
 const a=app();a.state.failures=1;
 assert.doesNotMatch(a.run('eventTable([])'),/조회가 실패/);
 assert.match(a.run('eventTable([],true)'),/조회가 실패/);
});


test('학사일정은 토요휴업일만 제외하고 공휴일과 토요일 실제 행사를 유지한다',()=>{
 const a=app();
 a.state.events=['토요휴업일',' 토요 휴업일 ','한글날','토요 체험학습'].map(EVENT_NM=>({...school,AA_YMD:'20261107',EVENT_NM}));
 assert.deepEqual(Array.from(a.run('events()'),e=>e.EVENT_NM),['한글날','토요 체험학습']);
 a.run("showDetail=html=>{captured=html;};state.eventsLoaded=true;schoolDetail(school.SD_SCHUL_CODE);");
 assert.doesNotMatch(a.run('captured'),/토요휴업일|토요 휴업일/);
 assert.match(a.run('captured'),/한글날/);
 assert.equal(a.state.events.length,4); // 원본·기존 캐시의 일정 인덱스는 유지한다.
});

test('학생 증감은 폐교·통합된 학교의 기준 연도 학생 수를 그 시·군·구에만 더한다',()=>{
 const a=app();
 a.run(`const tr=(x,y)=>[{year:'2024',students:x,classes:1,teachers:1},{year:'2026',students:y,classes:1,teachers:1}];
  alrimiStats.set(school.SD_SCHUL_CODE,{students:80,trend:tr(100,80),more:{moveIn:5,moveOut:9}});
  alrimiGone.set('K10|S1',{name:'폐교초',addr:['강원특별자치도','고성군'],type:'초등학교',trend:[{year:'2024',students:20,classes:1,teachers:1}]});
  alrimiGone.set('K10|S2',{name:'다른군초',addr:['강원특별자치도','양양군'],type:'초등학교',trend:[{year:'2024',students:50,classes:1,teachers:1}]});
  alrimiGone.set('K10|S3',{name:'폐교중',addr:['강원특별자치도','고성군'],type:'중학교',trend:[{year:'2024',students:40,classes:1,teachers:1}]});
  state.loadedOffice='K10';`);
 const pick=code=>JSON.parse(a.run(`JSON.stringify(${code})`));
 assert.deepEqual(pick('changeOf([school])'),{base:'2024',latest:'2026',then:100,now:80,delta:-20,rate:-0.2});
 assert.equal(pick("changeOf([school],'고성군')").then,120);
 assert.equal(pick('changeOf([school],null)').then,170);
 assert.deepEqual(pick('moveOf([school])'),{moveIn:5,moveOut:9,net:-4,n:1});
 assert.equal(a.run('signedPct(-0.2)'),'−20.0%');assert.equal(a.run('signed(1200)'),'+1,200');
 // CSV의 음수 증감률은 숫자로 남기고, 수식처럼 보이는 글자만 막는다.
 assert.equal(a.run("csvCell('-20.0')"),'"-20.0"');assert.equal(a.run("csvCell('-1+2')"),'"\'-1+2"');assert.equal(a.run("csvCell('=A1')"),'"\'=A1"');
 // 이력이 한 해뿐이거나 없으면(중계 모드) 증감을 내지 않는다.
 a.run("alrimiStats.set(school.SD_SCHUL_CODE,{students:80,trend:[{year:'2026',students:80}]})");
 assert.equal(a.run('changeOf([school])'),null);assert.equal(a.run('moveOf([school])'),null);
});

test('통학구역 이름표와 기준일 표기를 읽기 좋게 바꾼다',()=>{
 const a=app();
 assert.equal(a.run("zoneLabel('거진초통학구역')"),'거진초 통학구역');
 assert.equal(a.run("zoneLabel('간성초광산초공동통학구역')"),'간성초광산초 공동통학구역');
 assert.equal(a.run("zoneLabel('두마초제한적공동(일방)통학구역')"),'두마초 제한적공동(일방)통학구역');
 assert.equal(a.run("zoneBase('2026-09-20')"),'2026.9.20');
 assert.equal(a.run("zoneSource({source:'한국교육시설안전원 초등학교통학구역',base:'2026-09-20'})"),'통학구역: 한국교육시설안전원 초등학교통학구역(2026.9.20 기준)');
});

test('왼쪽 메뉴는 화면 이름표(viewText)와 같은 화면을 같은 순서·같은 이름으로 가리킨다',async()=>{
 const html=await readFile(new URL('./public/index.html',import.meta.url),'utf8');
 const items=[...html.matchAll(/<button class="nav[^"]*" data-view="([^"]+)"><svg[^>]*><use href="#([^"]+)"\/><\/svg><span>([^<]+)<\/span>/g)].map(m=>({view:m[1],icon:m[2],label:m[3]}));
 const a=app();
 assert.equal(items.map(i=>i.view).join(),'overview,map,schools,calendar,districts,offices');
 assert.equal(items.map(i=>i.view).join(),a.run('Object.keys(viewText).join()'));
 for(const i of items){
  assert.equal(i.label,a.run(`viewText[${JSON.stringify(i.view)}][0]`));
  assert.ok(html.includes(`<symbol id="${i.icon}"`),`아이콘 심벌 ${i.icon}`);
  // 예전에 공유한 주소(#view=…)가 그대로 열려야 하므로 화면 id는 바꾸지 않는다.
  a.context.location.hash='#view='+i.view;assert.equal(a.run('readUrl().view'),i.view);
 }
 // 모양이 다른 메뉴 버튼을 놓치지 않았고, 마크업의 모든 data-view가 이름표에 있는 화면이다(없는 화면을 누르면 setHeading에서 멈춘다).
 assert.equal(items.length,(html.match(/class="nav[ "]/g)||[]).length);
 for(const [,v] of html.matchAll(/data-view="([^"]+)"/g))assert.ok(a.run(`Object.hasOwn(viewText,${JSON.stringify(v)})`),`viewText에 없는 화면 ${v}`);
 // 메뉴 묶음마다 보이는 라벨이 하나씩 있고 nav가 그 라벨을 가리킨다.
 const labels=[...html.matchAll(/<p class="nav-label" id="([^"]+)">/g)].map(m=>m[1]);
 const groups=[...html.matchAll(/<nav class="nav-group" aria-labelledby="([^"]+)">/g)].map(m=>m[1]);
 assert.equal(groups.join(),labels.join());assert.equal(groups.length,2);
 // Worker의 CSP(style-src 'self')에서는 인라인 style이 걸러진다.
 assert.doesNotMatch(html,/\sstyle=/);
});

test('학교 카드의 특수학교 과정별 막대는 두 줄에서 같은 눈금을 쓰고 0명은 비워 둔다',()=>{
 const a=app();
 const html=a.run("gradeBars({head:'학년별 학생 수',unit:'students',bars:[0,2,6,8,1,2,3,4].map((value,i)=>({label:'과정'+i,value,title:'과정'+i}))})");
 const rows=html.split('class="gbar-row"').slice(1);
 assert.equal(rows.length,2);
 const heights=rows.map(row=>[...row.matchAll(/<svg [^>]*height="([\d.]+)%"/g)].map(m=>Number(m[1])));
 assert.deepEqual(heights,[[0,25,75,100],[12.5,25,37.5,50]]);
 assert.match(html,/과정0 0명/);
});

test('학생 공시가 없는 학교 카드에는 학년별 학급 편성 수와 단위를 표시한다',()=>{
 const a=app();
 a.run("classCache.set(classKey(school),summarizeClasses([{GRADE:'1',CLASS_NM:'1'},{GRADE:'1',CLASS_NM:'2'},{GRADE:'2',CLASS_NM:'1'}]))");
 const html=a.run("schoolCard(school,new Map(),false)");
 assert.match(html,/학년별 학급 1학년 2학급, 2학년 1학급/);
});

test('월간 달력에서는 학교명을 줄이고 원래 일정 번호와 전체 이름을 유지한다',()=>{
 const a=app();
 a.state.events=['토요휴업일','졸업식','운동회','입학식','학부모 상담'].map(EVENT_NM=>({...school,AA_YMD:'20261207',EVENT_NM}));
 const html=a.run("calendarDay(new Date(2026,11,7),true,events())");
 assert.equal((html.match(/class="event"/g)||[]).length,3);
 assert.match(html,/data-event="1"/);
 assert.match(html,/<b>테스트초<\/b>/);
 assert.match(html,/aria-label="테스트초등학교 · 졸업식"/);
 assert.match(html,/12월 7일 일정 1건 더 보기/);
 assert.doesNotMatch(html,/토요휴업일/);
});

test('날짜별 일정 목록은 날짜를 한 번만 표시하고 같은 날의 필터 결과를 모두 연결한다',()=>{
 const a=app();
 a.state.events=['다른 일정','입학식','입학 안내 <1학년>'].map(EVENT_NM=>({...school,AA_YMD:'20261207',EVENT_NM}));
 a.state.query='입학';
 const html=a.run("scheduleList(new Map([['20261207',events()]]))");
 assert.equal((html.match(/<time /g)||[]).length,1);
 assert.match(html,/2건/);
 assert.match(html,/data-event="1"/);
 assert.match(html,/data-event="2"/);
 assert.match(html,/입학 안내 &lt;1학년&gt;/);
 assert.doesNotMatch(html,/다른 일정/);
});

test('지형 음영은 기본으로 끄고 직접 켠 경우에만 복원한다',()=>{
 for(const value of [null,'0','1','unknown']){
  const a=app(undefined,key=>key==='mapRelief'?value:null);
  assert.equal(a.state.mapRelief,value==='1');
  assert.ok(a.run('reliefToggle()').includes('aria-checked="'+(value==='1')+'"'));
  if(value!=='1')assert.equal(a.run('reliefMark()'),'');
 }
 assert.equal(app(undefined,()=>{throw Error('저장소 사용 불가');}).state.mapRelief,false);
});

test('한눈에 보기의 전체·지역 지도에서 학교 점을 벌려도 학교 코드와 원래 좌표를 유지한다',async()=>{
 const a=app();
 const geo=async name=>JSON.parse(await readFile(new URL('./public/geo/'+name+'.json',import.meta.url),'utf8'));
 const shape=await geo('K10'),points=await geo('schools-51');
 const land=ringsOf(shape.districts.find(d=>d.name==='고성군').land);
 const schools=[['간성초등학교','S100000718',272],['고성중학교','S100000715',238],['고성고등학교','S100000376',218],['대진중학교','S100000716',18],['대진고등학교','S100000390',17]];
 Object.assign(a.context,{shape,points,schools});
 a.context.window.Path2D=a.context.Path2D=class {constructor(d){this.rings=ringsOf(d);}};
 a.context.document.createElement=()=>({getContext:()=>({isPointInPath:(path,x,y)=>inside(path.rings,[x,y])})});
 a.run(`state.loadedOffice='K10';
  mapData={office:'K10',shape,points,boxes:new Map(shape.districts.map(d=>[d.name,pathBox(displayPath(d))]))};
  state.schools=schools.map(([name,code,students],i)=>{
   alrimiStats.set(String(i),{students,code});
   return {...school,SCHUL_NM:name,SD_SCHUL_CODE:String(i)};
  });`);
 const original=a.run('state.schools.map(mapPoint)');
 for(const district of ['고성군','']){
  a.state.loadedDistrict=district;
  const html=a.run('miniMapCard(state.schools,4)');
  const dots=Array.from(html.matchAll(/cx="([\d.]+)" cy="([\d.]+)" r="([\d.]+)" data-mini-school="(\d+)"><title>(\S+)/g),([,x,y,r,id,name])=>({x:+x,y:+y,r:+r,id:+id,name}));
  assert.deepEqual(dots.map(d=>d.id).sort(),[0,1,2,3,4]);
  for(const [i,d] of dots.entries()){
   assert.equal(d.name,schools[d.id][0]);
   if(district)assert.ok(inside(land,[d.x,d.y]));
   for(const b of dots.slice(i+1))assert.ok(Math.hypot(d.x-b.x,d.y-b.y)>d.r+b.r);
  }
  assert.equal(a.run('miniMapCard(state.schools,4)'),html);
 }
 assert.deepEqual(a.run('state.schools.map(mapPoint)'),original);
});

test('작은 지도에서 학교가 밀집하면 이동 거리를 제한하고 점 크기를 함께 조정한다',()=>{
 const a=app();
 const dots=Array.from({length:36},(_,i)=>({x:190+i%6,y:170+Math.floor(i/6),px:3,r:3.75}));
 a.context.dots=dots;
 a.run('spreadMapDots(dots,true)');
 assert.ok(dots[0].px>0&&dots[0].px<3);
 for(const [i,d] of dots.entries()){
  assert.equal(d.px,dots[0].px);
  assert.ok(Math.hypot(d.x-d.ox,d.y-d.oy)<=16.01);
  for(const b of dots.slice(i+1))assert.ok(Math.hypot(d.x-b.x,d.y-b.y)>d.px+b.px);
 }
});

test('작은 지도에서 섬에 빈자리가 없을 때만 원래 위치로 선을 잇는다',()=>{
 const a=app();
 const dot={x:18,y:10,ox:10,oy:10,px:3};
 a.context.dot=dot;
 a.run('keepMiniDotsOnLand([dot],(x,y)=>x<=10)');
 assert.ok(dot.x<=10&&!dot.link);
 Object.assign(dot,{x:18,y:10});
 a.run('keepMiniDotsOnLand([dot],(x,y)=>x===10&&y===10)');
 assert.ok(dot.link);
});

test('고성중·고성고와 이웃한 간성초는 화면 폭이 달라도 각 학교 점이 따로 보인다',()=>{
 const a=app();
 // 고성군 지도에 투영한 학교 위치와 학생 수에 따른 점 반지름(여백 포함).
 const schools=[[597.21,143.06,7.54],[597.10,142.82,7.39],[600.84,142.97,7.78]];
 for(const width of [330,960,1180]){
  const original=schools.map(([x,y,r])=>({x:x*width/327.37,y:y*width/327.37,r}));
  a.context.dots=structuredClone(original);
  a.run('spreadMapDots(dots)');
  const dots=a.context.dots;
  for(const [i,d] of dots.entries()){
   assert.ok(Math.hypot(d.x-original[i].x,d.y-original[i].y)<=d.r+2.01);
   for(const b of dots.slice(i+1))assert.ok(Math.hypot(d.x-b.x,d.y-b.y)>=d.r+b.r-.1);
  }
  assert.ok(dots[1].y<dots[0].y);
  assert.ok(dots[2].x>dots[0].x);
 }
});

test('좌표가 같은 세 학교도 분리하고 멀리 떨어진 점은 그대로 둔다',()=>{
 const a=app();
 const dots=[4,6,7].map(r=>({x:120,y:80,r}));
 dots.push({x:170,y:80,r:6});
 a.context.dots=dots;
 a.run('spreadMapDots(dots)');
 for(const [i,d] of dots.entries()){
  for(const b of dots.slice(i+1))assert.ok(Math.hypot(d.x-b.x,d.y-b.y)>=d.r+b.r-.1);
 }
 assert.deepEqual([dots[3].x,dots[3].y],[170,80]);
});

test('같은 위치의 학교 이름은 서로 떨어뜨리고 점과 조작 버튼을 피한다',()=>{
 const a=app();
 const html=a.run(`(()=>{
  const space=labelSpace(270,160),dot=[124,74,136,86];
  space.add(dot);
  space.add([204,2,268,110]);
  const schools=['가초','나중','다산고'].map(name=>({name,x:130,y:80,r:6,dot,cls:'map-school-label',size:13,stroke:3,w:26,h:11,dx:0,dy:0}));
  return placeMapLabels(space,schools,[]);
 })()`);
 const boxes=Array.from(html.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)"/g),([,x,y])=>[+x-26,+y-11,+x+26,+y+11]);
 assert.equal(boxes.length,3);
 assert.match(html,/class="map-leader"/);
 const occupied=[[124,74,136,86],[204,2,268,110]];
 for(const [l,t,r,b] of boxes){
  assert.ok(l>=2&&r<=268&&t>=2&&b<=158);
  assert.ok(occupied.every(([x,y,u,v])=>r<=x||b<=y||l>=u||t>=v));
  occupied.push([l,t,r,b]);
 }
});

test('빈자리가 없는 학교는 자리를 막은 이름표를 다른 빈자리로 옮기고 그 자리에 놓는다',()=>{
 const a=app();
 // 높이 24px 띠에서는 이름표가 점 바로 옆에만 들어간다. 큰 학교(가초)가 오른쪽 자리를 먼저 쓰면 작은 학교(나초)는 놓을 곳이 없다.
 // 가초 이름표를 가초 왼쪽 빈자리로 옮기면 나초가 그 자리에 들어간다.
 const html=a.run(`(()=>{
  const space=labelSpace(150,24);
  const schools=[['가초',60],['나초',115]].map(([name,x])=>({name,x,y:12,r:5,dot:[x-5,7,x+5,17],cls:'map-school-label',size:13,stroke:3,w:20,h:10,dx:0,dy:0}));
  for(const s of schools)space.add(s.dot);
  return placeMapLabels(space,schools,[]);
 })()`);
 const at=Object.fromEntries(Array.from(html.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g),([,x,y,name])=>[name,[+x,+y]]));
 assert.deepEqual(at,{가초:[32,12],나초:[87,12]});
 assert.doesNotMatch(html,/map-leader/);
});

test('치운 이름표를 옮길 빈자리가 없으면 그 이름표에도 자리를 만들어 준다',()=>{
 const a=app();
 // 높이 24px 띠에 세 학교가 나란히 있다. 가초·나초가 오른쪽 자리를 쓰면 다초는 놓을 곳이 없다.
 // 다초를 놓으려면 나초 이름표를 왼쪽으로, 그러려면 가초 이름표도 왼쪽으로 옮겨야 한다(두 단계).
 const html=a.run(`(()=>{
  const space=labelSpace(180,24);
  const schools=[['가초',52],['나초',107],['다초',162]].map(([name,x])=>({name,x,y:12,r:5,dot:[x-5,7,x+5,17],cls:'map-school-label',size:13,stroke:3,w:20,h:10,dx:0,dy:0}));
  for(const s of schools)space.add(s.dot);
  return placeMapLabels(space,schools,[]);
 })()`);
 const at=Object.fromEntries(Array.from(html.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g),([,x,y,name])=>[name,[+x,+y]]));
 assert.deepEqual(at,{가초:[24,12],나초:[79,12],다초:[134,12]});
 assert.doesNotMatch(html,/map-leader/);
});

test('이름표 두 개가 막고 있어도 둘 다 옮길 수 있으면 자리를 만들어 준다',()=>{
 const a=app();
 // 먼저 놓인 나초·다초 이름표(점 오른쪽, 위아래 두 줄)가 가고의 하나뿐인 자리(점 왼쪽)를 함께 막는다.
 // 두 이름표를 각자 점 왼쪽 빈자리로 옮기면 가고가 들어간다.
 const html=a.run(`(()=>{
  const space=labelSpace(180,44);
  const schools=[['나초',60,12,20],['다초',60,32,20],['가고',150,22,30]].map(([name,x,y,w])=>({name,x,y,r:5,dot:[x-5,y-5,x+5,y+5],cls:'map-school-label',size:13,stroke:3,w,h:10,dx:0,dy:0}));
  for(const s of schools)space.add(s.dot);
  return placeMapLabels(space,schools,[]);
 })()`);
 const at=Object.fromEntries(Array.from(html.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g),([,x,y,name])=>[name,[+x,+y]]));
 assert.deepEqual(at,{나초:[32,12],다초:[32,32],가고:[112,22]});
});

test('자리를 만들어 주려면 이미 붙은 이름이 빠져야 할 때는 처음 배치를 유지한다',()=>{
 const a=app();
 // 큰 학교(가고)는 오른쪽 한 자리뿐이고, 작은 두 학교(나초·다초)는 그 자리와 겹치는 왼쪽 자리뿐이다.
 // 가고 이름표를 치우면 작은 두 학교가 놓이지만 가고를 옮길 곳이 없으므로 되돌린다.
 const place=order=>Array.from(a.run(`(()=>{
  const space=labelSpace(130,44);
  const all={가고:[20,22,30],나초:[95,12,20],다초:[95,32,20]};
  const schools=${JSON.stringify(order)}.map(name=>{const [x,y,w]=all[name];return {name,x,y,r:5,dot:[x-5,y-5,x+5,y+5],cls:'map-school-label',size:13,stroke:3,w,h:10,dx:0,dy:0};});
  for(const s of schools)space.add(s.dot);
  return placeMapLabels(space,schools,[]);
 })()`).matchAll(/<text [^>]*>([^<]+)</g),m=>m[1]);
 assert.deepEqual(place(['가고','나초','다초']),['가고']);
 // 같은 학교들을 작은 학교부터 주면 두 곳이 놓인다(위에서 가고를 치우면 실제로 더 많이 놓인다는 확인).
 assert.deepEqual(place(['나초','다초','가고']),['나초','다초']);
});

test('고성군 지도(1024px 화면)에서는 21개교 이름이 서로 겹치지 않고 모두 놓인다',()=>{
 const a=app();
 // 1024px 화면(지도 754×660px)의 고성군 지도에서 잰 값이다. 학교는 [이름, x, y, 점 반지름+여백, 이름표 반폭], 다른 지역 학교 점은 [x, y, 반지름].
 // 학생 수 순서로만 놓으면 동광산업과학고·동광중·도학초 이름표에 둘러싸인 동광초가 빠진다.
 const schools=[['간성초',450.36,361.28,7.78,20.41],['고성중',442.18,361.48,7.54,20.41],['고성고',441.93,360.94,7.39,20.41],['동광산업과학고',521.46,463.93,6.61,42.28],['천진초',535.64,510.26,6.48,20.41],['아야진초',528.15,490.29,6,25.87],['인흥초',529.73,535.53,5.94,20.41],['공현진초',487.13,390.9,5.77,25.87],['거진초',426.06,286.55,5.71,20.41],['동광중',521.68,464.36,5.64,20.41],['거진중',429.29,275.84,5.6,20.41],['도학초',481.58,491.48,5.54,20.41],['동광초',522.97,471.31,5.54,20.41],['죽왕초',502.28,420.09,5.54,20.41],['광산초',395.27,364.84,5.49,20.41],['거진고',431.31,283.6,5.46,20.41],['대진초',405.39,214.31,5.46,20.41],['오호초',510.55,440.94,5.38,20.41],['거성초',438.84,269.42,5.19,20.41],['대진중',414.16,229.45,5.05,20.41],['대진고',414.99,229.3,5.02,20.41]];
 const others=[[546.91,581.49,9.79],[555.07,591.75,9.69],[561.52,549.59,9.59],[564.94,595.38,9.45],[552.48,576.78,9.39],[546.1,583.11,9.34],[556.26,572.56,9.3],[551.82,599.28,9.26],[563.18,572.25,9.17],[552.32,576.35,8.87],[575.67,595.11,7.94],[562.8,568.19,7.84],[544.99,581.31,7.14],[559.56,578,6.92],[569.29,559.6,6.54],[539.47,556.87,6.47],[575.45,586.11,6.27],[580.86,613.05,5.92],[195.66,543.69,5.78],[533.09,593.14,5.72],[519.43,625.69,5.68],[313.71,586.99,5.68],[243.32,654.14,5.54],[579.73,642.56,5.47],[581.4,643.34,5.38],[8,643.84,5.28],[33.43,579.37,5.24],[555.11,660.95,5.24],[196.61,555.18,5.17],[196.2,616.95,5.1],[35.1,595.83,5.05],[126.73,470.18,4.96],[124.84,477.41,4.87],[27.75,602.14,4.73]];
 const control=[706,6,748,124],h=10.75;
 a.context.fixture={schools,others,control,h};
 // drawMapLabels와 같은 순서: 조작 버튼·다른 지역 점을 예약하고, 겹친 점을 벌린 뒤 이름표를 놓는다.
 const html=a.run(`(()=>{
  const space=labelSpace(754,660.48);
  space.add(fixture.control);
  for(const [x,y,r] of fixture.others)space.add([x-r,y-r,x+r,y+r]);
  const schools=fixture.schools.map(([name,x,y,r,w])=>({name,x,y,r,cls:'map-school-label',size:13,stroke:3,w,h:fixture.h,dx:0,dy:0}));
  spreadMapDots(schools);
  for(const s of schools){
   s.shifted=s.x!==s.ox||s.y!==s.oy;
   s.dot=[s.x-s.r,s.y-s.r,s.x+s.r,s.y+s.r];
   space.add(s.dot);
  }
  return placeMapLabels(space,schools,[]);
 })()`);
 const half=new Map(schools.map(([name,,,,w])=>[name,w]));
 const placed=Array.from(html.matchAll(/<text [^>]*x="([\d.]+)" y="([\d.]+)"[^>]*>([^<]+)</g),([,x,y,name])=>({name,box:[+x-half.get(name),+y-h,+x+half.get(name),+y+h]}));
 assert.deepEqual(placed.map(p=>p.name).sort(),schools.map(([name])=>name).sort());
 const occupied=[control];
 for(const {name,box:[l,t,r,b]} of placed){
  // 이름표 좌표는 소수 첫째 자리까지 적으므로 그만큼의 오차를 허용한다.
  assert.ok(occupied.every(([x,y,u,v])=>r<=x+.1||b<=y+.1||l>=u-.1||t>=v-.1),name+' 이름표가 다른 이름표와 겹친다');
  occupied.push([l,t,r,b]);
 }
 // 지시선은 60px(가장 먼 연결 거리)을 넘지 않는다.
 for(const [,x1,y1,x2,y2] of html.matchAll(/<line class="map-leader" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g))assert.ok(Math.hypot(x2-x1,y2-y1)<=60.1);
});

test('고성군은 행정구역 원본을 유지하고 지도에서만 연안 바다를 제외한다',async()=>{
 const shape=JSON.parse(await readFile(new URL('./public/geo/K10.json',import.meta.url),'utf8'));
 const coast=shape.districts.find(d=>d.name==='고성군'),xy=projector(shape);
 const original=ringsOf(coast.d),land=ringsOf(coast.land);
 for(const pt of [[128.574,38.256],[128.543,38.322]]){
  assert.ok(inside(original,xy(pt)));
  assert.ok(!inside(land,xy(pt)));
 }
 for(const pt of [[128.55,38.256],[128.51,38.322],[128.41,38.35]])assert.ok(inside(land,xy(pt)));
 const a=app();
 a.context.shape=shape;
 assert.equal(a.run("displayPath(shape.districts.find(d=>d.name==='고성군'))"),coast.land);
 assert.equal(a.run("displayPath({d:'original'})"),'original');
 assert.equal(a.run("coastLayers({districts:[{d:'original'}]},'map-coast','layers')"),'layers');
});

test('고성군 통학구역은 인접 경계선 목록 없이도 일반·공동 구역의 전체 경로를 그린다',async()=>{
 const a=app();
 const geo=async file=>JSON.parse(await readFile(new URL('./public/geo/'+file,import.meta.url),'utf8'));
 const {zones,base}=await geo('K10-zones.json'),district=zones.고성군;
 a.context.shape=await geo('K10.json');
 a.context.townFile=await geo('K10-towns.json');
 a.context.zoneFile={zones:{고성군:district},base};
 a.run(`state.loadedOffice='K10';state.mapZones=true;
  mapData={office:'K10',shape,points:{},boxes:new Map(shape.districts.map(d=>[d.name,pathBox(displayPath(d))]))};
  mapTowns.set('K10',townFile);
  mapZoneFiles.set('K10',zoneFile);`);
 const html=a.run('schoolMap()');
 assert.match(html,/clip-path="url\(#map-coast\)"[\s\S]*class="map-zones"/);
 assert.doesNotMatch(html,/class="map-town"/);
 assert.ok(a.run("['거진읍','간성읍'].every(name=>mapLabels.towns.some(t=>t.name===name))"));
 assert.ok(html.includes(`class="map-focus" d="${a.context.shape.districts.find(d=>d.name==='고성군').land}"`));
 const paths=[...html.matchAll(/<path class="map-zone( is-shared)?" d="([^"]+)" fill-rule="evenodd" data-map-zone="(\d+)"/g)];
 assert.equal(paths.length,district.length);
 assert.ok(district.some(z=>z.g)&&district.some(z=>!z.g));
 for(const [i,[,shared,d,index]] of paths.entries()){
  assert.equal(+index,i);
  assert.equal(Boolean(shared),Boolean(district[i].g));
  assert.equal(d,district[i].d);
  assert.match(d,/Z$/);
 }
 assert.match(a.run("mapTip({dataset:{mapDistrict:'고성군'}})"),/통학구역이 표시되지 않습니다/);
 const off=a.run("state.mapZones=false;schoolMap()");
 assert.doesNotMatch(off,/data-map-zone=|zone-legend/);
 assert.match(off,/class="map-town"/);
 assert.doesNotMatch(a.run("mapTip({dataset:{mapDistrict:'고성군'}})"),/통학구역/);
 assert.match(a.run("state.mapZones=true;mapZoneFiles.set('K10',{zones:{}});schoolMap()"),/class="map-town"/);
});

test('비교표의 모든 지표는 머리글과 값이 같은 묶음으로 전환된다',()=>{
 const a=app();
 const groups=html=>Array.from(html.matchAll(/data-group="([^"]+)"/g),m=>m[1]);
 for(const [cols,sort] of [['compareCols','compare-sort'],['officeCols','office-sort']]){
  const heads=a.run(`sortHeads(${cols},'net','${sort}',60).join('')`);
  const cells=a.run(`metricCells(${cols},Object.fromEntries(${cols}.map(([key])=>[key,key])))`);
  assert.equal(groups(heads).length,a.run(cols+'.length')-1);
  assert.deepEqual(groups(heads),groups(cells));
  assert.deepEqual([...new Set(groups(cells))],['size','staff','entry','flow']);
  assert.match(cells,/data-group="flow">net<\/td>$/);
 }
});

test('지역 비교표의 지역명과 학교 보기 링크는 첫 열에 함께 있고 마지막 열은 순전입이다',()=>{
 const a=app();
 const table=a.run('compareView()').split('<table class="office-table compare-table">')[1].split('</table>')[0];
 const row=table.split('<tbody>')[1].split('</tr>')[0];
 assert.match(row.split('</td>')[0],/data-go="overview".*data-go="schools"/s);
 assert.equal((row.match(/<td\b/g)||[]).length,a.run('compareCols.length'));
 assert.match(row,/data-group="flow">[^<]*<\/td>\s*$/);
});

test('초등 입학 예정 카드는 입학생 현황 공시가 있을 때만 적령·유예·조기 입학 구성을 덧붙인다',()=>{
 const a=app();
 // 2025년 12월 말 0~7세 인구: 2026년 입학 나이(6세) 21명 → 2032년 입학 나이(0세) 14명.
 a.run("cohortData={baseYear:2025,lastYear:2032,byOffice:{K10:{districts:{'고성군':[14,15,16,17,18,19,21,22]},total:[14,15,16,17,18,19,21,22],regrouped:[]}},nation:[14,15,16,17,18,19,21,22]};");
 const card=entrants=>{a.run(`alrimiStats.set(school.SD_SCHUL_CODE,{year:'2026',grades:[{label:'1학년',students:20}],more:${JSON.stringify({entrants})}})`);return a.run('cohortCard(state.schools)');};
 const html=card({year:'2026',onAge:19,late:1,early:0});
 assert.match(html,/<dt>올해 초1 재학<\/dt><dd><b>20<\/b>명 · 같은 나이 주민등록 인구의 95\.2%<\/dd>/);
 assert.match(html,/<dt>올해 입학생<\/dt><dd title="[^"]*입학생 20명 중 적령 19명, 유예 및 과령 1명, 조기 입학 0명">적령 <b>95\.0<\/b>% · 유예·과령 <b>1<\/b>명 · 조기 <b>0<\/b>명<\/dd>/);
 assert.match(html,/입학생 현황 공시로/);
 // 입학생 공시가 다른 해이면 그 연도를 적는다.
 assert.match(card({year:'2025',onAge:20,late:0,early:0}),/<dt>2025년 입학생<\/dt>/);
 // 공시가 없거나(중계 모드·예전 스냅숏) 입학생이 0명이면 줄과 설명을 모두 뺀다.
 for(const entrants of [null,{year:'2026',onAge:0,late:0,early:0}]){
  const plain=card(entrants);
  assert.doesNotMatch(plain,/입학생<\/dt>|입학생 현황/);
  assert.match(plain,/<dt>올해 초1 재학<\/dt>/);
 }
});

test('비교과 교사 배치는 자격종별 교원 공시가 있는 초·중·고만 세고, 학교급별 수를 툴팁에 남기며 배치 비율로 정렬한다',()=>{
 const a=app();
 const json=code=>JSON.parse(a.run(`JSON.stringify(${code})`));
 // 스냅숏의 more 10~13칸(보건·영양·전문상담·사서)은 64 공시 연도가 있을 때만 읽는다.
 const extras=more=>json(`snapshotExtras(${JSON.stringify({more})},{SCHUL_CODE:'A'}).more.nonSubject`);
 assert.deepEqual(extras({years:{'64':'2026'},schools:{A:[0,0,null,null,null,null,null,null,null,null,1,0,2,null]}}),{year:'2026',counts:[1,0,2,0]});
 assert.equal(extras({years:{'10':'2026'},schools:{A:[0,0,null,null,null,null,null]}}),null);
 const mk=(code,kind,town)=>({SD_SCHUL_CODE:code,ATPT_OFCDC_SC_CODE:'K10',SCHUL_NM:code,SCHUL_KND_SC_NM:kind,ORG_RDNMA:`강원특별자치도 ${town} 테스트로 1`});
 const schools=[mk('E1','초등학교','고성군'),mk('E2','초등학교','고성군'),mk('M1','중학교','고성군'),mk('S1','특수학교','고성군'),mk('X1','중학교','고성군'),mk('E3','초등학교','속초시')];
 a.run(`state.allSchools=${JSON.stringify(schools)};state.schools=state.allSchools;`);
 const set=(code,counts)=>a.run(`alrimiStats.set('${code}',{year:'2026',students:100,classes:5,teachers:10,grades:[],more:{nonSubject:{year:'2026',counts:${JSON.stringify(counts)}}}})`);
 set('E1',[1,1,0,0]);set('E2',[0,2,0,0]);set('M1',[1,0,1,1]);set('S1',[1,1,1,1]);set('E3',[1,1,1,0]);
 // X1은 공시가 없고(부설 방송통신중 등) S1은 특수학교라 대상에서 빠진다.
 const card=()=>a.run('compareView()').split('<table class="office-table staffing-table">')[1].split('</table>')[0];
 const html=card(),[head,body]=html.split('<tbody>'),foot=html.split('<tfoot>')[1];
 assert.deepEqual([...foot.matchAll(/\d+\/\d+개교/g)].map(m=>m[0]),['3/4개교','3/4개교','2/4개교','1/4개교']);
 assert.match(body,/title="초 1\/2 · 중 1\/1">2\/3개교<\/small>/);
 // 이 표의 머리글·칸은 비교표의 지표 묶음 전환(data-group)에 걸리지 않는다.
 assert.doesNotMatch(html,/data-group/);
 assert.match(head,/data-staffing-sort="nurse"/);
 const order=()=>[...card().split('<tbody>')[1].split('</tbody>')[0].matchAll(/data-district="([^"]+)"/g)].map(m=>m[1]);
 assert.deepEqual(order(),['고성군','속초시']);
 a.run("state.staffingSort='librarian'");
 assert.deepEqual(order(),['고성군','속초시']);
 a.run("state.staffingSort='counselor'");
 assert.deepEqual(order(),['속초시','고성군']);
 // CSV 열: 대상 학교 수와 역할별 배치 학교 수·비율.
 assert.deepEqual(json('staffingCsv({n:4,has:[3,3,2,1]})'),[4,3,'75.0',3,'75.0',2,'50.0',1,'25.0']);
 assert.deepEqual(json('staffingCsv(null)'),Array(9).fill(''));
 assert.equal(json('staffingCsvHead.length'),9);
 // 공시가 하나도 없으면(데모·중계 모드) 카드를 그리지 않는다.
 a.run('alrimiStats.clear()');
 assert.doesNotMatch(a.run('compareView()'),/비교과 교사 배치/);
});

test('시도 비교의 비교과 교사 배치는 학교급별 요약을 시도와 전국으로 더한다',()=>{
 const a=app();
 const json=code=>JSON.parse(a.run(`JSON.stringify(${code})`));
 const kind=(schools,staffing)=>({schools,students:schools*50,classes:schools*3,teachers:schools*5,...(staffing?{staffing}:{})});
 const summary={years:['2026'],historyYears:[],sidos:{'51':{'02':kind(3,{year:'2026',schools:3,has:[2,3,1,0]}),'03':kind(2,{year:'2026',schools:2,has:[1,0,1,1]}),'05':kind(1)},'52':{'04':kind(4,{year:'2025',schools:4,has:[4,2,3,2]})}}};
 a.run(`officeSummary=officeRows(${JSON.stringify(summary)},{'강원특별자치도':{code:'51'},'전북특별자치도':{code:'52'}})`);
 const k10=json("officeSummary.rows.find(r=>r.code==='K10').staffing");
 assert.deepEqual(k10,{n:5,has:[3,3,2,1],kinds:{'초등학교':{n:3,has:[2,3,1,0]},'중학교':{n:2,has:[1,0,1,1]}},years:['2026']});
 const nation=json('officeSummary.nation.staffing');
 assert.equal(nation.n,9);
 assert.deepEqual(nation.has,[7,5,5,3]);
 assert.deepEqual(nation.years,['2025','2026']);
 const view=a.run('officesView()');
 assert.match(view,/2025·2026 공시 · 초·중·고 9개교/);
 assert.match(view.split('<table class="office-table staffing-table">')[1].split('<tfoot>')[1],/7\/9개교/);
});

test('학교 상세창은 비교과 교사를 자격 기준(기간제 포함)으로 보여 주고 공시가 없으면 줄을 뺀다',()=>{
 const a=app();
 const html=a.run("nonSubjectMarkup({more:{nonSubject:{year:'2026',counts:[1,0,2,0]}}})");
 assert.match(html,/2026 자격종별 공시 · 기간제 포함/);
 assert.match(html,/보건교사 <b>1<\/b>.*영양교사 <b>0<\/b>.*전문상담교사 <b>2<\/b>.*사서교사 <b>0<\/b>/s);
 assert.equal(a.run("nonSubjectMarkup({more:{nonSubject:null}})"),'');
 assert.equal(a.run('nonSubjectMarkup({})'),'');
});
