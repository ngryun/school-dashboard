import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mergeHistory, mergeMore, replaceMore, triple} from './scripts/fetch-alrimi.mjs';
import {summarize} from './scripts/alrimi-summary.mjs';

const row=(code,s,c,t,extra={})=>({SCHUL_CODE:code,SCHUL_NM:code+'학교',ADRCD_NM:'강원특별자치도 고성군',COL_S_SUM:s,COL_C_SUM:c,TEACH_CNT:t,...extra});

test('공시 이력은 이전 파일의 연도를 지우지 않고 새 연도를 덧붙인다',()=>{
 // 2026년 실행: OpenAPI가 주는 최근 3년(2024~2026)
 const first=mergeHistory(null,{'2024':[row('A',10,2,3),row('B',30,3,4)],'2025':[row('A',9,2,3),row('B',28,3,4)],'2026':[row('A',8,2,3)]},'2026');
 assert.deepEqual(first.years,['2024','2025','2026']);
 assert.deepEqual(first.schools.A,[[10,2,3],[9,2,3],[8,2,3]]);
 assert.deepEqual(first.schools.B,[[30,3,4],[28,3,4],null]);
 assert.deepEqual(first.gone,{B:['B학교','강원특별자치도 고성군']});
 // 2027년 실행: 2024년은 더 받을 수 없지만 이력에 남아 있어야 한다. 같은 연도는 새로 받은 값이 이긴다.
 const next=mergeHistory(first,{'2025':[row('A',9,2,3)],'2026':[row('A',7,2,3)],'2027':[row('A',6,1,2),row('C',5,1,1)]},'2027');
 assert.deepEqual(next.years,['2024','2025','2026','2027']);
 assert.deepEqual(next.schools.A,[[10,2,3],[9,2,3],[7,2,3],[6,1,2]]);
 assert.deepEqual(next.schools.B,[[30,3,4],[28,3,4],null,null]);
 assert.deepEqual(next.schools.C,[null,null,null,[5,1,1]]);
 assert.deepEqual(Object.keys(next.gone),['B']);
});

test('특수학교 총계 열과 추가 항목(전입·전출, 성별, 직원)을 학교코드로 묶는다',()=>{
 assert.deepEqual(triple({COL_SUM_S4:136,COL_SUM_C4:30,TEACH_CNT:40}),[136,30,40]);
 const more=mergeMore({'10':[{SCHUL_CODE:'A',MVIN_SUM:5,MVT_SUM:10}],'63':[{SCHUL_CODE:'A',COL_MSUM:29,COL_WSUM:23},{SCHUL_CODE:'S',COL_MSUM4:100,COL_WSUM4:36}],'68':[{SCHUL_CODE:'A',SUM_1:4,SUM_2:0,SUM_3:9}]});
 assert.deepEqual(more.A,[5,10,29,23,4,0,9]);
 assert.deepEqual(more.S,[null,null,100,36,null,null,null]);
 // 51 입학생 현황(초등): 합계 열(SU…_BOY_FGR)은 남녀 합계다. 입학생이 없는 학교는 0으로 남긴다.
 const entrants=mergeMore({'10':[{SCHUL_CODE:'E',MVIN_SUM:1,MVT_SUM:2}],'51':[{SCHUL_CODE:'E',BEAGE_BOY_FGR:19,SUBEAGE_BOY_FGR:36,SUHEST_AWA_LTAGE_BOY_FGR:1,SUELPD_ETRC_BOY_FGR:0,TOT_SUM:37},{SCHUL_CODE:'Z',SUBEAGE_BOY_FGR:0,SUHEST_AWA_LTAGE_BOY_FGR:0,SUELPD_ETRC_BOY_FGR:0}]});
 assert.deepEqual(entrants.E,[1,2,null,null,null,null,null,36,1,0]);
 assert.deepEqual(entrants.Z,[null,null,null,null,null,null,null,0,0,0]);
 // 64 자격종별 교원: 보건(COL_9)·영양(COL_10)·전문상담(COL_6)·사서(COL_7)교사를 10~13칸에. 51이 없는 학교급은 7~9칸이 null이다.
 const staffing=mergeMore({'10':[{SCHUL_CODE:'M',MVIN_SUM:3,MVT_SUM:4}],'64':[{SCHUL_CODE:'M',COL_9:2,COL_10:0,COL_6:1,COL_7:0,COL_4:19}]});
 assert.deepEqual(staffing.M,[3,4,null,null,null,null,null,null,null,null,2,0,1,0]);
});

test('항목만 더하기(--only)는 그 항목 칸만 비우고 새로 채우며 다른 칸과 연도는 그대로 둔다',()=>{
 const more={years:{'10':'2026','64':'2025'},schools:{A:[5,10,null,null,null,null,null,null,null,null,1,1,0,0],B:[1,2,null,null,null,null,null]}};
 const next=replaceMore(more,{'64':[{SCHUL_CODE:'B',COL_9:1,COL_10:1,COL_6:0,COL_7:1}]},{'64':'2026'});
 assert.deepEqual(next.years,{'10':'2026','64':'2026'});
 assert.deepEqual(next.schools.A,[5,10,null,null,null,null,null]);
 assert.deepEqual(next.schools.B,[1,2,null,null,null,null,null,null,null,null,1,1,0,1]);
 // 원래 객체는 바꾸지 않는다.
 assert.deepEqual(more.schools.A.length,14);
 // 응답이 없으면 그 항목 연도를 지운다.
 assert.deepEqual(replaceMore(more,{'64':[]},{}).years,{'10':'2026'});
});

test('요약은 연도별 합계에 그해 학생이 있던 폐교도 넣고 전입·전출·성별 합계를 낸다',()=>{
 const data={year:'2026',students:[row('A',8,2,3,{COL_S1:1})],history:{years:['2024','2026'],schools:{A:[[10,2,3],[8,2,3]],B:[[30,3,4],null],Z:[[0,0,0],[0,0,0]]}},more:{years:{'10':'2026','63':'2026'},schools:{A:[5,10,4,4,null,null,null]}}};
 const s=summarize(data,'02');
 assert.deepEqual(s.trend,{'2024':{schools:2,students:40,classes:5,teachers:7},'2026':{schools:1,students:8,classes:2,teachers:3}});
 assert.equal(s.moveIn,5);assert.equal(s.moveOut,10);assert.equal(s.male,4);assert.equal(s.small,1);
 // 이력·추가 항목이 없는 예전 파일도 그대로 요약된다.
 assert.equal(summarize({year:'2026',students:[row('A',8,2,3)]},'05').trend,undefined);
});

test('교원 배치 요약은 학생이 있는 초·중·고 가운데 자격종별 교원이 공시된 학교만 센다',()=>{
 const pad=(...v)=>[null,null,null,null,null,null,null,null,null,null,...v];
 const data={year:'2026',students:[row('A',80,4,8),row('B',30,3,5),row('C',0,0,1),row('D',12,2,3)],more:{years:{'64':'2026'},schools:{A:pad(1,1,1,0),B:pad(0,1,0,0),C:pad(1,1,1,1),D:[1,1,null,null,null,null,null]}}};
 // C는 학생이 없어 빼고, D는 64 칸이 없어 뺀다.
 assert.deepEqual(summarize(data,'03').staffing,{year:'2026',schools:2,has:[1,2,1,0]});
 assert.equal(summarize(data,'05').staffing,undefined);
 assert.equal(summarize({...data,more:{years:{},schools:data.more.schools}},'03').staffing,undefined);
});
