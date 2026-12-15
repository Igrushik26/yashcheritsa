/* ===================================================================
   state.js — состояние и сохранение «Ящерицы» v9.
   Базовые утилиты, объект состояния S, сохранение в localStorage, миграции схемы,
   смена дня. Сервера нет: всё хранится в localStorage этого браузера.
   Порядок подключения: voice-lines.js → state.js → domain.js → api.js → ui.js → cv.js (module).
   Функции из следующих файлов (PR, N, updateStorageWarn, showNewSchemaBanner) вызываются
   только во время работы, после загрузки всех скриптов.
   =================================================================== */

const $=s=>document.querySelector(s);
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const now=()=>new Date().toLocaleTimeString('ru',{hour:'2-digit',minute:'2-digit'});
const todayKey=()=>{const d=new Date();return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0')};
const fmt=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const pick=a=>a[Math.floor(Math.random()*a.length)];
function toast(t){const e=$('#t');if(!e)return;e.textContent=t;e.style.opacity=1;clearTimeout(toast.h);toast.h=setTimeout(()=>e.style.opacity=0,2600)}

/* ---------- состояние ---------- */
const S={role:'p',v:'today',b:0,e:0,ph:null,rmenu:0,
 ex:{},prep:{},blk:{},log:[],al:[],rem:[],vid:[],upd:0,
 diary:[{d:'Вчера',p:4,r:0,c:'Лучше после разгибания'}],
 stream:null,camOff:0,ai:0,streak:4,
 uid:null,coins:40,bonus:25,food:2,items:[],coupons:[],awarded:{},login:null,
 tx:[{id:1,user_id:'maria',wallet_type:'coin',amount:40,reason:'demo_start',timestamp:'2026-11-14T08:00:00Z'},{id:2,user_id:'maria',wallet_type:'bonus',amount:25,reason:'demo_start',timestamp:'2026-11-14T08:00:00Z'}],
 lizard:{xp:0,level:0,mood:'happy',lastCareAt:Date.now(),lastFedAt:Date.now()},
 vs:{on:1,vol:.9,freq:'normal'},rh:{i:4,o:6,h:0},box:0,brDone:0,t:null,
 cfg:{},sets:{},wait:{},course:{weeks:6},miss:0,loy:0,loyReady:0,normDay:null,
 calmUntil:0,day:todayKey(),toured:0,
 pd:null}; /* согласие на обработку ПДн (152-ФЗ): {v, at, owner_id} — см. PD_CONSENT_VERSION в domain.js */
/* «Вместе»: настройки круга близких (демо-данные по умолчанию) */
Object.assign(S,{consent:0,quiet:1,pause:0,nudge:null,inv:null,docCode:null,
 buddies:[
  {id:'b1',name:'Анна',g:'f',rel:'Подруга',mode:'own',plan:5,done:5,notify:1},
  {id:'b2',name:'Дмитрий',g:'m',rel:'Сын',mode:'own',plan:5,done:3,notify:1},
  {id:'b3',name:'Сергей',g:'m',rel:'Муж',mode:'own',plan:4,done:0,notify:1},
  {id:'b4',name:'Олеся',g:'f',rel:'Партнёрша',mode:'support',plan:0,done:0,notify:0}]});

/* ---------- сохранение на устройстве ---------- */
const STORE='yash.v9';
const SCHEMA_VERSION=5; /* версия структуры данных. При изменении структуры инкрементить */
const KEEP=['ex','prep','blk','log','al','rem','diary','streak','coins','bonus','food','items','coupons','awarded','login','lizard','tx','miss','loy','loyReady','normDay','sets','wait','cfg','course','vs','rh','box','brDone','buddies','consent','quiet','pause','nudge','docCode','toured','calmUntil','day','upd','pd'];
let storageOk=true;
const UID_KEY=STORE+'.uid'; /* владелец хранится отдельно от данных и переживает resetDemo */
function getUid(){try{let u=localStorage.getItem(UID_KEY)||'';if(!u){u='u'+Math.random().toString(36).slice(2,10)+Math.floor(Math.random()*1e4).toString(36);localStorage.setItem(UID_KEY,u)}return u}catch(e){return 'u'+Math.random().toString(36).slice(2,10)}}
S.uid=getUid(); /* демо-записи: привязываем к текущему владельцу */
S.tx.forEach(t=>{t.user_id=S.uid;t.owner_id=S.uid});S.diary.forEach(d=>{d.owner_id=S.uid});
/* снимок данных для сохранения и для экспорта пациентом (без Blob-URL видео) */
function snapshot(){const d={};KEEP.forEach(k=>{if(k in S)d[k]=S[k]});d.PR=PR;d.N=N;
  d.owner_id=S.uid; /* владелец данных на верхнем уровне (для партиционирования) */
  d.schema_version=SCHEMA_VERSION; /* версионирование структуры */
  d.vid=S.vid.map(v=>({...v,u:null,gone:v.gone||!!v.u}));d.tx=S.tx.slice(0,200);
  /* гарантия: каждая запись во всех структурах несёт owner_id */
  ['log','al','rem','diary','tx','coupons'].forEach(k=>{if(Array.isArray(d[k]))d[k].forEach(r=>{if(r&&r.owner_id==null)r.owner_id=S.uid})});
  ['ex','prep','blk'].forEach(k=>{const o=d[k];if(o&&typeof o=='object')for(const key in o){const v=o[key];if(v&&typeof v=='object'&&!Array.isArray(v)&&v.owner_id==null)v.owner_id=S.uid}});
  d.saved_at=Date.now();
  return d}
function saveFull(){try{localStorage.setItem(STORE,JSON.stringify(snapshot()))}catch(e){flagStorageError(e)}}
/* лёгкое сохранение: только критичные поля (на каждом повторе — не сериализуем весь S) */
function saveLight(){try{const d={ex:S.ex,lizard:S.lizard,uid:S.uid,schema_version:SCHEMA_VERSION,saved_at:Date.now()};
  localStorage.setItem(STORE+'.light',JSON.stringify(d))}catch(e){flagStorageError(e)}}
let _deb; /* debounce полного сохранения: 500 мс после последнего вызова */
function saveDebounced(){clearTimeout(_deb);_deb=setTimeout(saveFull,500)}
function load(){try{let raw=localStorage.getItem(STORE);const fromLight=!raw;
  if(!raw)raw=localStorage.getItem(STORE+'.light');if(!raw)return;const d=JSON.parse(raw);
  /* Проверка версии схемы. Изменение структуры данных ОБЯЗАНО сопровождаться кейсом в migrate(). */
  const v=+d.schema_version||0;               /* отсутствует/не число → трактуем как старая версия */
  if(v<SCHEMA_VERSION){ if(!migrate(d))return; }   /* мигрируем и продолжаем загрузку */
  else if(v>SCHEMA_VERSION){ showNewSchemaBanner(); return; } /* данные из будущей версии — не трогаем */
  KEEP.forEach(k=>{if(k in d)S[k]=d[k]});if(d.PR)PR=d.PR;if(d.N)N=d.N;if(Array.isArray(d.vid))S.vid=d.vid
  const lightRaw=localStorage.getItem(STORE+'.light');
  if(lightRaw){
    try{
      const L=JSON.parse(lightRaw);
      const savedAt=+d.saved_at||0;
      const lightAt=+L.saved_at||0;
      if(lightAt>savedAt){
        if(L.ex)S.ex=L.ex;
        if(L.lizard)S.lizard=L.lizard;
      }
    }catch(e){}
  }
}catch(e){storageOk=false}}
/* ---------- сбой сохранения: состояние (баннер рисует ui.js → updateStorageWarn) ---------- */
let storageReason='';         /* 'quota' | 'blocked' — причина сбоя для баннера */
let storageWarnClosed=false;  /* баннер закрыт пользователем до перезагрузки */
function isQuotaError(e){return !!e&&(e.name==='QuotaExceededError'||e.name==='NS_ERROR_DOM_QUOTA_REACHED'||e.code===22||e.code===1014)}
function storageReasonText(){return storageReason==='quota'
 ?'хранилище переполнено или недоступно (например, приватный режим)'
 :'браузер запретил сохранение (возможно, приватный режим)'}
/* проверка доступа к localStorage при запуске: закрытое/приватное хранилище видно сразу */
function storageProbe(){try{localStorage.setItem(STORE+'.probe','1');localStorage.removeItem(STORE+'.probe');return 'ok'}catch(e){return isQuotaError(e)?'quota':'blocked'}}
function flagStorageError(e){
 if(e&&isQuotaError(e))storageReason='quota';
 else if(!storageReason)storageReason='blocked';
 if(storageOk){storageOk=false;storageWarnClosed=false} /* новый сбой — показываем баннер снова */
 updateStorageWarn()}
{const p=storageProbe();if(p!=='ok'){storageOk=false;storageReason=p}}

/* Миграции схемы данных. Каждый инкремент SCHEMA_VERSION — новая запись вида:
     if(v<2){ d.Y = d.X; delete d.X; }   // пример: поле переименовано
   Порядок обязателен строго возрастающий, чтобы данные шли по цепочке v1→v2→…→текущей.
   Вернёт false только в случае фатальной ошибки (тогда load() прервётся и данные не затрутся). */
function migrate(d){var v=+d.schema_version||0;
  if(v<3){ /* v2→v3: добавляем владельца записям; d.uid нет → берём текущего S.uid */
    if(d.uid==null)d.uid=S.uid;
    var own=d.uid;
    ['log','al','rem','diary','tx','coupons'].forEach(function(k){if(Array.isArray(d[k]))d[k].forEach(function(r){if(r&&r.owner_id==null)r.owner_id=own})});
    ['ex','prep'].forEach(function(k){var o=d[k];if(o&&typeof o=='object')for(var key in o){var rec=o[key];if(rec&&typeof rec=='object'&&!Array.isArray(rec)&&rec.owner_id==null)rec.owner_id=own}});
    /* blk раньше хранил строку ('part'); теперь — объект {st, owner_id} */
    var ob=d.blk;if(ob&&typeof ob=='object')for(var key in ob){var bv=ob[key];if(typeof bv=='string')ob[key]={st:bv,owner_id:own};else if(bv&&bv.owner_id==null)bv.owner_id=own}
  }
  if(v<4){ /* v3→v4: русские ключи и значения → стабильные латинские ID.
       Таблицы заморожены на состоянии v3: при переименовании подписей в интерфейсе их не трогать. */
    var BLK={'Разгибание':'ext','Кор':'core','Гибкость':'flex','Дыхание':'breath','Ходьба':'walk'};
    var EXN={'Разгибание стоя':'e1','Коррекция осанки сидя':'e2','Вставание со стула':'e3','Мини-присед с ровной спиной у опоры':'e4',
      'Отведение ноги стоя у опоры':'e5','Подъём на носки у опоры':'e6','Растяжка сгибателей бедра в выпаде стоя':'e7',
      'Боковое смещение таза у стены':'e8','Диафрагмальное дыхание':'e9','Ходьба':'e10'};
    var AMP={'малая':'small','средняя':'medium','полная':'full'},POS={'лёжа':'lying','сидя':'sitting'},MODE={'с обучением':'learn','короткий':'short'};
    var FREQ={'редко':'rare','обычно':'normal','часто':'often'},REM={'Техника верна':'ok','Нужна коррекция':'fix','Повторите запись':'redo'};
    var map=function(T,x){return Object.prototype.hasOwnProperty.call(T,x)?T[x]:x};
    /* словари по блокам: ключ-название → ключ-ID; если ID уже есть, он главнее */
    ['blk','cfg','sets','wait'].forEach(function(k){var o=d[k];if(!o||typeof o!='object'||Array.isArray(o))return;var n={};
      for(var key in o){var id=map(BLK,key);if(id===key||!(id in o))n[id]=o[key]}d[k]=n});
    if(Array.isArray(d.log))d.log.forEach(function(r){if(r&&r.blk!=null)r.blk=map(BLK,r.blk)});
    if(d.PR&&typeof d.PR=='object')for(var pid in d.PR){var p=d.PR[pid];if(!p||typeof p!='object')continue;
      if(p.a!=null)p.a=map(AMP,p.a);if(p.pos!=null)p.pos=map(POS,p.pos);if(p.mode!=null)p.mode=map(MODE,p.mode)}
    if(d.vs&&d.vs.freq!=null)d.vs.freq=map(FREQ,d.vs.freq);
    ['rem','vid'].forEach(function(k){if(Array.isArray(d[k]))d[k].forEach(function(r){if(!r)return;
      if(r.k!=null)r.k=map(REM,r.k);var nm=k=='rem'?r.ex:r.n;if(r.exId==null&&nm!=null&&EXN[nm])r.exId=EXN[nm]})});
  }
  if(v<5){ /* v4→v5: поле согласия на обработку ПДн (152-ФЗ). Старые данные согласия не содержат —
       пациент подтверждает его при следующем запуске. */
    if(d.pd===undefined)d.pd=null;
  }
  /* Будущие миграции добавляются здесь в возрастающем порядке. */
  d.schema_version=SCHEMA_VERSION; return true}
/* новый день: сегодняшние статусы, подходы и подготовка начинаются заново; журнал остаётся */
function dayRoll(){if(S.day===todayKey())return;S.ex={};S.prep={};S.blk={};S.sets={};S.wait={};S.day=todayKey()}
/* Восстановление из файла «Скачать мои данные». Проверяет файл, мигрирует старую схему,
   сохраняет прежние данные в STORE+'.before-restore' (одна копия) и записывает новые.
   Возвращает {ok:true} или {ok:false,msg}. Перезагрузку страницы делает вызывающий. */
const BACKUP_KIND='yash.patient-backup';
function applyBackup(obj){
 if(!obj||typeof obj!='object'||obj.kind!==BACKUP_KIND||!obj.data||typeof obj.data!='object'||Array.isArray(obj.data))
  return {ok:false,msg:'Это не файл данных «Ящерицы»'};
 const d=JSON.parse(JSON.stringify(obj.data)),v=+d.schema_version||0;
 if(v>SCHEMA_VERSION)return {ok:false,msg:'Файл создан в более новой версии приложения. Обновите страницу'};
 if(v<SCHEMA_VERSION&&!migrate(d))return {ok:false,msg:'Не удалось перевести данные из старой версии'};
 d.saved_at=Date.now();
 try{
  const cur=localStorage.getItem(STORE);
  if(cur){try{localStorage.setItem(STORE+'.before-restore',cur)}catch(e){}}
  localStorage.setItem(STORE,JSON.stringify(d));
  localStorage.removeItem(STORE+'.light'); /* иначе «свежее» лёгкое сохранение перекроет восстановленные упражнения */
  if(d.owner_id)localStorage.setItem(UID_KEY,String(d.owner_id)); /* тот же пациент на новом устройстве */
 }catch(e){flagStorageError(e);return {ok:false,msg:'Браузер не дал сохранить данные'}}
 return {ok:true}}
/* Отзыв согласия на обработку ПДн: удаляем все данные прототипа на этом устройстве, включая владельца. */
function wipeAll(){['', '.light', '.errors', '.before-restore', '.uid', '.probe'].forEach(k=>{try{localStorage.removeItem(STORE+k)}catch(e){}})}
function resetDemo(){if(!confirm('Удалить все данные прототипа на этом устройстве и начать заново?'))return;
 try{localStorage.removeItem(STORE);localStorage.removeItem(STORE+'.light')}catch(e){}location.reload()}
