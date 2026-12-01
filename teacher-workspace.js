export const LEVEL_LABELS={all:'Todas las evaluaciones',1:'1ero medio',2:'2do medio',3:'3ero medio',4:'4to medio',none:'Sin nivel asignado'};
export function levelsOf(exam){return [...new Set((Array.isArray(exam?.levels)?exam.levels:[]).map(Number).filter(n=>[1,2,3,4].includes(n)))].sort((a,b)=>a-b)}
export function matchesLevel(exam,level){const l=levelsOf(exam);return level==='all'||(level==='none'?!l.length:l.includes(Number(level)))}
export function prefsOf(raw={},integrityDefaults={}){
 const integer=(x,min,max,fallback)=>Number.isInteger(Number(x))&&x!==''&&x!=null&&Number(x)>=min&&Number(x)<=max?Number(x):fallback;
 return {duration_minutes:integer(raw.duration_minutes,1,300,60),exigencia:integer(raw.exigencia,1,99,60),resultado_inmediato:raw.resultado_inmediato!==false,shuffle_questions:raw.shuffle_questions===true,shuffle_options:raw.shuffle_options===true,integrity:Object.fromEntries(Object.entries(integrityDefaults).map(([k,v])=>[k,raw.integrity?.[k]??v]).map(([k,v])=>[k,v!==false])),density:raw.density==='standard'?'standard':'compact'};
}
export function summarizeAcross(records){
 const group=(map,key,entry)=>{const x=map.get(key)||{name:key,count:0,sum:0,passed:0};x.count++;x.sum+=entry.grade;x.passed+=entry.grade>=4?1:0;map.set(key,x)};
 const levels=new Map(),courses=new Map(),exams=new Map(),categories=new Map();let total=0,passed=0,count=0,excluded=0;
 for(const r of records){
  if(!Number.isFinite(r.grade)){excluded++;continue}
  total+=r.grade;count++;passed+=r.grade>=4?1:0;
  group(levels,r.level||'Sin nivel identificado',r);group(courses,r.course||'Sin curso',r);
  const e=exams.get(r.examId)||{name:r.examTitle,date:r.date,count:0,sum:0,passed:0};e.count++;e.sum+=r.grade;e.passed+=r.grade>=4?1:0;exams.set(r.examId,e);
  for(const d of r.dimensions||[])for(const g of d.groups||[]){if(!g.max)continue;const name=d.name+' · '+g.name,key=name.normalize('NFD').replace(/[\u0300-\u036f]/g,'').toLowerCase();const x=categories.get(key)||{name,earned:0,max:0,count:0};x.earned+=g.earned;x.max+=g.max;x.count++;categories.set(key,x)}
 }
 const finish=m=>[...m.values()].map(x=>({...x,mean:x.count?x.sum/x.count:null,approval:x.count?100*x.passed/x.count:null}));
 return {count,excluded,mean:count?total/count:null,approval:count?100*passed/count:null,levels:finish(levels).sort((a,b)=>a.name.localeCompare(b.name)),courses:finish(courses).sort((a,b)=>a.name.localeCompare(b.name)),exams:finish(exams).sort((a,b)=>String(a.date).localeCompare(String(b.date))),categories:[...categories.values()].map(x=>({...x,pct:100*x.earned/x.max})).sort((a,b)=>a.name.localeCompare(b.name))};
}
