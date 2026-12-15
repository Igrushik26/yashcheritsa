/* ===================================================================
   api.js — внешние интерфейсы: всё, что выходит за пределы состояния.
   Журнал ошибок и глобальный перехват, выгрузка файлов (JSON, CSV), голос (speechSynthesis/Audio),
   уведомления. Сервера нет — здесь же появится обмен с сервером (Step 3).
   privacy: журнал ошибок хранится только в localStorage этого устройства, никуда не отправляется.
   =================================================================== */

const ERR_KEY=STORE+'.errors';
const ERR_MAX=50;
function getErrors(){
 try{const a=JSON.parse(localStorage.getItem(ERR_KEY)||'[]');
  return Array.isArray(a)?a.filter(x=>x&&typeof x==='object').slice(-ERR_MAX):[]}catch(e){return []}}
function errCount(){return getErrors().length}
/* Единственная точка записи ошибок: никогда не бросает исключение, чтобы не зациклить перехват. */
function logError(o){
 try{
  const e={t:Date.now(),...o};
  e.type=String(e.type||'error');
  e.msg=String(e.msg||'Неизвестная ошибка').slice(0,500);
  e.src=String(e.src||'').slice(0,300);e.line=+e.line||0;e.col=+e.col||0;
  e.stack=String(e.stack||'').slice(0,3000);
  e.view=String(e.view||'');e.role=String(e.role||'');
  let list=[];try{const a=JSON.parse(localStorage.getItem(ERR_KEY)||'[]');if(Array.isArray(a))list=a}catch(_){}
  const last=list[list.length-1];
  if(last&&last.type===e.type&&last.msg===e.msg&&last.src===e.src&&last.line===e.line&&e.t-(+last.t||0)<10000){
   list.pop();e.n=(+last.n||1)+1} /* одинаковые подряд — одна запись со счётчиком повторов */
  list.push(e);
  if(list.length>ERR_MAX)list=list.slice(-ERR_MAX);
  try{localStorage.setItem(ERR_KEY,JSON.stringify(list))}
  catch(_){try{localStorage.setItem(ERR_KEY,JSON.stringify([e]))}catch(__){}} /* при переполнении — хотя бы последняя */
 }catch(_){}}
/* Выгрузка JSON-файла. Blob-URL освобождается сразу после скачивания (CLAUDE.md, правило 4). */
function downloadJSON(name,obj){
 const a=document.createElement('a');
 a.href=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json;charset=utf-8'}));
 a.download=name;a.click();
 setTimeout(()=>URL.revokeObjectURL(a.href),1000)}
function downloadErrors(){
 downloadJSON('yashcheritsa-oshibki-'+todayKey()+'.json',{app:'yash.v9',schema_version:SCHEMA_VERSION,exported_at:new Date().toISOString(),ua:navigator.userAgent,errors:getErrors()})}

/* ---------- глобальный перехват ошибок: только локальный журнал, без сети ---------- */
window.onerror=(msg,src,line,col,err)=>{
 logError({type:'error',msg:msg||'Неизвестная ошибка',src:src||'',line:line||0,col:col||0,stack:err&&err.stack||'',view:S.v,role:S.role})};
window.addEventListener('error',ev=>{ /* capture: не загрузился скрипт/модуль/шрифт/картинка */
 if(ev.target&&ev.target!==window&&ev.target.tagName)
  logError({type:'resource',msg:'Не загрузился ресурс: '+ev.target.tagName,src:ev.target.src||ev.target.href||'',view:S.v,role:S.role})},true);
window.onunhandledrejection=ev=>{
 const r=ev.reason;let msg='Неизвестная причина',stack='';
 try{if(r&&r.message)msg=String(r.message);else msg=String(r);stack=r&&r.stack?String(r.stack):''}catch(_){}
 logError({type:'rejection',msg:msg,stack:stack,view:S.v,role:S.role})};

/* ===================================================================
   Голос ящерицы: независимый слой озвучивания.
   Каждая реплика: id, событие, текст, подача (mood), аудиофайл.
   Если аудиофайл добавлен в VOICE_FILES — играет он; иначе системный голос браузера.
   Очередь с приоритетами, без наложения; паузы между однотипными репликами;
   без повторов одной фразы подряд; «спокойный режим» после ухудшения — без шуток и похвалы.
   =================================================================== */
/* Готовые файлы: положите в папку voice/ и впишите сюда, например: greet_1:'voice/greet_1.mp3' */
const VOICE_FILES={};
/* Тексты реплик вынесены в voice-lines.js → window.VOICE_LIB (подключён перед этим скриптом) */
/* приоритет: 3 — безопасность, 2 — инструкция/техника, 1 — счёт и ритм, 0 — болтовня */
const VPRIO={worse:3,lost:2,cam_frame:2,cam_setup:2,correct_pos:2,tech_fail:2,amplitude:2,amplitude_over:2,technique:2,tempo:2,say:2,skip:2,early:2,pause:2,resume:1,count:1,breath:1,cam_ready:2,start:1,step:1,finish:1,stage_up:1,greet:0,rep:0,back:0};
/* пауза между однотипными репликами, мс */
const VCOOL={rep:4000,tempo:9000,amplitude:9000,amplitude_over:12000,technique:9000,lost:7000,correct_pos:7000,cam_frame:6000,greet:60000,count:0,breath:0,say:0,worse:0};
const PRAISE=['rep','finish','stage_up','greet','back'];
const V={cur:null,q:[],tok:0,last:null,lastId:{},cool:{},audio:null};
let VOICE=null;
function pickVoice(){if(VOICE||!('speechSynthesis' in window))return VOICE;const v=speechSynthesis.getVoices().filter(x=>/^ru/i.test(x.lang));
 VOICE=['Milena','Alena','Katya','Svetlana','Ekaterina','Dariya','Google русский','Yuri','Pavel'].map(p=>v.find(x=>x.name.includes(p))).find(Boolean)||v[0]||null;return VOICE}
if('speechSynthesis' in window)speechSynthesis.onvoiceschanged=()=>{VOICE=null};
function caption(t){const c=$('#cap');if(!c||!t)return;c.textContent=t;c.hidden=false;clearTimeout(caption.h);caption.h=setTimeout(()=>{c.hidden=true},Math.max(3500,t.length*70))}
/* главный вход: vSay(событие, {text, prio, mood, force}) */
function vSay(ev,o={}){
 const prio=o.prio??VPRIO[ev]??1;
 const vars=VOICE_LIB.filter(x=>x.ev==ev);
 let it=vars.length>1?pick(vars.filter(x=>x.id!==V.lastId[ev]))||vars[0]:vars[0];
 const text=o.text||(it&&it.text);if(!text)return;
 const mood=o.mood||(it&&it.mood)||'calm';
 if(isCalm()&&(PRAISE.includes(ev)||mood=='joy'))return;            /* после ухудшения — без похвалы и шуток */
 if(prio>=2)caption(text);                                          /* важное всегда дублируется текстом */
 if(!S.vs.on)return;
 if(!o.force){const f=S.vs.freq;if(f=='rare'&&prio<2&&ev!='count'&&ev!='breath')return;if(f=='normal'&&prio==0&&Math.random()<.5)return;
  const cd=VCOOL[ev]??3500;if(cd&&Date.now()-(V.cool[ev]||0)<cd)return}
 V.cool[ev]=Date.now();if(it)V.lastId[ev]=it.id;
 const item={id:o.text?null:it&&it.id,ev,text,prio,mood};
 if(prio>=2)V.last=item;
 if(V.cur){if(prio>V.cur.prio){vHalt();vPlay(item)}
  else if(prio>=1){if(['count','breath'].includes(ev))V.q=V.q.filter(q=>q.ev!==ev); /* новый счёт заменяет старый */
   V.q.push(item);V.q.sort((a,b)=>b.prio-a.prio);V.q=V.q.slice(0,3)}                  /* важное не вытесняется счётом */
  return}
 vPlay(item)}
function vHalt(){V.tok++;V.cur=null;try{speechSynthesis.cancel()}catch(e){}if(V.audio){try{V.audio.pause()}catch(e){}V.audio=null}}
function vStop(){V.q=[];vHalt()}
function vPlay(it){const tok=++V.tok;V.cur=it;let fin=false;
 const done=()=>{if(fin||tok!==V.tok)return;fin=true;V.cur=null;const n=V.q.shift();if(n)vPlay(n)};
 const file=it.id&&VOICE_FILES[it.id];
 if(file){const a=new Audio(file);let fell=false;a.volume=S.vs.vol;V.audio=a;a.onended=done;
  const fb=()=>{if(fell||tok!==V.tok)return;fell=true;V.audio=null;vTTS(it,tok,done)}; /* нет файла → системный голос, один раз */
  a.onerror=fb;a.play().catch(fb);return}
 vTTS(it,tok,done)}
function vTTS(it,tok,done){if(!('speechSynthesis' in window)){done();return}
 try{const u=new SpeechSynthesisUtterance(String(it.text).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu,''));const v=pickVoice();if(v)u.voice=v;u.lang='ru-RU';
  const m={joy:[1,1.08],calm:[.92,1],neutral:[.95,1],serious:[.85,.9]}[it.mood]||[.95,1];u.rate=m[0];u.pitch=m[1];u.volume=S.vs.vol;
  u.onend=done;u.onerror=done;speechSynthesis.speak(u);
  setTimeout(done,2500+String(it.text).length*110)}catch(e){done()}}  /* страховка, если браузер не прислал onend */
function vRepeat(){if(V.last){caption(V.last.text);vHalt();vPlay(V.last)}else toast('Пока нечего повторить')}
/* совместимость со старыми вызовами */
function lzSpeak(t,mood){vSay('say',{text:t,mood:mood=='happy'?'joy':mood=='sad'?'calm':mood||'calm',prio:mood=='happy'?0:2})}
function say(t){vSay('say',{text:t,prio:2,mood:'calm'})}
window.vSay=vSay;window.vStop=vStop;

/* ---------- выгрузка журнала для врача (CSV) ---------- */
function exportLog(){const cols=['day','time','n','plan','fact','st','src','hints','lost','camFail','noVideo','feel','note'];
 const H=['Дата','Время','Упражнение','Назначено','Факт','Статус','Подтверждение','Ошибки камеры','Потери кадра','Сбой камеры','Без видео','Самочувствие','Комментарий'];
 const v=(r,c)=>c=='st'?STL[r.st]:c=='src'?(SRC[r.src]||''):c=='hints'?hintTxt(r.hints):typeof r[c]=='boolean'?(r[c]?'да':''):r[c]??'';
 const csv=[H.join(';'),...S.log.map(r=>cols.map(c=>'"'+String(v(r,c)).replace(/"/g,'""')+'"').join(';'))].join('\r\n');
 const a=document.createElement('a');a.href=URL.createObjectURL(new Blob(['﻿'+csv],{type:'text/csv;charset=utf-8'}));a.download='yashcheritsa-zhurnal-'+todayKey()+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1000)}

/* ---------- данные пациента: скачать и восстановить ---------- */
function backupPayload(){return {app:'yash.v9',kind:BACKUP_KIND,exported_at:new Date().toISOString(),schema_version:SCHEMA_VERSION,owner_id:S.uid,data:snapshot()}}
function exportMyData(){downloadJSON('yashcheritsa-moi-dannye-'+todayKey()+'.json',backupPayload());toast('Файл с данными скачан. Храните его в надёжном месте')}
const BACKUP_MAX=5*1024*1024;
function restoreData(el){
 const f=el&&el.files&&el.files[0];if(!f)return;el.value='';
 if(f.size>BACKUP_MAX)return toast('Файл слишком большой для данных «Ящерицы»');
 f.text().then(t=>{let obj;try{obj=JSON.parse(t)}catch(e){return toast('Файл повреждён: это не JSON')}
  const when=obj&&obj.exported_at?new Date(obj.exported_at).toLocaleString('ru'):'неизвестной даты';
  if(!obj||obj.kind!==BACKUP_KIND)return toast('Это не файл данных «Ящерицы»');
  if(!confirm('Заменить данные на этом устройстве данными из файла от '+when+'?\nТекущие данные будут заменены (одна резервная копия останется на устройстве).'))return;
  const r=applyBackup(obj);if(!r.ok)return toast(r.msg);
  toast('Данные восстановлены. Перезапуск…');setTimeout(()=>location.reload(),600)},
  ()=>toast('Не удалось прочитать файл'))}

/* ---------- PWA: офлайн-работа, установка на экран, защита хранилища ----------
   Service worker работает только по HTTPS или на localhost; с file:// приложение открывается как раньше. */
const PWA={evt:null,persisted:null};
const isStandalone=()=>{try{return matchMedia('(display-mode: standalone)').matches||navigator.standalone===true}catch(e){return false}};
const isIOS=()=>/iPhone|iPad|iPod/i.test(navigator.userAgent||'')||(navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1);
function registerSW(){
 if(!('serviceWorker' in navigator))return;
 const local=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
 if(location.protocol!=='https:'&&!local)return;
 navigator.serviceWorker.register('sw.js').catch(e=>logError({type:'sw',msg:'Service worker не зарегистрирован: '+(e&&e.message||e)}))}
window.addEventListener('beforeinstallprompt',ev=>{ev.preventDefault();PWA.evt=ev;if(S.v==='settings')R()});
window.addEventListener('appinstalled',()=>{PWA.evt=null;toast('Ящерица установлена на экран');if(S.v==='settings')R()});
function installApp(){const ev=PWA.evt;if(!ev)return toast('Браузер пока не предлагает установку. Откройте меню браузера → «Установить приложение»');
 ev.prompt();ev.userChoice.then(c=>{if(c&&c.outcome==='accepted')PWA.evt=null;R()}).catch(()=>{})}
/* Просим браузер не очищать хранилище автоматически (Safari и режим экономии места). */
function requestPersist(){try{if(navigator.storage&&navigator.storage.persist)navigator.storage.persist().then(p=>{PWA.persisted=!!p}).catch(()=>{})}catch(e){}}
function checkPersist(){try{if(navigator.storage&&navigator.storage.persisted)navigator.storage.persisted().then(p=>{const ch=PWA.persisted!==!!p;PWA.persisted=!!p;if(ch&&S.v==='settings')R()}).catch(()=>{})}catch(e){}}

/* ---------- уведомления ---------- */
function lzNotify(t){toast('🦎 '+t);try{if('Notification' in window&&Notification.permission=='granted')new Notification('Ящерка',{body:t})}catch(e){}vSay('say',{text:t,prio:0,mood:'calm'})}
function askNotif(){try{Notification.requestPermission().then(p=>toast(p=='granted'?'Напоминания включены':'Напоминания выключены'))}catch(e){toast('Браузер не поддерживает уведомления')}}
