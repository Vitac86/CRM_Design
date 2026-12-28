import * as PDF from '../../vendor/pdfjs/pdf.mjs';
import {paths} from './icons.js';
import * as project from './project.js';
import * as storageApi from './storage.js';
import * as magnet from './placement.js';
let snapping=true, gesture=null

const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>[...p.querySelectorAll(s)]
const root=$('#root'),modal=$('#modal'),file=$('#upload'),sep='<span class="sep"></span>',clone=structuredClone
const uid=project.uid
const esc=x=>String(x??'').replace(/[<>&"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const icon=(name,size=18)=>name?`<svg class="i ${name=='Play'?'play':''}" width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${paths[name]||''}</svg>`:''
const btn=(a,t,i='',cls='',attrs='')=>`<button type="button" class="${cls}" data-a="${a}" ${attrs}>${icon(i)}${t}</button>`
const ib=(a,i,t,cls='')=>btn(a,'',i,'icon '+cls,`title="${t}" aria-label="${t}"`)
const logo=`<button class="logo" type="button" data-a="home" aria-label="Шаблоны" title="Все шаблоны"><svg viewBox="0 0 30 30" width="28" height="28"><path d="M5 7a2 2 0 0 1 2-2h10l5 5v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2Z" fill="#ffffff55" transform="rotate(-12 14 15)"/><path d="M9 7a2 2 0 0 1 2-2h8l6 6v12a2 2 0 0 1-2 2H11a2 2 0 0 1-2-2Z" fill="white"/><path d="M19 5v4a2 2 0 0 0 2 2h4" fill="#cac1fc"/><path d="M13 14h8m-8 4h6" stroke="#6747e8" stroke-linecap="round" stroke-width="1.8"/></svg></button>`
const search=(id,text)=>`<label class="search">${icon('Search',17)}<input type="search" placeholder="${text}" id="${id}" aria-label="${text}"></label>`
const tile=v=>`<span class="tile ${v.custom?'custom':v.type}">${icon({text:'Type',date:'CalendarDays',check:'SquareCheck',number:'Hash'}[v.type],16)}</span>`
const count=n=>`<span class="count">${n}</span>`
const clamp=(v,a,b)=>Math.max(a,Math.min(v,b))
let timer
function toast(t){clearTimeout(timer);$('#toast').textContent=t;$('#toast').hidden=false;timer=setTimeout(()=>$('#toast').hidden=true,3600)}
function busy(t,background=false){
 const loading=$('#loading')
 loading.hidden=!t
 loading.classList.toggle('background',!!t&&background)
 if(t)loading.innerHTML='<span class="spinner"></span>'+esc(t)
}
function dialog(title,body,ok='',onok=null,width=465,extra=''){
 if(modal.open)modal.close()
 modal.style.width=width+'px'
 modal.innerHTML=`<form><div class="row heading"><h2>${title}</h2>${ib('close','X','Закрыть')}</div><div class="body scroll">${body}</div>${ok?`<footer>${extra}${btn('close','Отмена','','outline')}<button class="primary" type="submit">${ok}</button></footer>`:''}</form>`
 $('form',modal).onsubmit=e=>{e.preventDefault();if(onok)onok(new FormData(e.target))}
 modal.showModal()
}
modal.addEventListener('click',e=>{if(e.target===modal){let r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)modal.close()}})
const types={text:'Текст',date:'Дата',number:'Число',check:'Да / нет'}
const longAddress='Московская область, городской округ Красногорск, посёлок Архангельское, улица Садовая, дом 127, корпус 3, квартира 152'
let doc, projects=[], variableList=[], variableIndex=new Map(), sampleValues={}
let pg=0,mode='home',tool='pointer',selection=[],zoom=1,showValues=false,showRail=innerWidth>965,showProps=innerWidth>790,undo=[],redo=[],dims=[],source,output,token=0,clipboard=[],uploadMode='',temp,placing=null,closedGroups={},geometryPick=null,previewRun=0
let saving=Promise.resolve(true)
let saveState='Сохранено', saveSerial=0, checking=false, dialogReturn=null, pdfImport=null
const vars=()=>variableList
const variable=id=>variableIndex.get(id)
function used(){
 const bySource=new Map(vars().map(v=>[v.source,v.id]))
 const ids=new Set()
 for(const f of doc.fields.filter(f=>f.p>=0)){
  ids.add(f.v)
  const when=f.condition===undefined?f.raw?.showWhen:f.condition
  if(when?.source)ids.add(bySource.get(when.source))
 }
 return [...ids].map(variable).filter(Boolean)
}
const selected=()=>doc.fields.filter(f=>selection.includes(f.id))
const pgFields=()=>doc.fields.filter(f=>f.p===pg)
const isCheck=v=>v?.type==='check'
const checkField=(f,v)=>f?.raw?f.raw.type==='check':f?.kind?f.kind==='check':isCheck(v)
const isDemo=()=>doc.demo!=null
const getBytes=async d=>d.bytes
const missingFields=()=>doc.fields.filter(f=>f.p<0)
const needsRules=()=>doc.fields.filter(f=>f.p>=0 && project.needsRule(f))
const importInput=$('#importFile')

function refreshVariables(){
 variableList=project.variables(doc)
 variableIndex=new Map(variableList.map(v=>[v.id,v]))
 sampleValues=project.values(doc)
}

function save(){
 if(mode==='edit')rememberView()
 const target=doc,serial=++saveSerial
 target.when=Date.now()
 saveState='Сохраняем…'
 status()
 return saving=storageApi.save(target).then(()=>{
   if(target===doc&&serial===saveSerial){saveState='Сохранено';status()}
  return true
 },error=>{
   if(target===doc&&serial===saveSerial){saveState='Не удалось сохранить';status();toast(error.message)}
  return false
 })
}

function status(){
 const el=$('.saved')
 if(el)el.innerHTML=icon(saveState==='Сохранено'?'CloudCheck':'CircleAlert',18)+'<span>'+saveState+'</span>'
}

function snapshot(){return clone({...doc,bytes:undefined, view:undefined})}
function mark(){undo.push(snapshot());if(undo.length>60)undo.shift();redo=[]}
function stale(){
 fitInfo=null
 previewRun++
 if(checking){checking=false;busy()}
 output?.view?.destroy()
 output=null
}
function changed(pages=[pg]){
 if(doc.previous||doc.replaced){
   doc.pending=[...new Set([...doc.pending,...pages.filter(p=>p>=0)])].sort((a,b)=>a-b)
   doc.review=true
 }
 stale()
 refreshVariables()
 save()
 render()
}
function historyGo(back){
 const from=back?undo:redo,to=back?redo:undo
 if(!from.length)return
 to.push(snapshot())
 const before=from.pop()
 const bytes=doc.bytes,view=doc.view
 for(const name of Object.keys(doc))delete doc[name]
 Object.assign(doc,before,{bytes,view})
 selection=[]
 stale()
 refreshVariables()
 save()
 render()
}
async function readPDF(b){
 return await PDF.getDocument({data:b.slice(),isEvalSupported:false,useSystemFonts:true,stopAtErrors:false}).promise
}
async function loadDims(s){
 const sizes=[]
 for(let i=1;i<=s.numPages;i++){
  const page=await s.getPage(i),vp=page.getViewport({scale:1})
  sizes.push({w:vp.width,h:vp.height,rotation:page.rotate,view:page.view})
 }
 return sizes
}
async function paint(s,p,canvas,width){
 const page=await s.getPage(p+1)
 const vp=page.getViewport({scale:width/page.getViewport({scale:1}).width})
 canvas.width=Math.ceil(vp.width);canvas.height=Math.ceil(vp.height)
 await page.render({canvasContext:canvas.getContext('2d'),viewport:vp}).promise
}
function errorMsg(error,detail=false){busy();console.error(error);if(modal.open)modal.close();toast(error.name==='PasswordException'?'Файл защищён паролем. Выберите открытый PDF.':detail&&error.message.startsWith('Выбранный PDF')?error.message:'Не удалось открыть PDF. Проверьте файл или выберите другой.')}

async function openDoc(d,p=0,existing=false){
 busy('Открываем бланк…')
 let loaded
 try{
  const bytes=await getBytes(d)
  loaded=await readPDF(bytes)
  const sz=await loadDims(loaded)
  await paint(loaded,0,document.createElement('canvas'),240)
  const digest=await project.sha(bytes)
  if(d.base.sourcePdfSha256&&d.base.sourcePdfSha256.replace(/^sha256:/,'')!==digest) throw new Error('Выбранный PDF отличается от исходника проекта.')
  if(d.n!==sz.length)throw new Error('Выбранный PDF содержит другое число страниц.')
  project.migrateGeometry(d)
  const vars=new Set(project.variables(d).map(v=>v.id))
  if(d.fields.some(f=>!vars.has(f.v)||f.p>=sz.length))throw new Error('В проекте утрачена связь с переменной или страницей.')
  stale()
  source?.destroy()
  source=loaded;dims=sz;doc=d;doc.n=dims.length;doc.base.sourcePdfSha256=digest
  pg=Math.min(doc.view?.page??p,dims.length-1)
  showRail=innerWidth>965;showProps=innerWidth>790;mode='edit';tool='pointer'
  showValues=false;zoom=doc.view?.zoom??1
  selection=(doc.view?.selection||[]).filter(id=>doc.fields.some(f=>f.id===id&&f.p===pg))
  undo=[];redo=[];placing=null;geometryPick=null;closedGroups={};clipboard=[]
  saveState='Сохранено'
  refreshVariables()
  if(!existing)save()
  render()
  busy()
  return true
 }catch(error){
  if(loaded&&loaded!==source)loaded.destroy()
  errorMsg(error,true)
  return false
 }
}
function rememberView(){
 doc.view={page:pg,zoom,selection:[...selection]}
}
function getPos(f,d=dims[f.p]){
 return `left:${100*f.x/d.w}%;top:${100*f.y/d.h}%;width:${100*f.w/d.w}%;height:${100*f.h/d.h}%`
}
window.addEventListener('beforeunload',event=>{
 if(mode!=='home'&&saveState!=='Сохранено'){event.preventDefault();event.returnValue=true}
})

async function home(){
 if(mode!=='home'&&doc){
  const leaving=doc
  while(saveState==='Сохраняем…'&&doc===leaving)await saving
  if(doc!==leaving)return
  if(saveState!=='Сохранено'){
   dialog('Изменения не сохранены','<p>Скачайте копию перед выходом, чтобы не потерять правки.</p>'+
    btn('copy','Скачать копию проекта','Download','outline block'),'Выйти без сохранения',()=>{
     saveState='Сохранено';home()
    })
   return
  }
 }
 modal.close()
 stale()
 mode='home';token++;busy()
 root.innerHTML='<header><div class="brand flex">'+logo+'Мастер шаблонов</div><div class="grow"></div><span class="small flex">'+icon('HardDrive')+'На этом устройстве</span></header>'+
 '<div class="home scroll"><div class="homeinner"><h1>Шаблоны документов</h1><div class="choices">'+
 choice('create','<strong>Создать из PDF</strong>','Загрузить свой бланк и добавить поля','FilePlus2')+
 choice('browse','<strong>Открыть шаблон</strong>','Готовый бланк, черновик или файл проекта','FilePenLine')+
 '</div><div class="row"><h2>Мои шаблоны</h2>'+search('findDoc','Поиск по названию')+'</div><div class="cards"></div>'+
 '<p class="desc" id="noDoc" hidden>Шаблоны не найдены</p></div></div>'
 try{
  projects=await storageApi.list(n=>toast('Не удалось прочитать черновики ('+n+'). Файлы оставлены на диске.'))
 }catch(error){toast(error.message)}
 if(mode!=='home')return
 const list=projects.slice().sort((a,b)=>b.when-a.when)
 $('.cards').innerHTML=list.map(d=>'<button data-a="open/'+d.id+'" class="card"><div class="cover"><div class="mini"><canvas></canvas><div class="minimarks"></div></div></div><div class="bio"><strong title="'+esc(d.name)+'">'+esc(d.name)+'</strong><small>'+d.n+' стр. · '+d.count+' полей · Редакция '+d.rev+'</small></div></button>').join('')
 $('#noDoc').hidden=!!list.length
 $('#findDoc').oninput=e=>{
  let total=0
  $$('.card').forEach((c,i)=>{c.hidden=!list[i].name.toLowerCase().includes(e.target.value.toLowerCase());if(!c.hidden)total++})
  $('#noDoc').hidden=!!total
 }
 for(const [i,card] of $$('.card').slice(0,12).entries()){
  if(mode!=='home')break
  let pdf
  try{
   const d=await storageApi.open(list[i].id)
   project.migrateGeometry(d)
   pdf=await readPDF(d.bytes)
   const sizes=await loadDims(pdf), size=sizes[0]
   await paint(pdf,0,$('canvas',card),360)
   $('.mini',card).style.aspectRatio=size.w+'/'+size.h
   $('.minimarks',card).innerHTML=d.fields.filter(f=>f.p===0).map(f=>'<div style="'+getPos(f,size)+'"></div>').join('')
  }catch(error){console.warn(error.message)}finally{pdf?.destroy()}
 }
}

function browse(){
 const rows=[...projects.map(d=>({...d,action:'open/'+d.id,kind:'Черновик'})),
  {name:'Учебное заявление на открытие ИИС',action:'demo',kind:'Образец',n:3},
  ...project.templates.map(d=>({...d,action:'catalog/'+d.id,kind:'Каталог DOC Wizard'}))]
 dialog('Открыть шаблон',search('browseFind','Поиск по названию')+
  btn('import','Открыть файл проекта','FileUp','soft block')+
  '<div id="browseList">'+rows.map(d=>'<button type="button" class="variable" data-name="'+esc(d.name.toLowerCase())+
  '" data-a="'+esc(d.action)+'"><span class="tile">'+icon('FileText')+'</span><span>'+esc(d.name)+
  '<small>'+esc(d.kind)+(d.n?' · '+d.n+' стр.':'')+'</small></span></button>').join('')+'</div>', '',null,560)
 $('#browseFind').oninput=e=>$$('#browseList .variable').forEach(b=>b.hidden=!b.dataset.name.includes(e.target.value.trim().toLowerCase()))
}
function header(){
 return `<header>${logo}${btn('home','Шаблоны','','back')}<span class="slash">/</span><button class="title" data-a="menu" aria-label="Меню шаблона" title="${esc(doc.name)}"><span class="shrink">${esc(doc.name)}</span>${icon('ChevronDown',17)}</button>${doc.rev>1?`<span class="navpill">Ред. ${doc.rev}</span>`:''}<div class="grow"></div>
 <div class="flex saved" role="status"></div>
 ${btn('data','<span class="onlywide">Тестовые данные</span>','Database','outline main-action','aria-label="Тестовые данные" title="Тестовые данные"')}
 ${mode=='edit'?btn('check','<span>Проверить<span class="tiny-hide"> заполнение</span></span>','Play','primary main-action'):btn('handoff','<span>Передать<span class="tiny-hide"> шаблон</span></span>','FileArchive','primary main-action')}</header>`
}
function thumbs(){
 return `<aside class="rail ${showRail?'':'off'}"><div class="row paneheading"><h3>Страницы ${count(dims.length)}</h3>${ib('rail','PanelLeftClose','Скрыть страницы')}</div><div class="sheetlist scroll">${dims.map((d,i)=>`<button class="thumb ${i==pg?'current':''}" data-a="pg/${i}" aria-label="Страница ${i+1}"><div class="mini" style="aspect-ratio:${d.w}/${d.h}"><canvas></canvas><div class="minimarks"></div></div><span>${i+1} ${doc.pending.includes(i)?' · Проверить':''}</span></button>`).join('')}</div>
 ${mode==='edit'?`<div class="railfoot">${btn('replace','Обновить PDF','Replace','outline block')}</div>`:''}</aside>`
}
function toolbar(){
 let active=t=>t===tool?'active':''
 return `<div class="bar">${showRail?'':ib('rail','PanelLeftOpen','Показать страницы')}
 ${mode=='edit'?`${ib('undo','Undo2','Отменить (Ctrl + Z)','tiny-hide')}${ib('redo','Redo2','Повторить (Ctrl + Y)','tiny-hide')}<span class="tiny-hide sep"></span>
 ${ib('tool/pointer','MousePointer2','Выделить и переместить',active('pointer'))}${ib('tool/hand','Hand','Перемещать страницу',active('hand')+' hide-sm')}${sep}
 ${btn('magnet','<span class="lbl">Магнит</span>','Target',snapping?'active':'','title="Магнит · удерживайте Alt для свободного движения" aria-label="Магнит" aria-pressed="'+snapping+'"')}${btn('tool/text','<span class="lbl">Текст</span>','Type',active('text'),'title="Добавить текстовое поле" aria-label="Текст"')}${btn('tool/check','<span class="lbl">Флажок</span>','SquareCheck',active('check'),'title="Добавить флажок" aria-label="Флажок"')}`:`${btn('edit','К разметке','PencilLine')}${sep}${btn('pdf','<span class="onlywide">Скачать PDF</span>','Download','','title="Скачать PDF" aria-label="Скачать PDF"')}`}
 ${mode==='edit'?'<button type="button" class="layout-status" data-a="issues" aria-label="Проверка расположения" hidden></button>':''}
 <div class="grow"></div>${ib('zoomout','Minus','Уменьшить')}${btn('zoomreset',Math.round(zoom*100)+'%','','percent','title="Масштаб 100%"')}${ib('zoomin','Plus','Увеличить')}${ib('fit','Maximize','По ширине')}
 ${!showProps&&mode=='edit'?ib('props','PanelRightOpen','Переменные'):''}</div>`
}
function render(scroll=false){
 gesture?.cancel()
 const prev=$('.stage'),ls=$('.sheetlist'),rs=$('.props .scroll')
 const saved=[prev?.scrollTop||0,prev?.scrollLeft||0,ls?.scrollTop||0,rs?.scrollTop||0]
 const ver=++token
 root.innerHTML=header()+`<div class="workspace">${thumbs()}<section class="canvascol">${toolbar()}<div id="instruction"></div><div class="stage ${tool==='hand'?'pan':''}"><div class="page"><canvas></canvas><div class="marks"></div></div></div>${mode==='edit'?`<div class="floating segment">${btn('labels','Названия','Tags',!showValues?'on':'')}${btn('values','Примеры','Eye',showValues?'on':'')}</div>`:''}</section><aside class="props ${showProps&&mode=='edit'?'':'off'}"></aside></div>`
 status();let sc=$('.stage')
 if(mode==='edit'){$('[data-a="undo"]').disabled=!undo.length;$('[data-a="redo"]').disabled=!redo.length;props();instruction()}
 sizePage();wirePage()
 $('.sheetlist').scrollTop=saved[2];if($('.props .scroll'))$('.props .scroll').scrollTop=saved[3]
 if(!scroll){sc.scrollTop=saved[0];sc.scrollLeft=saved[1]}
 const list=$$('.thumb'),cur=list[pg]
 if(cur&&showRail){const c=cur.getBoundingClientRect(),l=$('.sheetlist').getBoundingClientRect();if(c.top<l.top||c.bottom>l.bottom)cur.scrollIntoView({block:'nearest'})}
 const view=mode==='edit'?source:output.view
 const canvas=$('.page>canvas')
 paint(view,pg,canvas,Math.min(3150,Math.max(1250,$('.page').clientWidth*2))).catch(e=>{if(token===ver)errorMsg(e)})
 if(showRail)(async()=>{for(const [i,t] of list.entries()){if(token!=ver)break;await paint(view,i,$('canvas',t),260)}})().catch(()=>{})
 marks()
}
function sizePage(){
 const area=$('.stage');if(!area)return
 const d=dims[pg],max=area.clientWidth-parseFloat(getComputedStyle(area).paddingLeft)*2
 const w=zoom===0?max:Math.min(d.w*1.35,max)*zoom
 const page=$('.page');page.style.width=Math.max(w,50)+'px';page.style.aspectRatio=d.w+'/'+d.h
}
function instruction(){
 const el=$('#instruction');if(!el)return
 let text=geometryPick?geometryPick.hint:placing?('Укажите место для «'+esc(variable(placing).name)+'»'):
 tool==='text'?'Обведите на листе область для текста':tool==='check'?'Щёлкните на месте флажка':''
 el.innerHTML=text?`<div class="instructions">${text} ${btn('tool/pointer','Отмена','','link')}</div>`:doc.review?`<div class="instructions">${doc.pending.includes(pg)?`Проверьте страницу ${pg+1} из ${dims.length}`:'Страница проверена'} ${btn('review',doc.pending.includes(pg)?'Проверено':'Следующая','','link')} ${btn('old','Прежний PDF','','link')}</div>`:''
}
function opts(entries,value){return Object.entries(entries).map(([k,v])=>`<option value="${esc(k)}" ${String(value)===k?'selected':''}>${esc(v)}</option>`).join('')}
function variableFilter(id){
 const structures=CRMDocumentEngine.umiRegistry.structures
 const names={phys:'Физические лица',company:'Юридические лица'}
 const options={auto:'В этом шаблоне и основные',all:'Все переменные',umi:'Все поля UMI'}
 for(const item of structures)options['umi:'+item.key]=(names[item.key]||item.systemName.replace(/^Front\s*-?\s*/i,''))+' · '+item.fieldCount
 return '<select aria-label="Раздел переменных" id="'+id+'">'+opts(options,'auto')+'</select>'
}

function groups(q='',pick=false,scope='auto'){
 const catalog=CRMDocumentBuilder.sourceCatalog
 const active=new Set(used().map(v=>v.id))
 const usage=new Map()
 for(const f of doc.fields)if(f.p>=0)usage.set(f.v,(usage.get(f.v)||0)+1)
 const sources=vars().filter(v=>!pick||!v.static&&(temp.kind==='check'||!isCheck(v))).map(v=>{
  const info=catalog.infoFor(v.source||v.id)
  return {...info,path:v.id,label:v.name,local:active.has(v.id),uses:usage.get(v.id)||0,v}
 })
 const local=scope==='auto'&&!q.trim()
 const matches=catalog.choices(sources,local||scope==='auto'?'all':scope,q)
 const sections={used:[],custom:[],common:[],crm:[]}
 function row(source){
  const v=source.v
  const origin=source.structureName?.replace(/^Front\s*-?\s*/i,'')||(v.custom?'Нужно подключить':v.origin||'')
  const description=[origin,types[v.type],!local&&source.umiId?'UMI '+source.umiId:'',source.uses?'Мест · '+source.uses:''].filter(Boolean).join(' · ')
  return `<button type="button" draggable="${!pick}" class="variable" data-a="${pick?'choose':'place'}/${esc(v.id)}" data-v="${esc(v.id)}" title="${esc(v.name)} · ${esc(v.source||description)}">${tile(v)}<span>${esc(v.name)}<small>${esc(description)}</small></span>${pick?icon('Plus',15):icon('GripVertical',16)}</button>`
 }
 for(const group of matches){
  const key=group.local?'used':group.primary.v.custom?'custom':group.common?'common':'crm'
  if(local&&key==='crm')continue
  const others=group.paths.filter(it=>it!==group.primary)
  const options=others.length?`<details class="other-paths"><summary>Другие пути · ${others.length}</summary>${others.map(it=>row(it)+'<code>'+esc(it.path)+'</code>').join('')}</details>`:''
  sections[key].push(row(group.primary)+options)
 }
 let content=''
 for(const [key,title] of [['used','Уже в документе'],['custom','Созданы в проекте'],['common','Основные данные'],['crm','Из CRM и мастера']]){
  const rows=sections[key]
  if(!rows.length)continue
  const hide=!pick&&local&&closedGroups[key]
  content+=`<button type="button" class="group" data-a="group/${key}">${title} ${count(rows.length)} ${icon(hide?'ChevronRight':'ChevronDown',15)}</button><div class="items" ${hide?'hidden':''}>${rows.join('')}</div>`
 }
 if(local)content+=btn('allVars','Открыть весь справочник','Search','outline block')
 return content||'<p class="muted pad">Подходящих переменных нет</p>'
}

function bindVariableSearch(pick){
 const query=$(pick?'#pickFind':'#find'),scope=$(pick?'#pickScope':'#scope')
 const panel=$(pick?'#pickList':'.vlist')
 const update=()=>{panel.innerHTML=groups(query.value,pick,scope.value);panel.scrollTop=0}
 query.oninput=scope.onchange=update
}
function props(){
 const el=$('.props'),arr=selected(),f=arr[0],v=f&&variable(f.v)
 if(!el)return
 if(!arr.length){
 const missing=doc.fields.filter(f=>f.p<0)
 el.innerHTML=`<div class="row paneheading"><h3>Переменные</h3>${ib('props','PanelRightClose','Скрыть переменные')}</div>
 <div class="varhead">${search('find','Название, путь или ID UMI')}${variableFilter('scope')}${btn('new','Создать переменную','Plus','soft block')}${missing.length?btn('missing','Требуют размещения · '+missing.length,'CircleAlert','outline block'):''}${needsRules().length?btn('ruleNext','Проверить правила · '+needsRules().length,'CircleAlert','outline block'):''}</div><div class="vlist scroll">${groups()}</div>
 <div class="note">${icon('MousePointerClick',17)}Перетащите переменную на лист</div>`
 bindVariableSearch(false)
 return}
 const many=arr.length>1
 if(!v)return
 const locked=f.raw&&window.CRMDocumentBuilder.identifierProtection.baselineField(doc.base,f.id)
 el.innerHTML=`<div class="row paneheading">${btn('clear','Переменные','ChevronLeft','link')}${ib('clear','X','Снять выделение')}</div>
 <div class="scroll"><div class="section">
 ${many?`<h3>Выбрано полей · ${arr.length}</h3>${magnet.buttons(arr,btn)}`:`<div class="flex">${tile(v)}<h3 class="grow" style="overflow-wrap:anywhere">${esc(v.name)}</h3>${v.custom?ib('renameVar','Pencil','Изменить переменную'):''}</div>
 ${v.source?.startsWith('umi.')?'<p class="small">'+esc(CRMDocumentBuilder.sourceCatalog.infoFor(v.source).structureName||'Данные клиента')+' · '+esc(v.source)+'</p>':''}
 <p class="small">${types[v.type]} · ${esc(v.custom?'Нужно подключить':v.origin||'Из CRM')} ${v.required?'· Обязательно':''}</p>
 ${locked||v.static?'':btn('rebind','Выбрать другую переменную','Replace','outline sm block')}<div><span class="label">Пример заполнения</span><p class="desc" style="overflow-wrap:anywhere;white-space:pre-wrap">${esc(val(v,f)||'Значение не задано')}</p></div>${btn('data','Изменить пример','Database','link')}`}
 </div>
 ${!many&&requiresCell(f)?'<div class="section">'+btn('ownership',cellRecord(f)?'Проверить ячейку':'Привязать к ячейке','Pencil','outline block')+'</div>':''}
 ${!many&&!checkField(f,v)?`<div class="section"><h3>Оформление</h3><div class="row"><label class="grow"><span class="label">Шрифт, пт</span><input id="size" type="number" min="9" max="42" value="${f.size}"></label><label style="width:58%"><span class="label">Выравнивание</span><select id="align">${opts({left:'Слева',center:'По центру',right:'Справа'},f.align)}</select></label></div>
 <label class="checkline"><input id="wrap" type="checkbox" ${f.wrap?'checked':''}>Переносить текст</label>
 ${!v.static?`<label class="checkline"><input id="unbreakable" type="checkbox" ${f.unbreakable?'checked':''}>Не разрывать длинные слова</label>`:''}
 ${v.type==='date'||v.type==='number'?`<label><span class="label">Формат вывода</span><select id="format">${opts(v.type==='date'?project.dateFormats:project.numberFormats,f.format??f.raw?.format??v.format??(v.type==='date'?'dateRu':'raw'))}</select></label>`:''}
 <label class="checkline"><input id="grow" type="checkbox" ${f.grow?'checked':''}>Разрешить рост строки</label>${f.grow?btn('growth','Настроить границы строки','Rows3','outline block'):''}</div>`:''}
 ${!many&&checkField(f,v)&&!Array.isArray(f.raw?.equals)?`<div class="section"><label><span class="label">Отмечать при значении</span>${isCheck(v)?`<select id="expected">${opts({true:'Да',false:'Нет'},f.expected??f.raw?.equals??true)}</select>`:`<input id="expected" ${v.type==='number'?'type="number" step="any"':''} value="${esc(f.expected??f.raw?.equals??'')}">`}</label></div>`:!many&&f.raw?.type==='check'?`<div class="section"><p class="small">Условие отметки сохранено для связанного варианта.</p></div>`:''}
 ${!many&&f.needsRule?`<div class="section"><p class="warn">Проверьте границы и условия на новом PDF.</p>${btn('fixed','Использовать фиксированную рамку','','outline block')}${f.raw?.flowRegions?.length&&!f.raw?.expansion&&!f.sourceDependent?btn('keepFlow','Подтвердить области продолжения','','outline block'):''}${f.sourceDependent?'<p class="small">Блок зависит от текста исходного PDF. Снимите его с формы при изменении этого фрагмента.</p>':''}</div>`:''}
 <div class="section"><label><span class="label">Переместить на страницу</span><select id="move">${opts(Object.fromEntries(dims.map((_,i)=>[i,'Страница '+(i+1)])),pg)}</select></label>
 ${!many?btn('condition','Условие печати','List','outline block'):''}${btn('below','Выделить до конца листа','Rows3','soft block')}${btn('duplicate','Дублировать','Copy','outline block')}${btn('remove','Убрать с листа','Trash2','danger block')}</div>
 ${!many?`<div class="section"><p class="label">Места в документе</p><div class="flex" style="flex-wrap:wrap">${doc.fields.filter(g=>g.v===f.v&&g.p>=0).map(g=>btn('select/'+g.id,'Стр. '+(g.p+1),'','sm '+(f.id===g.id?'soft':'outline'))).join('')}</div></div>`:''}
 <p class="small pad">Чтобы выделить несколько полей, обведите их рамкой или нажимайте с зажатым Ctrl.</p></div>`
 ;['size','align','wrap','format','unbreakable','expected'].forEach(k=>{
  const el=$('#'+k)
  if(!el)return
  el.onchange=()=>{
   mark()
   f[k]=el.type==='checkbox'?el.checked:k==='size'?clamp(+el.value,9,42):k==='expected'&&isCheck(v)?el.value==='true':k==='expected'&&v.type==='number'?Number(el.value):el.value
   f.edited=true
   if(['size','wrap','unbreakable'].includes(k))f.layoutEdited=true
   changed()
  }
 })
 if($('#grow')) $('#grow').onchange=e=>{
  if(e.target.checked){e.target.checked=!!f.grow;growthDialog(f)}
  else{mark();delete f.growth;delete f.needsRule;f.grow=false;f.fixed=true;f.edited=true;f.layoutEdited=true;changed()}
 }
 $('#move').onchange=e=>moveGroup(+e.target.value)
}
function val(v,f,data=sampleValues){
 if(!v)return ''
 if(v.static)return f?.raw?.text||''
 const value=data[v.id]
 if(value==null||value==='')return ''
 if(isCheck(v))return value==='true'||value===true?'Да':'Нет'
 const format=f?.format??f?.raw?.format??v.format??(v.type==='date'?'dateRu':'raw')
 const formatValue=window.CRMDocumentEngine.overlayRenderer.formatters[format]
 return formatValue?String(formatValue(value)):String(value)
}
function checkValue(f,v){
 const expected=f.expected??f.raw?.equals
 const sample=sampleValues[v.id]
 const on=Array.isArray(expected)?expected.includes(sample):expected===undefined?
   (isCheck(v)?sample===true:!!sample):sample===expected
 return f.raw?.invert?!on:on
}
let fitInfo=null, pageIssues=[]
async function highlightIssues(container){
 const validation=CRMDocumentBuilder.validation
 if(!fitInfo)fitInfo=Promise.resolve().then(async()=>{
  if(missingFields().length||needsRules().length)return null
  const working=project.effective(doc), template=project.mapping(doc)
  const active=new Set(template.fields.map(f=>f.id))
  working.fields=working.fields.filter(f=>active.has(f.id))
  const payload=project.payloadFor(doc,template)
  const fit=await validation.analyzeProfile(working,doc.activeProfile,{},payload)
  return {fit,fields:working.fields}
 }).catch(()=>null)
 const result=await fitInfo
 if(!container.isConnected||mode!=='edit')return
 pageIssues=[]
 const button=$('.layout-status')
 if(!button)return
 button.hidden=true
 if(!result)return
 const d=dims[pg],bad=validation.fieldConflicts(result.fields,result.fit,pg,{width:d.w,height:d.h})
 const byId=new Map(doc.fields.map(f=>[f.id,f]))
 for(const node of $$('.field',container)){
  const id=node.dataset.id,f=byId.get(id),item=bad.get(id)
  const messages=[]
  if(item?.overlaps.size)messages.push('Пересечение с полем «'+[...item.overlaps].map(k=>variable(byId.get(k)?.v)?.name||k).join('», «')+'».')
  if(item?.overflow)messages.push('Значение может выйти за границы поля или страницы.')
  const source=variable(f.v)?.source||''
  const exact=CRMDocumentBuilder.sourceCatalog.infoFor(source)
  const kind=CRMDocumentEngine.umiRegistry.subjectStructures[exact.structure]
  if(kind&&kind!==result.fit.payload.subject?.kind&&!f.condition&&!f.raw?.showWhen){
   messages.push('Источник относится к '+(kind==='company'?'юридическому':'физическому')+' лицу. Проверьте соответствие тестовому профилю.')
  }
  if(messages.length){
   const message=messages.join(' ')
   node.classList.add(item?.overflow?'over-limit':'check-binding')
   node.title+=' · '+message
   pageIssues.push({fieldId:id,message})
  }
 }
 button.hidden=!pageIssues.length
 button.textContent='⚠ '+pageIssues.length
 button.title='Проверить поля на странице · '+pageIssues.length
}

function requiresCell(f){
 return doc.base.tableOwnershipRequired&&!doc.replaced&&!variable(f.v)?.static
}
function cellRecord(f){
 return [...doc.base.cellOwnership||[],...doc.base.ownershipExemptions||[]].find(c=>c.fieldId===f.id)
}
async function editCell(f){
 const active=doc,page=pg,prior=cellRecord(f)
 const refs=await magnet.targets(source,pg,PDF,dims[pg]).catch(()=>({cells:[]}))
 if(active!==doc||page!==pg||selected()[0]!==f)return
 const x=f.x+f.w/2,y=f.y+f.h/2
 const cell=refs.cells.find(c=>x>=c.left&&x<=c.left+c.width&&y>=c.top&&y<=c.top+c.height)
 const bounds=prior?.bounds||(cell?{left:cell.left,top:cell.top,right:cell.left+cell.width,bottom:cell.top+cell.height}:
  {left:f.x,top:f.y,right:f.x+f.w,bottom:f.y+f.h})
 const check=checkField(f,variable(f.v))
 const locked=CRMDocumentBuilder.identifierProtection.baselineField(doc.base,f.id)
 const outside=!!prior?.reason||check
 const geometry=Object.entries({left:'Слева',top:'Сверху',right:'Справа',bottom:'Снизу'}).map(([k,label])=>
  '<label>'+label+'<input type="number" step="any" min="0" required name="'+k+'" value="'+Number(bounds[k])+'"></label>').join('')
 const body='<p class="desc">'+esc(variable(f.v).name)+' · страница '+(pg+1)+'</p>'+
  '<label class="checkline"><input id="outside" type="checkbox" '+(outside?'checked ':'')+(locked||check?'disabled':'')+'>Вне текстовой ячейки</label>'+
  '<fieldset id="cellInputs"><p class="small">'+(prior?.bounds?'Сохранённые границы':cell?'Найдены границы PDF':'Предложены границы рамки поля')+' · пт</p>'+
  '<div class="cell-grid">'+geometry+'</div><label>Таблица<input required name="table" value="'+esc(prior?.tableId||'')+'"></label>'+
  '<label>Строка<input required name="row" value="'+esc(prior?.rowId||f.id)+'"></label></fieldset>'+
  '<fieldset id="reasonInput"><label>Причина размещения вне ячейки<textarea required name="reason">'+esc(prior?.reason||'')+'</textarea></label></fieldset>'
 dialog('Привязка к ячейке',body,'Подтвердить',fd=>{
  const record={fieldId:f.id,page:pg,source:variable(f.v).source,reviewStatus:'approved'}
  const exempt=$('#outside').checked
  if(exempt){
   record.reason=fd.get('reason').trim()
   if(!record.reason)return toast('Укажите причину размещения.')
  }else{
   const b=Object.fromEntries(['left','top','right','bottom'].map(k=>[k,Number(fd.get(k))]))
   const tableId=fd.get('table').trim(),rowId=fd.get('row').trim()
   if(!rowId||!tableId||b.right<=b.left||b.bottom<=b.top||b.right>dims[pg].w+.5||b.bottom>dims[pg].h+.5)return toast('Проверьте название и границы ячейки.')
   Object.assign(record,{tableId,rowId,bounds:b,maxReviewedLines:prior?.maxReviewedLines||Math.max(1,f.wrap?Math.floor(f.h/(f.size*1.15)):1),canGrow:prior?.canGrow||false})
  }
  mark()
  const key=exempt?'ownershipExemptions':'cellOwnership'
  for(const name of ['ownershipExemptions','cellOwnership']){
   const records=doc.base[name]||[],index=records.findIndex(entry=>entry.fieldId===f.id)
   if(name===key){
    if(index>=0)Object.assign(records[index],record)
    else (doc.base[name]||=[]).push(record)
   }else if(index>=0)records.splice(index,1)
  }
  modal.close();changed()
 })
 function switchFields(){
  const checked=$('#outside').checked
  $('#cellInputs').disabled=$('#cellInputs').hidden=checked
  $('#reasonInput').disabled=$('#reasonInput').hidden=!checked
 }
 $('#outside').onchange=switchFields
 switchFields()
}

function marks(){
 const container=$('.marks');if(!container)return
 if(mode!=='edit'){container.innerHTML='';return}
 container.className='marks '+(placing||tool=='text'||tool=='check'?'draw':'')
 container.innerHTML=pgFields().map(f=>{
 const v=variable(f.v),active=selection.includes(f.id),text=val(v,f),ch=checkField(f,v),markValue=checkValue(f,v)
 const label=showValues&&text?'<span style="font-size:'+100*f.size/dims[pg].w+'cqw;text-align:'+f.align+'">'+esc(text)+'</span>':
 icon(v.type==='date'?'CalendarDays':v.type==='number'?'Hash':'Type',14)+'<strong class="shrink">'+esc(v.name)+'</strong>'
 return `<div class="field ${active?'focus':''} ${showValues&&!ch&&text?'val':''} ${f.needsRule?'bad':''}" data-id="${f.id}" data-type="${ch?'check':v.custom?'custom':v.type}" style="${getPos(f)}" title="${esc(v.name)} · ${esc(text||'Нет примера')}" tabindex="0" role="button" aria-label="${esc(v.name)}">${ch?((!showValues||markValue)?icon('Check'): ''):label}${active&&selection.length===1?['tl','tr','bl','br'].map(cl=>`<i class="handle ${cl}" data-h="${cl}"></i>`).join(''):''}</div>`
 }).join('')
 highlightIssues(container)
 $$('.minimarks').forEach((el,i)=>el.innerHTML=doc.fields.filter(f=>f.p===i).map(f=>`<div style="${getPos(f)}"></div>`).join(''))
}
function setSel(ids){selection=ids;if(selection.length&&innerWidth>790)showProps=true;$('.props')?.classList.toggle('off',!showProps);props();marks();sizePage()}
function activate(f){pg=f.p;selection=[f.id];showProps=true;showRail=innerWidth>965&&showRail;tool='pointer';placing=null;render(true);reveal(f)}
function reveal(f){let n=$('[data-id="'+f.id+'"]');if(n){let rect=n.getBoundingClientRect(),a=$('.stage').getBoundingClientRect();if(rect.top<a.top||rect.bottom>a.bottom-75)n.scrollIntoView({block:'center',inline:'center'})}}
function groupShift(arr,p,offset=0){
 const d=dims[p]
 const left=Math.min(...arr.map(f=>f.x)),right=Math.max(...arr.map(f=>f.x+f.w))
 const top=Math.min(...arr.map(f=>f.y)),bottom=Math.max(...arr.map(f=>f.y+f.h))
 if(right-left>d.w||bottom-top>d.h)return null
 return {dx:clamp(0,-left,d.w-right),dy:clamp(offset,-top,d.h-bottom)}
}
function moveGroup(p,arr=selected()){
 if(!arr.every(magnet.movable))return toast('Положение поля задаёт текстовый блок. Выберите свободные поля.')
 if(!arr.length)return
 const gap=groupShift(arr,p)
 if(!gap){toast('Группа не помещается на странице. Выберите более крупный лист или уменьшите выделение.');props();return}
 const prior=pg
 mark()
 arr.forEach(f=>{
  const from=f.p
  f.x+=gap.dx;f.y+=gap.dy;f.p=p;f.edited=true
  if(f.raw?.expansion||f.growth||f.raw?.ownership||f.raw?.flowRegions)f.needsRule=true
  if(from<0)delete f.was
 })
 pg=p
 selection=arr.map(f=>f.id)
 modal.close()
 changed([prior,p])
 reveal(arr[0])
}
function setTool(t,vid=null){tool=t;placing=vid;geometryPick=null;selection=[];if(innerWidth<=790)showProps=false;render()}
function point(e){let r=$('.page').getBoundingClientRect(),d=dims[pg];return {x:clamp((e.clientX-r.left)*d.w/r.width,0,d.w),y:clamp((e.clientY-r.top)*d.h/r.height,0,d.h)}}
function box(x,y,w,h){const d=dims[pg];w=Math.min(d.w,w);h=Math.min(d.h,h);return{x:clamp(x,0,d.w-w),y:clamp(y,0,d.h-h),w,h}}
function addField(vid,b,kind=tool){
 mark();const v=variable(vid),ch=kind==='check'||isCheck(v)
 const side=Math.min(dims[pg].w,dims[pg].h,b.h||b.w||12)
 const loc=box(b.x,b.y,ch?side:b.w||175,ch?side:b.h||23)
 const f=project.field(v,pg,loc.x,loc.y,loc.w,loc.h,ch?'check':undefined)
 if(ch){f.kind='check';f.size=loc.h}
 doc.fields.push(f);selection=[f.id];placing=null;tool='pointer';if(innerWidth>790)showProps=true;changed();reveal(f)
}
function remove(){
 if(!selection.length)return
 const removed=selected()
 mark();doc.removed.push(...removed);doc.fields=doc.fields.filter(f=>!selection.includes(f.id));selection=[];changed(removed.map(f=>f.p));toast('Размещение снято. Переменная сохранена.')
}
function duplicate(list=selected()){
 if(!list.length)return
 const d=dims[pg]
 const left=Math.min(...list.map(f=>f.x)),right=Math.max(...list.map(f=>f.x+f.w)),top=Math.min(...list.map(f=>f.y)),bottom=Math.max(...list.map(f=>f.y+f.h))
 if(right-left>d.w||bottom-top>d.h)return toast('Группа не помещается на странице')
 const dx=clamp(0,-left,d.w-right),dy=clamp(list[0].p===pg?28:0,-top,d.h-bottom)
 mark();const arr=list.map(f=>{ const copy=clone(f);copy.id='placement-'+uid();if(copy.raw)copy.raw.id=copy.id;return {...copy,p:pg,edited:true,...box(f.x+dx,f.y+dy,f.w,f.h)} })
 doc.fields.push(...arr);selection=arr.map(f=>f.id);changed();reveal(arr[0])
}
function applyPlacement(changes){
 const list=changes.filter(p=>{
  const f=doc.fields.find(item=>item.id===p.id)
  return ['x','y','w','h'].some(key=>key in p&&Math.abs(f[key]-p[key])>1e-5)
 })
 if(!list.length)return
 mark()
 for(const patch of list){
  const f=doc.fields.find(item=>item.id===patch.id)
  Object.assign(f,patch,{edited:true})
  if(f.growth||f.raw?.expansion&&!f.fixed)f.needsRule=true
 }
 changed()
}
function wirePage(){
 const el=$('.marks'),stage=$('.stage')
 if(mode!='edit')return
 const d=dims[pg]
 let refs,cellHint
 magnet.targets(source,pg,PDF,d).then(result=>{refs=result}).catch(()=>{})
 function placement(ignore=[]){
  const scale=el.getBoundingClientRect().width/d.w
  return magnet.prepare(d,scale,pg,pgFields().filter(f=>!ignore.includes(f.id)),refs)
 }
 el.onpointermove=e=>{
  cellHint?.remove()
  if(!snapping||e.altKey||geometryPick||(!placing&&tool!=='text'&&tool!=='check'))return
  const p=point(e)
  const cell=refs?.cells.find(c=>p.x>=c.left&&p.x<=c.left+c.width&&p.y>=c.top&&p.y<=c.top+c.height)
  if(cell){
   cellHint=document.createElement('i');cellHint.className='cell-hint'
   cellHint.style.cssText=getPos({x:cell.left,y:cell.top,w:cell.width,h:cell.height},d)
   el.append(cellHint)
  }
 }
 el.onpointerleave=()=>cellHint?.remove()
 el.ondragover=e=>{e.preventDefault();e.dataTransfer.dropEffect='copy'}
 el.ondrop=e=>{
  e.preventDefault()
  const id=e.dataTransfer.getData('text/plain')
  if(!variable(id))return
  const p=point(e),kind=isCheck(variable(id))?'check':'text'
  const pos={x:p.x-8,y:p.y-9}
  const b=magnet.draw(placement(),pos,pos,kind,snapping&&!e.altKey)
  addField(id,{x:b.x,y:b.y},kind)
 }
 stage.onpointerdown=e=>{
  if(gesture||e.button!==0||tool!=='hand'&&!el.contains(e.target))return
  const target=e.target.closest('.field'),handle=e.target.dataset.h,id=target?.dataset.id
  const moving=id&&tool==='pointer'&&!placing,pan=tool==='hand'
  if(e.pointerType==='touch'&&!id&&tool==='pointer'&&!placing)return
  e.preventDefault()
  if(moving){
   const extend=e.shiftKey||e.ctrlKey||e.metaKey
   const ids=extend?(selection.includes(id)?selection.filter(x=>x!=id):[...selection,id]):selection.includes(id)?selection:[id]
   setSel(ids)
   if(!ids.includes(id))return
  }
  const arr=moving?selected():[],anchor=arr.find(f=>f.id===id)
  const blocked=arr.some(f=>!magnet.movable(f))
  const place=placement(arr.map(f=>f.id))
  const drawing=!geometryPick&&(placing||tool==='text'||tool==='check')
  const start=point(e),scroll=[stage.scrollLeft,stage.scrollTop]
  const elements=new Map($$('.field',el).map(node=>[node.dataset.id,node]))
  let done=false,end=start,rect,changes=[],b
  cellHint?.remove()
  stage.setPointerCapture(e.pointerId)
  if(!moving&&!pan){rect=document.createElement('div');rect.className='marquee';el.append(rect)}
  function preview(alt){
   const dx=end.x-start.x,dy=end.y-start.y,snap=snapping&&!alt
   if(moving){
    if(blocked)return
    changes=handle&&arr.length===1?[magnet.resize(place,anchor,handle,dx,dy,snap)]
      :magnet.move(place,anchor,arr,dx,dy,snap)
    for(const patch of changes){
     const f=arr.find(item=>item.id===patch.id)
     elements.get(f.id).style.cssText=getPos({...f,...patch},d)
    }
   }else if(rect){
    b=drawing?magnet.draw(place,start,end,tool,snap)
      :{x:Math.min(start.x,end.x),y:Math.min(start.y,end.y),w:Math.abs(dx),h:Math.abs(dy)}
    rect.style.cssText=getPos(b,d)
   }
   magnet.paintGuides(el,place)
  }
  function finish(){
   gesture=null
   stage.onpointermove=stage.onpointerup=stage.onpointercancel=stage.onlostpointercapture=null
   if(stage.hasPointerCapture(e.pointerId))stage.releasePointerCapture(e.pointerId)
   rect?.remove()
   place.guides=[]
   magnet.paintGuides(el,place)
   for(const f of arr)elements.get(f.id).style.cssText=getPos(f,d)
  }
  gesture={cancel:finish,alt:state=>{if(done&&!pan)preview(state)}}
  stage.onpointermove=ev=>{
   if(ev.pointerId!==e.pointerId)return
   if(pan){stage.scrollLeft=scroll[0]+e.clientX-ev.clientX;stage.scrollTop=scroll[1]+e.clientY-ev.clientY;return}
   end=point(ev)
   if(!done&&Math.hypot(end.x-start.x,end.y-start.y)<2)return
   done=true
   preview(ev.altKey)
  }
  stage.onpointercancel=stage.onlostpointercapture=ev=>{if(ev.pointerId===e.pointerId)finish()}
  stage.onpointerup=ev=>{
   if(ev.pointerId!==e.pointerId)return
   end=point(ev)
   done=done||Math.hypot(end.x-start.x,end.y-start.y)>=2
   if(!pan&&(done||rect))preview(ev.altKey)
   finish()
   if(pan)return
   if(moving){
    if(done&&blocked)return toast('Положение поля задаёт текстовый блок. Выберите свободные поля.')
    if(done)applyPlacement(changes)
    else if(innerWidth<=790&&selection.length){showProps=true;render()}
    return
   }
   if(!done||b.w<4)b.w=0
   if(!done||b.h<4)b.h=0
   if(geometryPick){const pick=geometryPick;geometryPick=null;tool='pointer';pick.done(b,start);return}
   if(placing){addField(placing,b);return}
   if(tool==='text'||tool==='check'){temp={kind:tool,b};pick();return}
   setSel(done?pgFields().filter(f=>f.x+f.w>b.x&&f.x<b.x+b.w&&f.y+f.h>b.y&&f.y<b.y+b.h).map(f=>f.id):[])
  }
 }
}
window.addEventListener('blur',()=>gesture?.cancel())
document.addEventListener('keyup',e=>{if(e.key==='Alt')gesture?.alt(false)})
document.addEventListener('dragstart',e=>{let v=e.target.closest('[draggable=true][data-v]');if(v){e.dataTransfer.setData('text/plain',v.dataset.v);e.dataTransfer.effectAllowed='copy'}})

function pick(){
 dialog('Выберите переменную',`${search('pickFind','Название, путь или ID UMI')}${variableFilter('pickScope')}${btn('newPick','Создать переменную','Plus','soft block')}<div id="pickList">${groups('',true)}</div>`)
 bindVariableSearch(true)
}
function choose(id){
 modal.close()
 if(!temp.rebind)return addField(id,temp.b,temp.kind)
 const f=selected()[0],next=variable(id)
 if(f.v===id)return
 mark()
 f.v=id
 f.kind=temp.kind
 f.edited=true
 delete f.format
 delete f.expected
 if(f.raw){
  // An imported placement can have the old source's label, formatter and
  // equality test. Do not apply those to the replacement variable.
  f.raw.source=next.source
  f.raw.label=next.name
  f.raw.type=temp.kind==='check'?'check':'text'
  delete f.raw.format
  delete f.raw.equals
  if(f.raw.type==='check'){
   f.expected=isCheck(next)?true:''
   f.raw.equals=f.expected
  }else f.format=next.format||(next.type==='date'?'dateRu':'raw')
 }
 changed()
}
function newVariable(fromPick=false,editing=false){
 const v=editing?variable(selected()[0].v):null
 const choices=fromPick&&temp.kind!=='check'?{text:'Текст',date:'Дата',number:'Число'}:types
 dialog(v?'Изменить переменную':'Новая переменная',
 '<label><span class="label">Название</span><input id="vname" name="name" required maxlength="120" autofocus placeholder="Например, Номер договора ИИС" value="'+esc(v?.name||'')+'"></label>'+
 '<label><span class="label">Тип значения</span><select id="vtype" name="type" '+(v?'disabled':'')+'>'+opts(choices,v?.type||(fromPick&&temp.kind==='check'?'check':'text'))+'</select></label>'+
 '<div id="vformat"></div><label class="checkline"><input type="checkbox" name="required" '+(v?.required?'checked':'')+'>Обязательно для заполнения</label>'+
 '<details '+(v?.note?'open':'')+'><summary class="desc">Пояснение для разработчика</summary><textarea name="note" rows="2" maxlength="400">'+esc(v?.note)+'</textarea></details>',
 v?'Сохранить':fromPick?'Создать и разместить':'Создать',form=>{
  const name=form.get('name').trim().replace(/\s+/g,' ')
  const key=s=>s.trim().replace(/\s+/g,' ').toLowerCase().replace(/ё/g,'е')
  if(!name||vars().some(w=>w!==v&&key(w.name)===key(name))){
   const t=$('#vname');t.setCustomValidity(!name?'Введите название':'Такая переменная уже существует');t.reportValidity();t.oninput=()=>t.setCustomValidity('');return
  }
  const id=v?.id||'v-'+uid()
  const item={id,source:'extra.docwiz-'+id,name,type:v?.type||form.get('type'),
   format:form.get('format')||undefined,wrap:form.has('wrap'),required:form.has('required'),note:form.get('note').trim(),custom:true}
  mark()
  if(v)Object.assign(v,item)
  else doc.vars.unshift(item)
  modal.close()
  changed(v?doc.fields.filter(f=>f.v===v.id).map(f=>f.p):[])
  if(v)return
  if(fromPick)choose(id)
  else setTool(isCheck(item)?'check':'text',id)
 })
 const format=()=>{
  const type=$('#vtype').value
  $('#vformat').innerHTML=type==='text'?'<label class="checkline"><input type="checkbox" name="wrap" '+(v?.wrap?'checked':'')+'>Многострочный вывод</label>':
   type==='date'||type==='number'?'<label><span class="label">Формат показа</span><select name="format">'+opts(type==='date'?project.dateFormats:project.numberFormats,v?.format)+'</select></label>':''
 }
 $('#vtype').onchange=format
 format()
}

function inputVal(v,data){
 const a=data[v.id],label='name="'+esc(v.id)+'" id="iv-'+esc(v.id)+'" data-key="'+esc(v.id)+'" aria-label="'+esc(v.name)+'"'
 if(v.type==='date')return '<input type="text" '+label+' placeholder="ДД.ММ.ГГГГ" value="'+esc(a)+'">'
 if(v.type==='number')return '<input type="number" '+label+' value="'+esc(a)+'" step="any">'
 if(isCheck(v))return '<select '+label+'>'+opts({'':'Не задано',true:'Да',false:'Нет'},a??'')+'</select>'
 return '<textarea rows="'+Math.min(4,Math.max(1,String(a??'').split('\n').length))+'" wrap="soft" '+label+' placeholder="Введите пример">'+esc(a)+'</textarea>'
}

let dataDraft
function collectInputs(){
 const changes=dataDraft.profiles[dataDraft.active] ||= {}
 for(const n of $$('[data-key]',modal)){
  if(n.value===n.dataset.initial)continue
  const type=variable(n.dataset.key).type
  changes[n.dataset.key]=n.value===''?'':type==='check'?n.value==='true':type==='number'?Number(n.value):n.value
 }
}
function dataWindow(missing=[],focus=null,keep=false){
 const list=used().filter(v=>!v.static)
 for(const v of doc.vars)if(!list.includes(v))list.push(v)
 const pri=v=>missing.includes(v.id)?0:v.id===focus?1:v.custom?2:3
 list.sort((a,b)=>pri(a)-pri(b))
 if(!keep)dataDraft={active:doc.activeProfile,profiles:clone({...doc.profiles,[doc.activeProfile]:doc.data}),imported:clone(doc.importedProfiles)}
 const profileTitles={...project.profiles,...Object.fromEntries(Object.entries(dataDraft.imported).map(([id,value])=>[id,value.title]))}
 const working={...doc,importedProfiles:dataDraft.imported,activeProfile:dataDraft.active,data:dataDraft.profiles[dataDraft.active]||{}}
 const current=project.values(working)
 dialog('Тестовые данные',
 '<p class="desc">'+(missing.length?'Заполните обязательные поля, чтобы проверить документ.':'Примеры сохраняются в этом шаблоне. Используйте вымышленные данные.')+'</p>'+
 '<label><span class="label">Набор примеров</span><select id="profile">'+opts(profileTitles,dataDraft.active)+'</select></label>'+
 '<div class="row">'+search('dsearch','Найти переменную')+btn('importProfile','Импорт примера','FileUp','link')+'</div><div id="inputs">'+
 (list.map(v=>'<div class="dataitem" data-name="'+esc([v.name,v.source].join(' ').toLowerCase())+'"><div class="row"><label class="label" for="iv-'+esc(v.id)+'">'+esc(v.name)+
 (v.required?' <span class="warn">*</span>':'')+(v.custom?' <span class="badge">Новая</span>':'')+'</label>'+
 (/адрес/i.test(v.name)?btn('long/'+v.id,'Длинный пример','','link'):'')+
 btn('resetOne/'+v.id,'','RotateCcw','icon','title="Вернуть исходное значение" aria-label="Вернуть исходное значение"')+
 '</div>'+inputVal(v,current)+(missing.includes(v.id)?'<small class="warn">Укажите значение</small>':'')+'</div>').join('')||
 '<p class="desc">Добавьте переменные на бланк.</p>')+'</div>'+
 btn('resetData','Вернуть исходные примеры','RotateCcw','link'),
 'Применить и проверить',()=>applyData(true),560,btn('storeData','Сохранить','','outline')+'<span class="grow"></span>')
 for(const input of $$('[data-key]',modal))input.dataset.initial=input.value
 $('#dsearch').oninput=e=>$$('.dataitem').forEach(el=>el.hidden=!el.dataset.name.includes(e.target.value.trim().toLowerCase()))
 $('#profile').onchange=e=>{collectInputs();dataDraft.active=e.target.value;dataWindow([],null,true)}
 if(missing.length||focus)document.getElementById('iv-'+(missing[0]||focus))?.focus()
}

function validateDates(){
 for(const n of $$('[data-key]',modal)){
  if(variable(n.dataset.key).type!=='date'||!n.value)continue
  const ru=n.value.trim().match(/^(\d{2})\.(\d{2})\.(\d{4})$/)
  const iso=n.value.trim().match(/^(\d{4})-(\d{2})-(\d{2})$/)
  const date=ru?[+ru[3],+ru[2],+ru[1]]:iso?[+iso[1],+iso[2],+iso[3]]:null
  const calendar=new Date(0)
  if(date)calendar.setUTCFullYear(date[0],date[1]-1,date[2])
  if(!date||calendar.getUTCFullYear()!==date[0]||calendar.getUTCMonth()+1!==date[1]||calendar.getUTCDate()!==date[2]){
   n.setCustomValidity('Введите существующую дату в формате ДД.ММ.ГГГГ.')
   n.reportValidity()
   n.addEventListener('input',()=>n.setCustomValidity(''),{once:true})
   return false
  }
 }
 return true
}

function applyData(check){
 if(!$('form',modal).reportValidity()||!validateDates())return
 collectInputs()
 mark()
 doc.profiles=dataDraft.profiles
 doc.importedProfiles=dataDraft.imported
 doc.activeProfile=dataDraft.active
 doc.data=doc.profiles[doc.activeProfile]||{}
 modal.close()
 mode='edit'
 changed([])
 if(check)preview()
 else toast('Примеры сохранены в шаблоне')
}
function uploadPDF(mode){uploadMode=mode;file.value='';file.click()}
file.onchange=async()=>{
 const obj=file.files?.[0];if(!obj)return
 const upload=uploadMode
 if(upload==='replace')stale()
 busy('Проверяем PDF…')
 try{
 const bytes=new Uint8Array(await obj.arrayBuffer()),pdf=await readPDF(bytes),sz=await loadDims(pdf)
 await paint(pdf,0,document.createElement('canvas'),300)
 const name=obj.name.replace(/\.pdf$/i,'')
 await pdf.destroy()
 busy()
 if(upload==='match'){
  if(await openImported(pdfImport,bytes,obj.name))pdfImport=null
  return
 }
 if(upload==='create'){
 dialog('Новый шаблон',`<p class="small">${esc(obj.name)} · ${sz.length} стр.</p><label><span class="label">Название шаблона</span><input required name="title" value="${esc(name)}" maxlength="100"></label><label><span class="label">Для кого</span><select name="client">${opts({individual:'Физические лица',company:'Организации',all:'Все клиенты'},'individual')}</select></label>`,'Создать шаблон',fd=>{
 modal.close();openDoc(project.create(bytes,fd.get('title').trim()||name,obj.name,sz,fd.get('client')))})
 }else{modal.close();await updateForm(bytes,obj.name,sz)}
 }catch(e){errorMsg(e)}
}
function choice(action,title,text,ico){return `<button type="button" class="choice" data-a="${action}"><span class="tile">${icon(ico,21)}</span><span class="grow">${title}<small>${text}</small></span></button>`}
function replaceDialog(){
 dialog('Обновить PDF',`<p class="desc">Разметка останется на прежних местах. Переместите поля вручную и проверьте страницы. Предыдущая редакция сохранится в шаблонах.</p>
 ${isDemo()?choice('changedDemo',doc.demo===2?'Вернуть исходный бланк':'Попробовать новую редакцию',doc.demo===2?'Без строки «Место рождения»':'В таблице появится строка «Место рождения». Поля ниже нужно сдвинуть.','FileStack'):''}
 ${choice('uploadNew','Выбрать другой PDF','Открыть файл с компьютера','Upload')}`)
}
async function updateForm(bytes,filename,sz,demo){
 if(!await save())return
 const next=project.replacement(doc,bytes,filename,sz,demo)
 if(await openDoc(next,0))toast('Создана редакция '+next.rev+'. Проверьте расположение полей.')
}
async function updateSample(){
 const demo=doc.demo===1?2:1,filename='IIS_v'+demo+'.pdf'
 try{
  stale()
  modal.close()
  const bytes=await project.fetchPdf('../assets/document-manager-samples/'+filename)
  const pdf=await readPDF(bytes), sizes=await loadDims(pdf)
  await pdf.destroy()
  await updateForm(bytes,filename,sizes,demo)
 }catch(error){errorMsg(error)}
}
function missingDialog(){
 const list=doc.fields.filter(f=>f.p<0)
 dialog('Требуют размещения',`<p class="desc">Эти поля не поместились на новом PDF. Выберите страницу и переместите поля или уберите их с бланка.</p>${list.map(f=>`<label class="checkline"><input type="checkbox" name="fields" value="${f.id}" checked>${esc(variable(f.v).name)} · стр. ${f.was+1}</label>`).join('')}<label><span class="label">Целевая страница</span><select name="target">${opts(Object.fromEntries(dims.map((_,i)=>[i,'Страница '+(i+1)])),pg)}</select></label>`,'Разместить',fd=>{
 const arr=list.filter(f=>fd.getAll('fields').includes(f.id));if(!arr.length)return
 moveGroup(Number(fd.get('target')),arr)
 },496,btn('removeMissing','Убрать','','danger')+'<span class="grow"></span>')
}
async function review(){
 doc.pending=doc.pending.filter(p=>p!==pg);save()
 if(doc.pending.length){let to=doc.pending.find(p=>p>pg)??doc.pending[0];goPage(to)}
 else {doc.review=false;save();render();toast('Все страницы просмотрены. Можно проверить заполнение.')}
}
async function oldPage(){
 try{
 const prev=await storageApi.open(doc.previous)
 project.migrateGeometry(prev)
 const names=new Map(project.variables(prev).map(v=>[v.id,v.name]))
 const s=await readPDF(await getBytes(prev)),sz=await loadDims(s)
 let i=Math.min(pg,sz.length-1)
 dialog('Прежняя редакция',`<label class="row"><span class="desc">Редакция ${prev.rev}</span><select style="width:155px" id="oldPage">${opts(Object.fromEntries(sz.map((_,n)=>[n,'Страница '+(n+1)])),i)}</select></label><div class="mini" id="oldMini" style="width:100%;margin-bottom:7px"><canvas></canvas><div class="minimarks"></div></div>`,'К новой редакции',()=>modal.close(),720)
 $('footer [data-a="close"]').remove()
 modal.addEventListener('close',()=>s.destroy(),{once:true})
 const show=()=>{let stage=$('#oldMini');stage.style.aspectRatio=sz[i].w+'/'+sz[i].h
 let cv=document.createElement('canvas');$('canvas',stage).replaceWith(cv)
 paint(s,i,cv,1370)
 $('.minimarks',stage).innerHTML=prev.fields.filter(f=>f.p===i).map(f=>`<div style="${getPos(f,sz[i])};font-size:clamp(8px,1vw,12px);padding:1px 5px;color:#5133ad;overflow:hidden;white-space:nowrap">${esc(names.get(f.v))}</div>`).join('')}
 $('#oldPage').onchange=e=>{i=+e.target.value;show()};show()
 }catch(e){errorMsg(e)}
}
function showMenu(){
 if($('.menu')){$('.menu').remove();return}
 const el=document.createElement('div');el.className='menu'
 el.innerHTML=btn('home','Все шаблоны','Files')+btn('rename','Переименовать','PencilLine')+btn('create','Создать из PDF','FilePlus2')+
 (mode==='edit'?btn('replace','Обновить PDF','Replace'):'')+btn('blank','Скачать бланк','FileDown')+
 (doc.previous?btn('old','Предыдущая редакция','History'):'')+btn('save','Сохранить','CloudCheck')+btn('copy','Скачать копию проекта','FileDown')+'<div class="line"></div>'+btn('technical','Детали для разработчика','Info')
 el.style.left=clamp($('.title').getBoundingClientRect().left,8,innerWidth-246)+'px';root.append(el)
}
function download(data,name,type='application/pdf'){
 let href=URL.createObjectURL(new Blob([data],{type})),a=document.createElement('a');a.href=href;a.download=name.replace(/[\\/:?"<>|*]/g,'-');a.click();setTimeout(()=>URL.revokeObjectURL(href),30000)
}
function problemsWindow(problems){
 dialog('Проверьте заполнение',
 '<div class="dataitem">'+problems.map(problem=>{
  const f=doc.fields.find(item=>item.id===problem.fieldId)
  const title=f?'Страница '+(f.p+1)+' · '+variable(f.v)?.name:problem.page!=null?'Страница '+(problem.page+1):'Проверка документа'
  return '<p><strong>'+esc(title)+'</strong><br><span class="desc">'+esc(problem.message)+'</span></p>'+
   (f?btn('problem/'+f.id,'К полю на бланке','LocateFixed','outline block'):'')
 }).join('')+'</div>'+btn('data','Изменить тестовые данные','Database','outline block'))
}
function normalizeProblem(problem){
 const f=doc.fields.find(item=>item.id===problem.fieldId)
 if(!f)return problem
 const name=variable(f.v)?.name||''
 const text=String(problem.message||'')
 return {...problem,message:text.replaceAll(f.id,name).replaceAll(f.v,name)}
}

async function preview(){
 if(missingFields().length)return missingDialog()
 if(needsRules().length)return action('ruleNext')
 const incomplete=doc.fields.find(f=>{
  if(!requiresCell(f))return false
  const cell=cellRecord(f)
  return !cell||cell.page!==f.p||cell.source!==variable(f.v)?.source||cell.reviewStatus!=='approved'
 })
 if(incomplete){
  activate(incomplete)
  return editCell(incomplete)
 }
 if(!doc.fields.length){
  dialog('Добавьте первое поле','<p class="desc">Выберите переменную из списка или создайте свою и разместите на бланке.</p>'+btn('propsOn','Открыть переменные','PanelRight','primary block'))
  return
 }
 stale()
 const activeDoc=doc, run=++previewRun
 const current=()=>doc===activeDoc&&run===previewRun&&mode!=='home'
 const engine=window.CRMDocumentEngine.overlayRenderer
 const uri=URL.createObjectURL(new Blob([doc.bytes],{type:'application/pdf'}))
 checking=true
 busy('Формируем заполненный PDF…',true)
 try{
  if(mode==='edit')rememberView()
  const template=project.mapping(doc,uri)
  const payload=project.payloadFor(doc,template)
  const options={validatePayload:true}
  const report=await engine.preflight(template,payload,options)
  if(!current())return
  if(!report.ok){
   const missing=report.overflows.filter(problem=>problem.reason==='missing'||/обязательн|не заполнен/i.test(problem.message))
     .map(problem=>doc.fields.find(f=>f.id===problem.fieldId)?.v).filter(Boolean)
   if(missing.length)dataWindow([...new Set(missing)])
   else problemsWindow(report.overflows.map(normalizeProblem))
   return
  }
  let fingerprint
  const pdf=await engine.render(template,payload,{...options,onPlan:plan=>{fingerprint=plan.fingerprint}})
  if(!current())return
  if(report.fingerprint!==fingerprint)throw new Error('Расчёт и печать дали разную разметку. Повторите проверку.')
  const bytes=new Uint8Array(await pdf.arrayBuffer()),view=await readPDF(bytes)
  if(!current()){await view.destroy();return}
  const sha=activeDoc.base.sourcePdfSha256
  if(report.templateSha256!=='sha256:'+sha){await view.destroy();throw new Error('Исходный PDF изменился. Откройте бланк и проверьте его снова.')}
  output={bytes,view,report,payload,sha,template}
  mode='preview'
  render()
  if(report.expansion?.length)toast('Рост строк учтён в заполненном PDF')
 }catch(error){
  if(current()){
   console.error(error)
   const field=doc.fields.find(f=>error.fieldId===f.id||error.message.includes(f.id+':'))
   if(field&&/not present in the payload/.test(error.message))dataWindow([field.v])
   else problemsWindow(error.overflows?.map(normalizeProblem)||[normalizeProblem({fieldId:field?.id,message:
    error.detail&&/[а-яё]/i.test(error.detail)?error.detail:field?'Проверьте размещение и правила печати для этого поля.':
    'Не удалось сформировать PDF. Проверьте исходный бланк и правила печати.'})])
  }
 }finally{
  URL.revokeObjectURL(uri)
  if(current()){checking=false;busy()}
 }
}
function zip(parts){
 const enc=new TextEncoder(),bufs=[],toc=[]
 let at=0,length=0,n=0
 for(const [name,body] of Object.entries(parts)){
 const data=body instanceof Uint8Array?body:enc.encode(typeof body==='string'?body:JSON.stringify(body,null,2))
 const path=enc.encode(name)
 let crc=-1
 for(const b of data){crc^=b;for(let i=0;i<8;i++)crc=(crc>>>1)^((crc&1)?0xedb88320:0)}
 const raw=new Uint8Array(30),v=new DataView(raw.buffer)
 v.setUint32(0,0x04034b50,true);v.setUint16(4,20,true);v.setUint16(6,0x800,true);v.setUint16(12,0x5821,true);v.setUint32(14,~crc,true);v.setUint32(18,data.length,true);v.setUint32(22,data.length,true);v.setUint16(26,path.length,true)
 bufs.push(raw,path,data)
 const cen=new Uint8Array(46),d=new DataView(cen.buffer)
 d.setUint32(0,0x02014b50,true);d.setUint16(4,20,true);cen.set(raw.slice(4),6);d.setUint32(42,at,true)
 toc.push(cen,path);length+=46+path.length;at+=30+path.length+data.length;n++
 }
 const end=new Uint8Array(22),v=new DataView(end.buffer)
 v.setUint32(0,0x06054b50,true);v.setUint16(8,n,true);v.setUint16(10,n,true);v.setUint32(12,length,true);v.setUint32(16,at,true)
 return new Blob([...bufs,...toc,end],{type:'application/zip'})
}
function handoff(){
 if(!output)return preview()
 if(missingFields().length)return missingDialog()
 if(needsRules().length)return action('ruleNext')
 if(doc.pending.length){
  dialog('Остались непроверенные страницы','<p class="desc">Просмотрите разметку на страницах '+doc.pending.map(x=>x+1).join(', ')+'.</p>'+
   btn('reviewNext','Открыть страницу','','primary block'))
  return
 }
 const result=output, current=doc
 const custom=used().filter(v=>v.custom)
 const prior=new Map((doc.priorPlacements||[]).map(f=>[f.id,f]))
 const modified=doc.fields.filter(f=>{const before=prior.get(f.id);return before&&['p','x','y','w','h','v'].some(key=>f[key]!==before[key])||!before&&f.raw&&f.edited})
 dialog('Передать шаблон','<div class="success">'+icon('CircleCheck',20)+'Заполненный PDF готов</div>'+
  '<div><h3>'+esc(doc.name)+'</h3><p class="small">Редакция '+doc.rev+' · Страниц '+dims.length+' · Полей '+doc.fields.length+'</p></div>'+
  '<p class="desc">В архив войдут бланк, разметка, список новых переменных, заполненный PDF и использованные тестовые данные.</p>'+
  (custom.length?'<div><b class="label">Нужно подключить в CRM</b>'+custom.map(v=>'<div class="flex">'+tile(v)+'<span class="desc">'+esc(v.name)+' · '+types[v.type]+'</span></div>').join('')+'</div>':'')+
  (modified.length||doc.removed.length?'<details><summary>Изменения разметки · '+(modified.length+doc.removed.length)+'</summary>'+
   modified.map(f=>'<p class="small">'+esc(variable(f.v)?.name||'Поле')+' · стр. '+(f.p+1)+'</p>').join('')+
   doc.removed.map(f=>'<p class="small">Убрано · '+esc(variable(f.v)?.name||'Поле')+'</p>').join('')+'</details>':'')+
  '<div class="attention">Проверьте перед передачей, что в заполненном PDF и тестовых данных используются вымышленные значения.</div>',
  'Скачать ZIP',()=>{
   if(result!==output||current!==doc||doc.pending.length)return
   try{
    download(zip(project.pack(doc,result)),doc.name+' — передача.zip','application/zip')
    modal.close();toast('Архив сформирован')
   }catch(error){toast(error.message)}
  },510,btn('data','Тестовые данные','Database','link')+'<span class="grow"></span>')
}
function goPage(i){pg=i;if(mode==='edit')selection=[];if(innerWidth<=965)showRail=false;if(innerWidth<=790)showProps=false;if(mode==='edit')rememberView();render(true)}
function conditionDialog(f){
 if(!f)return
 const existing=f.condition===undefined?f.raw?.showWhen:f.condition
 const options=Object.fromEntries([['','Всегда'],...vars().filter(v=>v.source&&!v.static).map(v=>[v.source,v.name])])
 if(existing?.source&&!Object.hasOwn(options,existing.source))options[existing.source]='Связанный источник мастера'
 if(existing&&(!Object.hasOwn(existing,'equals')||Array.isArray(existing.equals))){
  dialog('Условие печати','<p class="desc">Группа вариантов управляется связанным правилом DOC Wizard.</p>')
  return
 }
 dialog('Условие печати','<label><span class="label">Переменная</span><select name="source">'+
  opts(options,existing?.source||'')+'</select></label>'+
  '<label><span class="label">Печатать, если значение равно</span><input name="equals" value="'+
  esc(typeof existing?.equals==='boolean'?(existing.equals?'Да':'Нет'):existing?.equals??'')+'"></label>',
  'Сохранить',form=>{
   const source=form.get('source'),v=vars().find(item=>item.source===source),text=form.get('equals')
   if(source&&v?.type==='check'&&!/^(да|нет)$/i.test(text.trim())){toast('Для флажка укажите «Да» или «Нет».');return}
   if(source&&v?.type==='number'&&(text.trim()===''||!Number.isFinite(Number(text)))){toast('Укажите число.');return}
   mark()
   let equals=text
   if(v?.type==='check')equals=text.trim().toLowerCase()==='да'
   if(v?.type==='number')equals=Number(text)
   f.condition=source?{source,equals}:null
   f.edited=true
   modal.close()
   changed()
  })
}

function growthDialog(f){
 if(!f||checkField(f,variable(f.v)))return
 if(dims[pg].rotation){toast('Рост строки доступен для листа без поворота.');return}
 dialog('Рост строки таблицы','<p class="desc">Обведите всю строку таблицы. Затем укажите нижнюю границу подвижного блока и начало защищённой области.</p>'+
  '<p class="small">Граница разреза должна проходить по нижней линии строки. Контакты и подписи внутри подвижного блока сдвинутся вместе с сеткой.</p>',
  'Указать границы',async()=>{
   modal.close()
   let pdf
   try{pdf=await PDFLib.PDFDocument.load(doc.bytes,{updateMetadata:false})}
   catch(error){toast('Не удалось прочитать границы исходного PDF.');return}
   const ask=(hint,done)=>{
    geometryPick={hint,done}
    tool='text'
    render()
   }
   ask('Обведите строку целиком от верхней левой до нижней правой границы',row=>{
    if(!row.w||!row.h||row.x>f.x+2||row.x+row.w<f.x+f.w-2||row.y+row.h<f.y+f.h-2){
     tool='pointer';render();toast('Рамка строки должна включать выбранное поле.');return
    }
    ask('Щёлкните сразу после последней строки или подписи, которую можно сдвигать',(_,lower)=>{
     ask('Щёлкните перед фиксированным колонтитулом или другой защищённой областью',(_,footer)=>{
      const insertion=window.CRMDocumentEngine.pageExpander.nearestGridRule(pdf.getPage(pg),row)
      if(insertion==null){render();toast('На нижней границе рамки не найдена линия таблицы. Обведите строку точнее.');return}
      const step=Math.ceil(f.size*1.2*100)/100
      const gap=footer.y-lower.y
      if(lower.y<=insertion||gap<step){
       render();toast('После подвижного блока нет места для дополнительной строки.');return
      }
      mark()
      f.fixed=false;f.grow=true;f.wrap=true;f.edited=true;f.layoutEdited=true;f.needsRule=false
      f.growth={
       page:pg,insertionTop:insertion,shiftFromTop:insertion,shiftToTop:lower.y,
       bottomReserve:gap,maxExtraRows:Math.floor(gap/step),rowHeight:step,maxFontSize:f.size,
       lineStyle:'table-row',reviewStatus:'approved',rowLeft:row.x,rowWidth:row.w,
       borders:{left:false,right:false,top:false,bottom:false},
       continuousGrid:true,
       line:{left:f.x,width:f.w,baselineOffset:f.size,ruleThickness:.5}
      }
      if(doc.base.pageLayout?.[pg]&&!doc.replaced){
       const layout=doc.base.pageLayout[pg]
       if(!layout.anchors.includes(f.id))layout.anchors.push(f.id)
       delete f.growth.bottomReserve
       delete f.growth.shiftToTop
      }
      changed()
     })
    })
   })
  })
}

async function openImported(data, bytes, filename){
 try{
  const verified=await project.sha(bytes)
  if(data.sourcePdfSha256&&data.sourcePdfSha256.replace(/^sha256:/,'')!==verified)throw new Error('Выбранный PDF отличается от исходника проекта.')
  const opened=project.fromFile(data,bytes,filename)
  if(await openDoc(opened)){modal.close();return true}
 }catch(error){console.warn(error.message);toast(error.message)}
}

function chooseImport(mode){
 dialogReturn=mode
 importInput.value=''
 importInput.click()
}

importInput.onchange=async()=>{
 const file=importInput.files?.[0]
 if(!file)return
 try{
  const data=JSON.parse(await file.text())
  if(dialogReturn==='profile'){
   if(data.schemaVersion!==1||!data.synthetic||!Array.isArray(data.profiles)||!data.profiles.length||
      data.templateId&&data.templateId!==doc.base.templateId)throw new Error('Пример не соответствует открытому шаблону.')
   collectInputs()
   for(const entry of data.profiles){
    if(!entry.payload||typeof entry.payload!=='object')throw new Error('В примере отсутствуют значения.')
    const key='import-'+uid()
    dataDraft.imported[key]={title:entry.title||'Импортированный пример',payload:entry.payload}
    dataDraft.active=key
   }
   dataWindow([],null,true)
   return
  }
  if(data.embeddedPdf)return openImported(data,storageApi.fromBase64(data.embeddedPdf),data.sourcePdf?.name)
  const builtIn=project.templates.find(template=>template.id===data.templateId)
  if(builtIn&&data.sourcePdf?.committed){
   const bytes=await project.fetchPdf(builtIn.url)
   if(!data.sourcePdfSha256||data.sourcePdfSha256===await project.sha(bytes))return openImported(data,bytes)
  }
  pdfImport=data
  uploadMode='match'
  dialog('Выберите исходный PDF','<p class="desc">Укажите бланк, который использовался при сохранении проекта.</p>',
   'Выбрать PDF',()=>uploadPDF('match'))
 }catch(error){toast(error.message)}
}
function dismiss(){modal.close();$('.menu')?.remove()}
function action(a,b,el){
 switch(a){
 case 'issues':return problemsWindow(pageIssues)
 case 'ownership':return editCell(selected()[0])
 case 'menu':return showMenu()
 case 'home':return home()
 case 'browse':return browse()
 case 'open':modal.close();return storageApi.open(b).then(d=>openDoc(d,0,true)).catch(error=>toast(error.message))
 case 'catalog':modal.close();return project.supplied(b).then(d=>openDoc(d)).catch(error=>toast(error.message))
 case 'demo':modal.close();return project.sample().then(d=>openDoc(d)).catch(error=>toast(error.message))
 case 'save':rememberView();return save()
 case 'copy':{const data={...project.projectFile(doc),embeddedPdf:storageApi.toBase64(doc.bytes)};download(JSON.stringify(data,null,2),doc.name+'.builder.json','application/json');break}
 case 'import':return chooseImport('project')
 case 'importProfile':return chooseImport('profile')
 case 'create':return uploadPDF('create')
 case 'close':dismiss();break
 case 'replace':return replaceDialog()
 case 'changedDemo':return updateSample()
 case 'uploadNew':modal.close();return uploadPDF('replace')
 case 'pg':return goPage(+b)
 case 'old':return oldPage()
 case 'rename':dialog('Название шаблона',`<input name="name" aria-label="Название шаблона" maxlength="100" required autofocus value="${esc(doc.name)}">`,'Сохранить',fd=>{mark();doc.name=fd.get('name').trim()||doc.name;modal.close();if(mode==='preview')mode='edit';changed([])});break
 case 'technical':
 dialog('Детали для разработчика','<p class="desc">Ключ шаблона: '+esc(doc.base.templateId)+'</p><p class="desc">SHA-256: '+esc(doc.base.sourcePdfSha256)+'</p>'+
  '<div class="scroll">'+used().map(v=>'<p class="small">'+esc(v.name)+' · '+esc(v.source)+'</p>').join('')+'</div>')
 break
 case 'rail':showRail=!showRail;if(showRail&&innerWidth<=790)showProps=false;render();break
 case 'propsOn':modal.close();showProps=true;render();break
 case 'props':showProps=!showProps;if(showProps&&innerWidth<=965)showRail=false;render();break
 case 'clear':selection=[];if(innerWidth<=790)showProps=false;render();break
 case 'tool':setTool(tool===b?'pointer':b);break
 case 'labels':case 'values':showValues=a==='values';render();break
 case 'fit':case 'zoomreset':case 'zoomin':case 'zoomout':{
 let sc=$('.stage'),available=sc.clientWidth-2*parseFloat(getComputedStyle(sc).paddingLeft)
 let current=$('.page').clientWidth
 zoom=a==='fit'?available/Math.min(available,dims[pg].w*1.35):a==='zoomreset'?1:clamp(Math.round((zoom+(a==='zoomin'?.15:-.15))*100)/100,.4,4)
 render();let view=$('.stage');view.scrollTop*=$('.page').clientWidth/current;break}
 case 'allVars':{
  const scope=modal.open?$('#pickScope'):$('#scope')
  scope.value='all';scope.onchange();break}
 case 'group':{let rows=el.nextElementSibling;rows.hidden=!rows.hidden;if(!modal.open)closedGroups[b]=rows.hidden;el.querySelector('svg').outerHTML=icon(rows.hidden?'ChevronRight':'ChevronDown',15);break}
 case 'place':{const list=doc.fields.filter(f=>f.v===b&&f.p>=0);if(list.length){dialog('Места в документе',list.map(f=>btn('select/'+f.id,'Страница '+(f.p+1),'LocateFixed','outline block')).join('')+btn('placeHere/'+b,'Разместить ещё','Plus','primary block'));break}action('placeHere',b);break}
 case 'placeHere':modal.close();if(!variable(b).static)setTool(isCheck(variable(b))?'check':'text',b);break
 case 'new':newVariable();break
 case 'newPick':newVariable(true);break
 case 'renameVar':newVariable(false,true);break
 case 'select':case 'problem':modal.close();mode='edit';activate(doc.fields.find(f=>f.id===b));break
 case 'ruleNext':modal.close();mode='edit';if(needsRules().length)activate(needsRules()[0]);break
 case 'growth':return growthDialog(selected()[0])
 case 'condition':return conditionDialog(selected()[0])
 case 'keepFlow':{const f=selected()[0];mark();f.needsRule=false;changed();break}
 case 'fixed':{const f=selected()[0];if(f.sourceDependent)return toast('Этот блок зависит от исходного текста. Уберите его с бланка или используйте прежнюю редакцию.');mark();f.fixed=true;f.grow=false;f.needsRule=false;f.edited=true;f.layoutEdited=true;delete f.growth;changed();break}
 case 'rebind':temp={rebind:true,kind:checkField(selected()[0],variable(selected()[0].v))?'check':'text'};pick();break
 case 'choose':choose(b);break
 case 'magnet':snapping=!snapping;render();break
 case 'arrange':{
  const arr=selected(),anchor=arr.find(f=>f.id===selection[0])
  const changes=magnet.arrange(arr,anchor,b,dims[pg])
  if(!changes)return toast('Недостаточно места для выравнивания. Проверьте границы и расположение полей.')
  applyPlacement(changes);break}
 case 'undo':case 'redo':historyGo(a==='undo');break
 case 'below':{
 const y=Math.min(...selected().map(f=>f.y))
 setSel(pgFields().filter(f=>f.y>=y-.01).map(f=>f.id))
 toast('Выделено полей · '+selection.length)
 break}
 case 'duplicate':duplicate();break
 case 'remove':remove();break
 case 'review':review();break
 case 'missing':missingDialog();break
 case 'removeMissing':{let ids=new FormData($('form',modal)).getAll('fields');if(ids.length){modal.close();selection=ids;remove()}break}
 case 'data':dataWindow([],selected()[0]?.v);break
 case 'long':{const input=document.getElementById('iv-'+b);input.value=longAddress;input.focus();break}
 case 'resetOne':collectInputs();delete dataDraft.profiles[dataDraft.active][b];dataWindow([],b,true);break
 case 'resetData':dataDraft.profiles[dataDraft.active]={};dataWindow([],null,true);break
 case 'storeData':applyData(false);break
 case 'check':return preview()
 case 'edit':mode='edit';pg=doc.view?.page??pg;zoom=doc.view?.zoom??zoom;selection=doc.view?.selection??selection;render();break
 case 'pdf':if(output)download(output.bytes,doc.name+' — пример.pdf');else preview();break
 case 'blank':getBytes(doc).then(bytes=>download(bytes,doc.name+' — бланк.pdf'));break
 case 'reviewNext':modal.close();mode='edit';goPage(doc.pending[0]);break
 case 'handoff':handoff();break
 }
}
document.addEventListener('click',e=>{
 const button=e.target.closest('button[data-a]')
 if(button?.dataset.a!=='menu')$('.menu')?.remove()
 if(!button)return
 const [a,b]=button.dataset.a.split('/')
 action(a,b,button)
})
document.addEventListener('keydown',e=>{
 if(gesture){if(e.key==='Escape')gesture.cancel();else if(e.key==='Alt')gesture.alt(true);return}
 if(modal.open||mode==='home'||e.target.matches('input,textarea,select')||!$('#loading').hidden&&!checking)return
 if(e.key==='Escape'){$('.menu')?.remove();if(mode==='preview'){action('edit')}else setTool('pointer');return}
 if(e.key==='PageUp'||e.key==='PageDown'){e.preventDefault();goPage(clamp(pg+(e.key==='PageUp'?-1:1),0,dims.length-1));return}
 if(mode!=='edit')return
 if(e.key==='Enter'&&e.target.dataset.id){activate(doc.fields.find(f=>f.id===e.target.dataset.id));return}
 if(e.ctrlKey||e.metaKey){
 if(e.code==='KeyZ'||e.code==='KeyY'){e.preventDefault();historyGo(e.code==='KeyZ'&&!e.shiftKey)}
 if(e.code==='KeyC'&&selection.length){clipboard=clone(selected());toast('Скопировано полей · '+clipboard.length)}
 if(e.code==='KeyV'&&clipboard.length)duplicate(clipboard)
 if(e.code==='KeyD'&&selection.length){e.preventDefault();duplicate()}
 if(e.code==='KeyA'){e.preventDefault();setSel(pgFields().map(f=>f.id))}
 return}
 if(!selection.length)return
 if(['Backspace','Delete'].includes(e.key)){e.preventDefault();remove();return}
 if(e.key.startsWith('Arrow')){
  e.preventDefault()
  const arr=selected(),step=e.shiftKey?10:1
  if(!arr.every(magnet.movable))return toast('Положение поля задаёт текстовый блок. Выберите свободные поля.')
  const place=magnet.prepare(dims[pg],1,pg,[])
  applyPlacement(magnet.move(place,arr[0],arr,e.key==='ArrowRight'?step:e.key==='ArrowLeft'?-step:0,e.key==='ArrowDown'?step:e.key==='ArrowUp'?-step:0,false))
 }
})
let resizeTimer,prevW=innerWidth
window.addEventListener('resize',()=>{clearTimeout(resizeTimer);resizeTimer=setTimeout(()=>{if(mode==='home'||!doc)return
 if((innerWidth<=790)!==(prevW<=790))showProps=innerWidth>790
 if((innerWidth<=965)!==(prevW<=965))showRail=innerWidth>965
 prevW=innerWidth;render()},110)})
async function init(){
 try{
  if(!globalThis.crypto?.subtle||!globalThis.EventSource||!Map.prototype.getOrInsertComputed||!Uint8Array.prototype.toHex)throw new Error('Откройте редактор в актуальной версии Microsoft Edge или Google Chrome.')
  PDF.GlobalWorkerOptions.workerSrc=new URL('../../vendor/pdfjs/pdf.worker.mjs',import.meta.url).href
  await storageApi.connect()
  await home()
 }catch(error){
  console.error(error);busy()
  root.innerHTML='<div class="pad">Редактор не открылся. '+esc(error.message)+'</div>'
 }
}
init()
