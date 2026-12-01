// Word OOXML: leer las celdas en orden de fila, nunca mezclar columnas por coordenadas.
const NS='http://schemas.openxmlformats.org/wordprocessingml/2006/main';
const kids=(n,name)=>Array.from(n.children||[]).filter(x=>x.localName===name&&x.namespaceURI===NS);
function paragraphText(p){
 const out=[];
 function walk(node){
  if(node.namespaceURI===NS){
   if(node.localName==='del'||node.localName==='moveFrom'||node.localName==='drawing'||node.localName==='pict')return;
   if(node.localName==='t'){out.push(node.textContent);return}
   if(node.localName==='tab'){out.push(' ');return}
   if(node.localName==='br'||node.localName==='cr'){out.push('\n');return}
  }
  for(const child of node.children||[])walk(child);
 }
 walk(p);return out.join('');
}
export function docxBlocks(xml){
 const doc=new DOMParser().parseFromString(xml,'application/xml');
 if(doc.getElementsByTagName('parsererror').length)throw Error('No fue posible interpretar el contenido del Word.');
 const body=doc.getElementsByTagNameNS(NS,'body')[0];if(!body)throw Error('El documento no contiene texto Word compatible.');
 const blocks=[];
 function walk(parent,kind){
  let lines=[];
  const flush=()=>{if(lines.length){blocks.push({kind,lines});lines=[]}};
  for(const el of parent.children||[]){
   if(el.namespaceURI!==NS)continue;
   if(el.localName==='p')lines.push(paragraphText(el));
   else if(el.localName==='tbl'){flush();for(const row of kids(el,'tr'))for(const cell of kids(row,'tc'))walk(cell,'cell')}
   else if(el.localName==='sdt'){flush();for(const inner of kids(el,'sdtContent'))walk(inner,kind)}
  }
  flush();
 }
 walk(body,'paragraph');return blocks;
}
export function parseDocxBlocks(blocks,parseText){
 const questions=[],warnings=[];let discarded=0;
 const qre=/^(?:(?:pregunta|[íi]tem)\s*)?(\d{1,3})\s*[.)\-:]\s*(.*)$/i;
 const ore=/^\(?([A-J])\s*[.)\-:]\s*(.*)$/i;
 const boundary=/^(?:texto|lectura|fragmento|fuente|documento)\s+(?:\d+|[IVX]+)\s*[:.\-–—]/i;
 const keyHeading=/^(?:pauta(?: de (?:corrección|respuestas))?|clave de respuestas|respuestas correctas|solucionario)\s*[:.]?$/i;
 const ptsre=/\(\s*(\d+(?:[.,]\d+)?)\s*(?:puntos?|pts?\.?)\s*\)/i;
 const cue=/[¿?]|^(?:explica|justifica|describe|analiza|argumenta|compara|fundamenta|interpreta|relaciona|identifica|menciona|escribe|redacta|responde|señala|determina|completa|calcula|desarrolla|evalúa|define|indica|enumera|propón|reflexiona|caracteriza|ejemplifica|formula)\b/i;
 let keyMode=false;const keys=[];
 for(const block of blocks){
  const lines=block.lines.flatMap(t=>String(t).split(/\r?\n/)).map(t=>t.trim()).filter(Boolean);
  if(!lines.length)continue;
  if(keyHeading.test(lines[0])){keyMode=true;keys.push(...lines.slice(1));continue}
  if(keyMode){keys.push(...lines);continue}
  // Un texto de lectura en una celda independiente no es un ítem.
  if(block.kind==='cell'&&boundary.test(lines[0])){discarded+=lines.length;continue}
  if(block.kind!=='cell'){
   const p=parseText(lines.join('\n'));questions.push(...p.questions);warnings.push(...p.warnings);discarded+=p.discarded||0;continue;
  }
  let q=null,letters=[],last=-1;
  const finish=()=>{
   if(!q)return;
   if(q.prompt.trim()&&(q.options.length>=2||cue.test(q.prompt))){
    if(!q.options.length){q.kind='short';warnings.push('Pregunta '+q.sourceNumber+': confirma si es de desarrollo.')}
    else if(q.options.length===1)warnings.push('Pregunta '+q.sourceNumber+': solo una alternativa reconocida.');
    if(letters.some((l,i)=>l!==String.fromCharCode(65+i)))warnings.push('Pregunta '+q.sourceNumber+': revisar orden de letras.');
    questions.push(q);
   }else discarded++;
   q=null;letters=[];last=-1;
  };
  for(const line of lines){
   if(boundary.test(line)){finish();break}
   const match=line.match(qre),opt=line.match(ore);
   if(match){finish();const pts=match[2].match(ptsre);q={sourceNumber:Number(match[1]),kind:'single',prompt:match[2],options:[],correct:[],points:pts?Number(pts[1].replace(',','.')):1};continue}
   if(!q){discarded++;continue}
   if(opt){letters.push(opt[1].toUpperCase());q.options.push(opt[2]);last=q.options.length-1;continue}
   if(last>=0)q.options[last]+=' '+line;else q.prompt+=(q.prompt?' ':'')+line;
  }
  finish();
 }
 const seen=new Set();
 for(const q of questions){if(seen.has(q.sourceNumber))warnings.push('Número repetido: '+q.sourceNumber+'. Revisa antes de incorporar.');seen.add(q.sourceNumber)}
 if(keys.length){
  const keyed=parseText(questions.map(q=>q.sourceNumber+'. '+q.prompt+'\n'+q.options.map((o,i)=>String.fromCharCode(65+i)+') '+o).join('\n')).join('\n')+'\nPauta\n'+keys.join('\n'));
  if(keyed.questions.length===questions.length)questions.forEach((q,i)=>{if(q.sourceNumber===keyed.questions[i].sourceNumber&&q.options.length===keyed.questions[i].options.length){q.correct=keyed.questions[i].correct;q.kind=keyed.questions[i].kind}});
  warnings.push(...keyed.warnings);
 }
 return {questions,warnings,discarded};
}
export async function readDocx(file,parseText){
 if(file.size>15*1024*1024)throw Error('Word demasiado grande (máximo 15 MB).');
 const {default:JSZip}=await import('https://cdn.jsdelivr.net/npm/jszip@3.10.1/+esm');
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 const entry=zip.file('word/document.xml');if(!entry)throw Error('No es un archivo .docx de Word compatible.');
 const xml=await entry.async('string');if(xml.length>20*1024*1024)throw Error('Documento Word demasiado extenso.');
 const blocks=docxBlocks(xml);
 const parsed=parseDocxBlocks(blocks,parseText);
 if(!parsed.questions.length)parsed.warnings.push('No se detectaron ítems numerados con texto editable. Si son imágenes o numeración automática no reconocida, conviértelo a PDF o introduce las preguntas manualmente.');
 return {parsed,format:'docx',text:'',table:'',ocrPages:[]};
}
