/* ===================================================================
   ui.js — интерфейс: экраны пациента и врача, обработчики, запуск.
   Обработчики — через data-click/data-change/data-input и реестр ACTIONS (inline-обработчиков нет,
   их запрещает Content-Security-Policy). Первый запуск — согласие 152-ФЗ, вход врача — по коду.
   =================================================================== */

const chip=(s,src)=>`<span class="chip ${s||'todo'}">${STL[s]||STL.todo}${s=='done'&&src=='patient'?' · со слов пациента':''}</span>`;

/* ---------- баннер сбоя сохранения ---------- */
function updateStorageWarn(){
 const el=document.getElementById('storage-warn');if(!el)return;
 const show=!storageOk&&!storageWarnClosed;
 /* inline display перекрывает .storage-warn{display:flex}: до сбоя баннер не рисуется ни одного кадра */
 el.hidden=!show;el.style.display=show?'flex':'none';
 if(show){const t=el.querySelector('.sw-text');if(t)t.textContent='⚠ Не удаётся сохранить прогресс: '+storageReasonText()+'. Данные могут быть потеряны при закрытии вкладки.'}}
function closeStorageWarn(){storageWarnClosed=true;updateStorageWarn()}
function openErrors(){
 const prev=$('#errs');if(prev)prev.remove();
 const list=getErrors().slice().reverse();
 const rows=list.length?list.map(e=>{
  let when='—';try{when=new Date(e.t).toLocaleString('ru',{day:'2-digit',month:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit'})}catch(_){}
  return `<div class="errrow"><b>${esc(when)}</b> <span class="chip">${esc(e.type||'error')}</span>${e.n>1?` <small class="mut">повторов: ${e.n}</small>`:''}<br><small>${esc(e.msg||'')}</small>${e.src?`<br><small class="mut">${esc(e.src)}${e.line?':'+esc(e.line)+(e.col?':'+esc(e.col):''):''}</small>`:''}${e.role?`<br><small class="mut">Роль: ${esc(e.role==='d'?'врач':'пациент')}, раздел: ${esc(e.view||'—')}</small>`:''}</div>`}).join(''):'<p class="mut">Ошибок не зафиксировано.</p>';
 const d=document.createElement('div');d.className='ov';d.id='errs';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
 d.innerHTML=`<div class="card abt"><h1>Ошибки (${list.length})</h1><p class="mut"><small>Локальный журнал этого устройства: хранятся последние ${ERR_MAX}. На сервер ничего не отправляется. Скачайте JSON и передайте команде.</small></p><div class="errlist">${rows}</div><div class="row"><button class="btn ghost" data-click="downloadErrors">Скачать JSON</button><button class="btn" data-click="closeOverlay|@el">Закрыть</button></div></div>`;
 d.addEventListener('click',ev=>{if(ev.target===d)d.remove()});
 document.body.appendChild(d);
 const f=d.querySelector('.row .btn:last-child');if(f)f.focus()}
function showNewSchemaBanner(){var el=document.getElementById('dis');if(!el)return;var b=document.createElement('div');b.className='banner-warn';b.innerHTML='<b>Данные созданы в более новой версии приложения.</b> Обновите эту страницу или удалите данные прототипа.';var c=document.createElement('button');c.className='link inline-link';c.textContent='Удалить и начать заново';c.onclick=resetDemo;b.appendChild(c);el.appendChild(b)}

/* ---------- реплики ящерки в панели (без стыда и упрёков) ---------- */
/* Тексты вынесены в voice-lines.js → window.LZ (подключён перед этим скриптом) */
/* эмоция ящерицы: радость / спокойствие / нейтральность (сбои) / серьёзность (ухудшение) */
let reactTimer=0;
function react(name,text,keep){
 if(isCalm()&&!['calm','neutral'].includes(name)){name='calm';text=pick(LZ.calm)}
 const bank=LZ[name];const t=keep||!bank?text:(name=='rep'&&Math.random()<.5?text:pick(bank));
 S.react={name,text:t,until:Date.now()+2600};renderPet();clearTimeout(reactTimer);reactTimer=setTimeout(()=>{S.react=null;renderPet()},2600);
 if(!keep&&['done','feed','buy'].includes(name))vSay('say',{text:t,mood:'joy',prio:0})}


/* ===================================================================
   Каркас, панель ящерки и экраны пациента
   =================================================================== */
function stopCam(){if(window.tStop)tStop();if(S.ai){S.ai=0;S.camOff=0;if(window.Cam)Cam.stop().then(releaseVideo)}
 if(S.rec&&S.rec.state!='inactive'){try{S.rec.onstop=null;S.rec.stop()}catch(e){}S.ch=[]}S.rec=null;
 if(S.stream){S.stream.getTracks().forEach(t=>t.stop());S.stream=null}}
function setRole(r){S.role=r;S.v=r=='p'?'today':'intro';stopCam();R()}
/* ---------- роли: пациент по умолчанию, врач — по коду или ссылке …/index.html#doc=КОД ---------- */
function doctorEnter(code){if(!isDoctorCode(code))return false;closeGate();setRole('d');toast('Режим врача');return true}
function doctorLogin(){const el=$('#dcode');if(!doctorEnter(el&&el.value)){toast('Неверный код врача');if(el){el.value='';el.focus()}}}
function doctorExit(){setRole('p');toast('Режим пациента');if(!hasPd())showGate()}
/* код из ссылки не оставляем в адресной строке, чтобы его не переслали вместе со ссылкой */
function checkDoctorLink(){const m=/(?:^#|&)doc=([^&]+)/.exec(location.hash||'');if(!m)return;
 try{history.replaceState(null,'',location.pathname+location.search)}catch(e){}
 if(!doctorEnter(decodeURIComponent(m[1])))toast('Ссылка для врача недействительна')}
function go(v,b,e){gcVideos();S.v=v;if(b!=null)S.b=b;if(e!=null)S.e=e;S.ph=null;stopCam();
 if(v=='ex'){const ee=B[S.b]&&B[S.b].ex[S.e];if(ee){const pp=S.prep[ee.id]||{p:0};S.vstep=Math.min(pp.p,2);if(aiOk(ee))Cam.preload()}}
 R();scrollTo(0,0)}
function rail(){
 const p=S.role=='p',cur=p?(['block','ex','done'].includes(S.v)?'today':S.v):S.v;
 const items=p
  ?[['today','🏠','Программа'],['shopPet','🪙','Магазин Ящерки'],['shopBonus','⭐','Магазин Скидок'],['together','🤝','Вместе'],['diary','📓','Дневник'],['prog','📈','Прогресс'],['settings','⚙️','Настройки']]
  :[['intro','🏠','Кабинет врача'],['pl','👥','Пациенты'],['card','📋','Карточка и журнал'],['edit','🧩','Программа'],['vid','🎬','Видео и замечания'],['ref','📚','Справочник']];
 return `<div class="railbrand" title="Ящерица">🦎</div><div class="railnav">`+
  items.map(([k,i,l])=>`<button class="railbtn ${k==cur?'on':''}" data-click="go|${k}" aria-label="${l}" ${k==cur?'aria-current="page"':''}>${i}<span class="tip">${l}</span></button>`).join('')+
  `</div><div class="railfoot">${p?'':`<button class="railbtn" data-click="doctorExit" aria-label="Выйти из режима врача">🚪<span class="tip">Выйти из режима врача</span></button>`}</div>`}
function renderRail(){const r=$('#rail');if(r)r.innerHTML=rail()}

/* ---------- ящерка ---------- */
function liz(s,ok,anim){return `<img class="lzimg${ok?'':' sad'}${anim?' a'+ANIM[s]:''}" src="${IMG[s]}" alt="Ящерица: ${ST[s]}">`}
function healthBadge(){return S.miss>=2?`<div class="ppsay" style="margin:8px 4px 0">💤 Ящерка скучает и ждёт тебя. Ничего не потеряно.</div>`:''}
function petPanel(){
 const x=xp(),s=stage(),md=moodOf(),nx=TH[s+1],pr=nx?(x-TH[s])/(nx-TH[s]):1;
 const rc=S.react&&S.react.until>Date.now()?S.react:null,calm=isCalm();
 return `<div class="ppcard">
  <div class="pphead"><span>Ящерка</span><small class="mut">стадия ${s+1} из ${ST.length}</small></div>
  <div class="ppstage ${rc&&!calm?'r-'+rc.name:''}">${liz(s,md!=='sad',0)}</div>
  ${rc&&rc.text?`<div class="ppsay">${esc(rc.text)}</div>`:''}
  ${calm?'':healthBadge()}<h2 class="ppname">${ST[s]}</h2>
  <p class="mut ppphrase">«${JK[s]}»</p>
  <div class="bar"><i style="width:${pr*100}%"></i></div>
  <small class="mut">${nx?'До образа «'+ST[s+1]+'»: '+(nx-x)+' оч.':'Высший образ'}</small>
  <div class="ppstat"><span>Настроение</span><b>${calm?'спокойная':MD[md]}</b></div>
  <div class="bar m"><i style="width:${calm?60:{happy:100,neutral:55,sad:20}[md]}%"></i></div>
  ${S.role=='p'?`<button class="btn" data-click="feed">Покормить 🦗 · в запасе ${cr()}</button>`:'<small class="mut">Ящерку кормит пациент дома.</small>'}
  ${S.items.length?`<small class="mut">Аксессуары: ${S.items.map(id=>{const a=ACC.find(x=>x.id==id);return a?a.e:''}).join(' ')}</small>`:''}
  ${S.role=='p'?`<div class="ppwallets"><div><span>🪙 Монеты</span><b>${S.coins}</b></div><div><span>⭐ Баллы</span><b>${S.bonus}</b></div></div>
  <small class="ppnote">Стадия — игровой прогресс участия, а не оценка здоровья. Монеты и баллы рост не ускоряют; купить их нельзя.</small>`:''}
 </div>`}
function renderPet(){const pp=$('#pp');if(pp)pp.innerHTML=petPanel()}
function pet(){const x=xp(),s=stage(),md=moodOf(),nx=TH[s+1],pr=nx?(x-TH[s])/(nx-TH[s]):1;
 return `<div class="card pet"><div class="lz" id="lz" data-click="tap">${liz(s,md!=='sad',1)}</div><div style="flex:1"><b>${ST[s]}</b> <small class="mut">· стадия ${s+1} из ${ST.length}</small><br><small>«${JK[s]}»</small><div class="bar"><i style="width:${pr*100}%"></i></div><small class="mut">${nx?'До образа «'+ST[s+1]+'»: '+(nx-x)+' оч.':'Высший образ'}</small><br><small class="mut">Настроение: ${isCalm()?'спокойная':MD[md]}</small><br><button class="btn sm" data-click="feed">Покормить 🦗 (${cr()} в запасе)</button></div></div>`}
function tap(){const s=$('#lz');if(s){s.classList.remove('bn');void s.getBoundingClientRect();s.classList.add('bn')}}
function feed(){if(cr()<1)return toast('Корма нет — купи кузнечика в 🪙 Магазине Ящерки');S.food--;care();R();tap();toast('Ящерка сыта и довольна!');react('feed','Ммм, вкусно!')}

/* ---------- отрисовка ---------- */
/* Во время счёта по камере видео остаётся на месте, меняется только всё вокруг него.
   Если вынуть <video> из страницы и вставить снова, Safari на iPhone прерывает показ: картинка гаснет или сжимается, метки отстают от тела. */
function keepCam(m,html){
 const slot=m.querySelector('#camslot');if(!slot||!slot.firstElementChild||S.role!='p'||S.v!='ex'||!S.ai)return false;
 const t=document.createElement('template');t.innerHTML=html;const nw=t.content.querySelector('#camslot');if(!nw)return false;
 const l=m.querySelector('.exleft'),nl=t.content.querySelector('.exleft');if(!l||!nl)return false;
 l.replaceChildren(...nl.childNodes);
 while(slot.previousSibling)slot.previousSibling.remove();while(slot.nextSibling)slot.nextSibling.remove();
 const c=[...nw.parentNode.childNodes],i=c.indexOf(nw);slot.before(...c.slice(0,i));slot.after(...c.slice(i+1));
 return true}
function R(){
 const app=$('#app');if(app)app.classList.toggle('focus',S.role=='p'&&S.v=='ex');
 renderRail();
 const m=$('#m');m.className=S.role=='d'?'wide':'';
 const V2=S.role=='p'?{today:vToday,block:vBlock,ex:vEx,done:vDone,shopPet:vShopPet,shopBonus:vShopBonus,together:vTogether,diary:vDiary,prog:vProg,settings:vSettings}
  :{intro:vIntro,pl:vPl,card:vCard,vid:vVid,edit:vEdit,ref:vRef};
 const html=(V2[S.v]||(S.role=='p'?vToday:vIntro))();if(!keepCam(m,html))m.innerHTML=html;renderPet();
 const v=$('#cam');if(v&&S.stream)v.srcObject=S.stream;
 const sl=$('#camslot');if(sl&&window.Cam)Cam.mount(sl);
 saveLight()}

/* ---------- программа на сегодня ---------- */
function remCards(){return S.rem.slice(0,3).map(r=>`<div class="card warn"><b>Замечание врача: ${esc(r.ex)}</b> <span class="chip">${esc(REM_L[r.k]||r.k)}</span><br><small>${esc(r.c||'Без текста')}</small></div>`).join('')}
function loginCard(){if(S.login===todayKey())return '';
 return `<div class="card"><div class="ex"><span><b>Ежедневный вход</b><br><small class="mut">+5 🪙, +2 ⭐ и 5 очков роста ящерки</small></span><button class="btn sm" data-click="claimLogin">Забрать</button></div></div>`}
function claimLogin(){if(S.login===todayKey())return;S.login=todayKey();earn('coin',5,'daily_login');earn('bonus',2,'daily_login');addXp(5);toast('Ежедневный бонус: +5 🪙 и +2 ⭐');R()}
function vToday(){return `<div class="pagehead"><div><h1>Программа на сегодня</h1><p class="mut">Мария К. · серия ${S.streak} дн.</p></div></div>`+
 `<div class="only-narrow">${pet()}</div>`+giftCard()+nudgeCard()+loginCard()+
 (S.upd?`<button class="card warn" data-click="hideUpd"><b>Врач обновил программу</b><br><small class="mut">Состав или дозировки изменились. Нажми, чтобы закрыть.</small></button>`:'')+remCards()+
 `<div class="grid g2">`+B.map((b,i)=>`<button class="card" data-click="go|block|${i}"><b>${b.name}</b>${b.must?'':' <small class="mut">(вспомогательный)</small>'}<br><small class="mut">${b.freq}</small><br>${chip(bs(i))}</button>`).join('')+`</div>`}

/* ---------- блок, подходы, досрочное завершение ---------- */
function vBlock(){const b=B[S.b];if(!b)return vToday();const c=cfgOf(b.id),d=S.sets[b.id]||0,w=(S.wait[b.id]||0)-Date.now(),st=bs(S.b),cur=Math.min(d+1,c.n);
 let setCard='';
 if(c.n>1){setCard=`<div class="card"><b>Подход ${cur} из ${c.n}</b><br><small class="mut">Подходы не нужно делать подряд${c.gap?': между ними пауза '+c.gap+' мин':''}.</small>`;
  if(w>0)setCard+=`<p style="margin:8px 0 0">Следующий подход откроется через <b id="gapt">${fmt(w)}</b></p><button class="link" data-click="skipWait|${b.id}">Демо: пропустить ожидание</button>`;
  else if(st=='done'&&d+1<c.n)setCard+=`<button class="btn" data-click="closeSet|${S.b}">Завершить подход ${cur} и отдохнуть</button>`;
  setCard+='</div>'}
 return `<button class="back" data-click="go|today">← Программа на сегодня</button><div class="pagehead"><div><h1>${b.name}</h1><p class="mut">${b.goal}</p></div><div>${chip(st)}</div></div>`+setCard+
  `<div class="grid g2${w>0?' locked':''}"${w>0?' inert':''}>`+b.ex.map((e,j)=>{const x=X(S.b,j);return `<button class="card" data-click="go|ex|${S.b}|${j}"><b>${e.n}</b><br><small class="mut">${doseTxt(e)}${x.st&&x.st!='todo'?' · сделано: '+factTxt(e,x):''}</small><br>${chip(x.st,x.src)}</button>`}).join('')+`</div>`+
  (st=='done'?`<button class="btn" data-click="go|done">Итоги блока</button>`:st=='part'?`<p class="mut"><small>Блок сохранён как «Частично выполнен». Можно вернуться и доделать упражнения.</small></p>`
   :`<button class="btn ghost" data-click="go|done">Завершить блок досрочно</button><p class="mut"><small>Сделанное сохранится. Незавершённые упражнения не засчитываются как выполненные, и награды за них не начисляются.</small></p>`)}
function skipWait(id){S.wait[id]=0;R()}
function closeSet(i){const b=B[i],c=cfgOf(b.id);S.sets[b.id]=(S.sets[b.id]||0)+1;b.ex.forEach(e=>{delete S.ex[e.id];delete S.prep[e.id]});delete S.blk[b.id];S.wait[b.id]=Date.now()+c.gap*60000;toast('Подход завершён. Отдохни');saveDebounced();R()}
setInterval(()=>{const g=$('#gapt');if(g&&S.role=='p'&&B[S.b]){const w=(S.wait[B[S.b].id]||0)-Date.now();if(w<=0)R();else g.textContent=fmt(w)}},1000);
function vDone(){const b=B[S.b],i=S.b,st=bs(i);
 const grp=f=>b.ex.map((e,j)=>({e,x:X(i,j)})).filter(f);
 const done=grp(o=>o.x.st=='done'),part=grp(o=>['prog','part'].includes(o.x.st)),left=grp(o=>!o.x.st||o.x.st=='todo'),other=grp(o=>['skip','worse'].includes(o.x.st));
 const list=(t,a)=>a.length?`<h2>${t}</h2><div class="grid g2">`+a.map(o=>`<div class="card"><b>${o.e.n}</b><br><small class="mut">${factTxt(o.e,o.x)}</small><br>${chip(o.x.st,o.x.src)}</div>`).join('')+`</div>`:'';
 const nx=B[i+1];
 if(st=='done')return `<h1>Блок «${b.name}» выполнен</h1>`+list('Выполнено',done)+(nx?`<button class="btn" data-click="go|block|${i+1}">Следующий блок: ${nx.name}</button>`:'')+`<button class="btn ghost" data-click="go|today">К программе на сегодня</button>`;
 return `<button class="back" data-click="go|block|${i}">← ${b.name}</button><h1>${st=='part'?'Блок завершён частично':'Завершить блок досрочно?'}</h1>`+
  list('Выполнено',done)+list('Начато, но не закончено',part)+list('Пропущено или остановлено',other)+list('Осталось',left)+
  (st=='part'?`<button class="btn" data-click="go|block|${i}">Вернуться к блоку</button>`:
   `<div class="card soft"><small>Если завершить сейчас, блок сохранится как «Частично выполнен». Начатые упражнения получат статус «Частично выполнено». Награды начисляются только за выполненные.</small></div><button class="btn" data-click="go|block|${i}">Продолжить блок</button><button class="btn ghost" data-click="earlyFinish|${i}">Завершить досрочно</button>`)+
  `<button class="btn ghost" data-click="go|today">К программе на сегодня</button>`}
function earlyFinish(i){const b=B[i];let dn=0;
 b.ex.forEach((e,j)=>{const x=S.ex[e.id];if(x&&x.st=='done')dn++;if(x&&x.st=='prog'){x.st='part';logEx(e,x,{early:1})}});
 S.blk[b.id]={st:'part',owner_id:S.uid};
 S.log.unshift({id:Date.now(),ts:Date.now(),day:todayKey(),time:now(),k:'block',n:'Блок «'+b.name+'»',blk:b.id,plan:b.ex.length+' упр.',fact:'выполнено '+dn+' из '+b.ex.length,st:'part',src:'',hints:{},early:true,owner_id:S.uid});
 saveDebounced();vSay('early');react('calm','Сохранила всё, что сделано.',1);R()}

/* ---------- упражнение: три шага подготовки ---------- */
const STEP_T=['Описание','Видео','Выполнение'];
const fld=v=>v?esc(v):'<span class="tbd">Требуется заполнение врачом</span>';
function descCard(e){return `<div class="card desc">
 <p class="mut" style="margin-top:0"><small>Блок «${blkName(e.blk)}» · ${doseTxt(e)}${e.a?' · допустимая амплитуда: '+(AMP_L[e.a]||e.a):''}</small></p>
 <h3>Для чего назначено</h3><p>${fld(e.goal)}</p>
 <h3>Исходное положение</h3><p>${fld(e.start)}</p>
 <h3>Как выполнять</h3><ol>${e.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol>
 ${e.id=='e9'?'<p class="mut"><small>Ритм дыхания подскажет ящерица на шаге 3.</small></p>':''}
 <h3>На что обратить внимание</h3><p>${fld(e.attn)}</p>
 <h3>Чего избегать</h3><p>${fld(e.avoid)}</p>
 <h3>Снизь нагрузку, если</h3><p>${esc(e.sig)}</p>
 <h3>Когда остановиться</h3><p>${esc(STOP_COMMON)}</p>
 ${e.note?`<h3>Рекомендация врача</h3><p>${esc(e.note)}</p>`:''}
 <p class="mut"><small>Тексты — черновик команды, ожидают проверки врачом.</small></p></div>`}
function stepper(pp){return `<ol class="stepper" aria-label="Подготовка к упражнению">`+STEP_T.map((t,i)=>{const on=S.vstep==i,ok=i<=pp.p;
 return `<li><button class="${on?'on':''} ${i<pp.p?'ok':''}" ${ok?`data-click="setStep|${i}"`:'disabled'} ${on?'aria-current="step"':''}><span>${i<pp.p?'✓':i+1}</span> Шаг ${i+1} из 3 · ${t}</button></li>`}).join('')+`</ol>`}
function stepDone(i){const k=B[S.b].ex[S.e].id,pp=S.prep[k]||(S.prep[k]={p:0,owner_id:S.uid});if(i==1)pp.noVideo=1;pp.p=Math.max(pp.p,i+1);S.vstep=Math.min(pp.p,2);vSay('step');R();scrollTo(0,0)}
/* Камера без распознавания: объясняем, почему нет меток на теле, вместо молчаливого «просто видео».
   Главная причина — приложение открыто как файл (file://): браузер не загружает модуль cv.js. */
function cvNote(){if(window.Cam)return '';
 return location.protocol==='file:'
  ?`<div class="card warn"><b>Метки на теле и автосчёт выключены</b><p>Приложение открыто как файл (адрес начинается с file://), а так браузер не загружает распознавание движений. Закрой эту вкладку и запусти «Ящерицу» двойным щелчком по <b>start.bat</b> в папке приложения — она откроется по адресу http://localhost.</p></div>`
  :`<div class="card warn"><b>Распознавание движений не загрузилось</b><p>Метки на теле и автосчёт сейчас недоступны. Обнови страницу. Если не поможет — сообщи команде: «Настройки → Скачать ошибки».</p></div>`}
const noCvTxt=()=>window.Cam?'Для этого упражнения камера пока не считает повторы':'Сейчас камера только записывает видео';
function camSetup(e){if(timed(e))return `<div class="card"><b>Камера не нужна</b><p>Это упражнение выполняется по таймеру${e.blk=='breath'?': ящерица подскажет ритм вдоха и выдоха':''}. Камера не включается и ничего не записывает.</p></div>`;
 const ai=aiOk(e),sup=/опор/.test(e.start);
 return cvNote()+`<div class="card"><b>📷 Как поставить камеру</b><ul class="setup">${ai?Cam.setup(e.id).map(s=>`<li>${esc(s)}</li>`).join(''):`<li>Ракурс: ${e.cam=='front'?'лицом к камере':'боком к камере'}.</li><li>Телефон — вертикально, примерно на уровне пояса, в 2–3 метрах.</li><li>Свет — спереди, не из окна за спиной.</li><li>В кадре должны быть голова и стопы.</li>`}${sup?'<li>Понадобится опора: стул со спинкой или стол.</li>':''}</ul>
 <p style="margin:8px 0 0"><small>${ai?'Повторы считает камера по положению тела. Технику оценивает врач.':noCvTxt()+(window.Cam?': она записывает видео, а повторы':', а повторы')+' ты отмечаешь кнопками. В журнале для врача будет пометка «отмечено вручную».'}</small></p>
 <p class="mut" style="margin:6px 0 0"><small>Камера включится только после нажатия кнопки «Начать выполнение на камеру». Анализ идёт на этом устройстве, видео никуда не отправляется.</small></p></div>`}
const preCheck=()=>`<div class="card"><b>Перед занятием</b><br><small class="mut">Отметь, если это про тебя сегодня</small><p><label class="chk"><input type="checkbox" id="ck1"><span>Боль ушла ниже по ноге</span></label><label class="chk"><input type="checkbox" id="ck2"><span>Новое онемение или слабость</span></label><label class="chk"><input type="checkbox" id="ck3"><span>Нарушения мочеиспускания или онемение в промежности</span></label></p></div>`;
const vq=()=>`<div class="vq"><button class="btn ghost sm" data-click="toggleVoice" aria-pressed="${!!S.vs.on}">${S.vs.on?'🔊 Голос включён':'🔇 Голос выключен'}</button><button class="btn ghost sm" data-click="vRepeat">🔁 Повторить подсказку</button></div>`;
function toggleVoice(){S.vs.on=S.vs.on?0:1;if(!S.vs.on)vStop();R()}
function vEx(){
 const b=B[S.b],e=b&&b.ex[S.e];if(!e)return vToday();
 const x=X(S.b,S.e),pp=S.prep[e.id]||(S.prep[e.id]={p:0,owner_id:S.uid});if(S.vstep==null)S.vstep=Math.min(pp.p,2);
 const back=`<button class="back" data-click="go|block|${S.b}">← ${b.name}</button>`;
 const head=`<p class="mut" style="margin:0"><small>Блок: ${b.name}</small></p><h1 style="margin-top:4px">${e.n}</h1><p class="mut">${doseTxt(e)}${x.st?' · '+STL[x.st]:''}</p>`;
 const rm=S.rem.filter(r=>r.exId?r.exId==e.id:r.ex==e.n).slice(0,2).map(r=>`<div class="card warn"><b>Замечание врача</b> <span class="chip">${esc(REM_L[r.k]||r.k)}</span><br><small>${esc(r.c||'')}</small></div>`).join('');
 const wrap=(l,c)=>`<div class="exwrap"><div class="exleft">${l}</div><div class="excenter">${c}</div></div>`;
 if(S.ph=='blk')return wrap(back+head,`<div class="card warn"><b>Сегодня это упражнение выполнять нельзя</b><p>Новое онемение, слабость или нарушения мочеиспускания требуют срочной медицинской помощи. Обратись к врачу или вызови скорую помощь (103 или 112).</p><p class="mut"><small>Отметка сохранена в журнале на этом устройстве. В этой версии врачу автоматически ничего не отправляется — сообщи ему сам(а).</small></p></div><button class="btn ghost" data-click="go|block|${S.b}">Назад</button>`);
 if(S.ph=='worse')return wrap(back+head,vWorse(e,x));
 if(S.ph=='skip')return wrap(back+head,`<div class="card"><b>Пропустить упражнение</b><p class="mut">Неудачных попыток: ${x.f||0}. Напиши, что помешало, — это попадёт в журнал для врача.</p><textarea id="nt" rows="3" placeholder="Что помешало?"></textarea></div><button class="btn" data-click="skipWithNote">Пропустить упражнение</button><button class="link" data-click="setPh|run">Вернуться к упражнению</button>`);
 if(S.ph=='self')return wrap(back+head,vSelf(e,x));
 if(S.ph=='run'){
  const bad=`<button class="btn bad" data-click="worse">${WORSE_LBL}</button>`;
  const left=back+head+`<div class="card"><b>Коротко</b><ol class="short">${e.steps.map(s=>`<li>${esc(s)}</li>`).join('')}</ol><small class="mut">Снизь нагрузку, если: ${esc(e.sig)}</small></div>`+rm+vq();
  const c=e.blk=='breath'&&S.t?vBreath(e,x,bad):e.blk=='walk'&&S.t?vWalk(e,x,bad):runStage(e,x,bad);
  return wrap(left,c)}
 /* шаги 1–3 */
 const left=back+head+stepper(pp)+rm;let c='';
 if(S.vstep==0)c=descCard(e)+`<div class="card pet-say"><img src="${IMG[stage()]}" alt=""><span>${esc(e.say)}</span></div><button class="btn" data-click="stepDone|0">Я прочитал(а) описание</button>`;
 else if(S.vstep==1)c=`<div class="demobig" role="note">Видео для этого упражнения ещё не добавлено.<br><small>Встроенные видео появятся в следующей версии. Случайные ролики мы не подставляем: каждое видео проверит врач.</small></div><button class="btn" data-click="stepDone|1">Продолжить без видео</button><button class="link" data-click="setStep|0">← Вернуться к описанию</button>`;
 else c=camSetup(e)+preCheck()+(x.st=='prog'?`<button class="btn" data-click="begin|1">Продолжить с того же места</button><button class="btn ghost" data-click="begin|0">Начать заново</button>`
   :`<button class="btn big" data-click="begin|0">${timed(e)?'Начать по таймеру':'Начать выполнение на камеру'}</button>`)+`<button class="link" data-click="setStep|1">← Вернуться к видео</button>`;
 return wrap(left,c)}

/* ---------- выполнение ---------- */
function begin(keep){const e=B[S.b].ex[S.e],pp=S.prep[e.id]||{p:0};
 if(pp.p<2){toast('Сначала пройди шаги 1 и 2: описание и видео');S.vstep=Math.min(pp.p,2);return R()}
 const c=i=>($('#ck'+i)||{}).checked;
 if(c(2)||c(3)){S.al.unshift({kind:'red',t:now()+' · '+e.n,x:'Тревожные симптомы до занятия: занятие заблокировано',owner_id:S.uid});S.ph='blk';calmMode();vSay('say',{text:'Сегодня это упражнение выполнять нельзя. Обратись за медицинской помощью.',prio:3,mood:'serious'});return R()}
 if(c(1)){S.al.unshift({kind:'leg',t:now()+' · '+e.n,x:'Боль ушла ниже по ноге до занятия: рассмотрите снижение нагрузки',owner_id:S.uid});toast('Отметка сохранена в журнале. Снижай амплитуду')}
 run(keep)}
async function run(keep){const e=B[S.b].ex[S.e],k=e.id;S.ph='run';
 S.ex[k]=keep&&S.ex[k]?S.ex[k]:{st:'prog',r:0,f:0,mr:0,hints:{},lost:0,owner_id:S.uid};
 vSay('start');
 if(aiOk(e)){aiStart(k,e);return R()}
 if(timed(e)){tInit(e,k,keep);return R()}
 R();
 if(!S.stream){try{S.stream=await navigator.mediaDevices.getUserMedia({video:{facingMode:'user'},audio:false});S.camOff=0;S.ch=[];
   try{S.rec=new MediaRecorder(S.stream);S.rec.ondataavailable=ev=>ev.data.size&&S.ch.push(ev.data);S.rec.start()}catch(er){S.rec=null}}
  catch(er){S.camOff=1;S.ex[k].camFail=1}}
 R()}
function aiStart(k,e){const x=S.ex[k];S.ai=1;S.camOff=0;x.hints=x.hints||{};
 const cnt=h=>(h||[]).forEach(o=>{x.hints[o.key]=(x.hints[o.key]||0)+1});
 Cam.start({id:e.id,amplitude:e.a,dose:e.r,count:x.r,failures:x.f,side:x.side,
  onSide:s=>{x.side=s},                                                  /* отведение: нога этого подхода */
  onReset:(f,h)=>{if(!S.ai||S.ph!='run')return;x.r=0;x.cr=0;x.mr=0;x.f=f;x.side=null;cnt(h);R();react('care','Начнём подход заново')}, /* смена ноги — подход не засчитан */
  onRep:(c,h)=>{if(!S.ai||S.ph!='run')return;x.r=c;x.cr=(x.cr||0)+1;cnt(h);if(x.r>=e.r)fin('done');else{R();if(!h||!h.length)react('rep','Повтор '+c+' — отлично!')}},
  onFail:(f,h)=>{if(!S.ai||S.ph!='run')return;x.f=f;cnt(h);R();react('care','Попробуем спокойнее')},
  onLost:()=>{x.lost=(x.lost||0)+1},
  onError:()=>{if(!S.ai)return;S.camOff=1;x.camFail=1;vSay('tech_fail');R()}})}
function rep(ok){const x=X(S.b,S.e),e=B[S.b].ex[S.e];if(ok){x.r++;x.mr=(x.mr||0)+1}else x.f++;
 if(x.r>=e.r)return fin('done',{src:'manual'});R();if(ok)vSay('count',{text:String(x.r)});react(ok?'rep':'care',ok?'Повтор '+x.r:'Попробуем спокойнее')}
function runStage(e,x,bad){
 const segs=Array.from({length:e.r},(_,i)=>`<i class="${i<x.r?'on':''}"></i>`).join('');
 const manual=`<div class="row"><button class="btn" data-click="rep|1">Повтор сделан</button><button class="btn ghost" data-click="rep|0">Не получился</button></div>`;
 const tail=`${x.f>=N?'<button class="btn ghost" data-click="setPh|skip">Пропустить упражнение</button>':''}${bad}<button class="link" data-click="setPh|self">Камера не сработала — отметить выполнение с моих слов</button>`;
 const cnt=`<div class="segs">${segs}</div><div class="cnt"><span><b>${x.r}</b> из ${e.r}</span><span>неудач: ${x.f}</span></div>`;
 if(S.ai)return `<div id="camslot"></div>`+cnt+(S.camOff?manual+`<p class="mut"><small>Распознавание недоступно. Повторы отмечаешь ты: в журнале для врача будет пометка «отмечено вручную».</small></p>`:`<p class="mut"><small>Повторы считает камера. Ручные отметки здесь не нужны.</small></p>`)+tail;
 return cvNote()+`<div class="cam"><video id="cam" autoplay playsinline muted></video>${S.camOff?'<div class="nocam">Камера недоступна. Отмечай повторы кнопками ниже.</div>':'<span class="rec">● запись</span>'}</div>`+cnt+manual+
  `<p class="mut"><small>${noCvTxt()}: отмечай повторы сам(а). В журнале для врача будет пометка «отмечено вручную».</small></p>`+tail}
function vSelf(e,x){return `<div class="card"><b>Отметить выполнение с твоих слов</b><p>Камера не подтвердила повторы. Если ты сделал(а) упражнение, укажи, сколько получилось. В журнале для врача будет пометка «со слов пациента».</p>
 ${e.r?`<label>Сколько повторов сделано<input type="number" id="selfn" min="0" max="${e.r*3}" value="${e.r}" inputmode="numeric"></label>`:''}</div>
 <button class="btn" data-click="selfReport">Подтвердить</button><button class="link" data-click="setPh|run">Вернуться к упражнению</button>`}
function selfReport(){const e=B[S.b].ex[S.e],x=X(S.b,S.e);x.camFail=1;
 const n=Math.max(0,parseInt(($('#selfn')||{}).value,10)||0);x.r=n;fin(n>=e.r?'done':'part',{src:'patient'})}
/* единая точка завершения упражнения */
function fin(st,o={}){const e=B[S.b].ex[S.e],k=e.id,x=S.ex[k]||(S.ex[k]={r:0,f:0,owner_id:S.uid}),s0=stage(),r=S.rec;
 x.st=st;x.src=o.src||(timed(e)?'timer':(x.mr?'manual':'cv'));if(o.note!=null)x.note=o.note;
 if(S.t&&S.t.k==k&&window.tEl)x.sec=Math.round(tEl()/1000);x.at=now();
 const gain=st=='done'?(care(),award(k)):'';
 S.rec=null;
 const end=u=>{logEx(e,x,{video:!!u});if(e.r&&u){S.vid.unshift({n:e.n,exId:e.id,t:'Сегодня, '+now(),st,src:x.src,ok:0,c:'',u});gcVideos()}else if(u)releaseVideo(u);S.up=null;
  const up=stage()>s0;
  toast(up?`Новый образ: ${ST[stage()]}!${gain}`:st=='done'?`Выполнено!${gain}`:st=='part'?'Сохранено: частично выполнено. Награда — за полное выполнение':'Упражнение пропущено. Отметка в журнале');
  go('block',S.b);
  saveDebounced();
  if(st=='done'){react('done','Отличная работа!');vSay(up?'stage_up':'finish')}else{react('calm','Ничего страшного. Продолжим, когда будет удобно.',1);vSay(st=='skip'?'skip':'say',st=='skip'?{}:{text:'Сохранила, сколько сделано.'})}
  normCheck()};
 if(S.ai){S.ai=0;S.camOff=0;Cam.stop().then(u=>end(u||S.up||null));return}
 if(r&&r.state!='inactive'){r.onstop=()=>{const u=URL.createObjectURL(new Blob(S.ch,{type:r.mimeType||'video/webm'}));S.ch=[];end(u)};r.stop()}else end(S.up||null);
 stopCam()}

/* ---------- ухудшение самочувствия ---------- */
function worse(){const e=B[S.b].ex[S.e],k=e.id,x=S.ex[k]||(S.ex[k]={r:0,f:0,owner_id:S.uid});
 vStop();calmMode();vSay('worse');
 if(S.t&&S.t.k==k&&window.tEl)x.sec=Math.round(tEl()/1000);
 x.st='worse';x.src=timed(e)?'timer':(x.mr?'manual':(aiOk(e)?'cv':'manual'));x.at=now();
 S.al.unshift({kind:'worse',t:now()+' · '+e.n,x:WORSE_LBL+'. Упражнение остановлено. Сделано: '+factTxt(e,x),owner_id:S.uid});
 const r=S.rec;S.rec=null;
 const after=u=>{logEx(e,x,{video:!!u});if(e.r&&u){S.vid.unshift({n:e.n,exId:e.id,t:'Сегодня, '+now(),st:'worse',src:x.src,ok:0,c:'',u});gcVideos()}else if(u)releaseVideo(u);S.ph='worse';saveDebounced();R()};
 if(S.ai){S.ai=0;S.camOff=0;Cam.stop().then(u=>after(u))}
 else if(r&&r.state!='inactive'){r.onstop=()=>{const u=URL.createObjectURL(new Blob(S.ch,{type:r.mimeType||'video/webm'}));S.ch=[];after(u)};r.stop()}
 else after(null);
 if(window.tStop)tStop();if(S.stream){S.stream.getTracks().forEach(t=>t.stop());S.stream=null}
 react('calm','Я рядом. Отдыхай.',1)}
function vWorse(e,x){return `<div class="card warn serious"><b>Мы остановили упражнение. Не продолжай его сейчас.</b>
 <p>${esc(STOP_COMMON)}</p>
 <p class="mut"><small>Событие «${WORSE_LBL}» сохранено в журнале на этом устройстве: упражнение, время (${esc(x.at||now())}), сделано ${factTxt(e,x)}. В этой версии врачу автоматически ничего не отправляется — при необходимости свяжись с ним сам(а).</small></p></div>
 <div class="card"><label for="wn"><b>Опиши, что ты чувствуешь</b> <small class="mut">(необязательно)</small></label><textarea id="wn" rows="3" placeholder="Например: боль в пояснице усилилась на 3-м повторе">${esc(x.note||'')}</textarea></div>
 <button class="btn" data-click="worseSave">Сохранить и выйти к программе</button>`}
function worseSave(){const x=X(S.b,S.e),n=($('#wn')||{}).value||'';x.note=n;const l=S.log.find(r=>r.id===x.logId);if(l)l.note=n;
 const a=S.al.find(a=>a.kind=='worse');if(a&&n)a.x+=' Комментарий пациента: '+n;toast('Сохранено в журнале');go('block',S.b)}

/* ---------- дневник ---------- */
function vDiary(){return `<div class="pagehead"><div><h1>Дневник симптомов</h1><p class="mut">Короткая отметка помогает врачу видеть динамику.</p></div></div><div class="card warn">${STOP_COMMON}</div>
<div class="grid g2"><div><h2>Новая запись</h2><div class="card"><label>Уровень боли: <b id="pv">3</b> из 10</label><input type="range" id="pn" min="0" max="10" value="3" data-input="painVal|@value">
<p><label class="chk"><input type="checkbox" id="rd"><span>Боль отдаёт в ногу</span></label></p><textarea id="dc" rows="3" placeholder="Комментарий"></textarea></div>
<button class="btn" data-click="saveD">Сохранить запись</button></div><div><h2>Прошлые записи</h2>`+S.diary.map(d=>`<div class="card"><b>${esc(d.d)}: боль ${d.p} из 10</b>${d.r?' · отдаёт в ногу':''}<br><small class="mut">${esc(d.c||'Без комментария')}</small></div>`).join('')+`</div></div>`}
function saveD(){S.diary.unshift({d:'Сегодня, '+now(),p:$('#pn').value,r:$('#rd').checked,c:$('#dc').value,owner_id:S.uid});toast('Запись сохранена на этом устройстве');R()}

/* ---------- прогресс ---------- */
function stageTip(i){toast(i<=stage()?JK[i]:'Образ откроется позже')}
function vProg(){const n=nd(),s=stage(),bd=B.filter((_,i)=>bs(i)=='done').length,w=S.course.weeks;
 const a=[['Первый шаг','Выполнено первое упражнение',n>=1],['Блок целиком','Завершён любой блок',bd>=1],['Серия 3 дня','Занятия три дня подряд',S.streak>=3]];
 return `<div class="pagehead"><div><h1>Прогресс</h1><p class="mut">Ящерка растёт от выполнения плана врача, а не от нагрузки. Стадии — игровой прогресс, а не оценка здоровья.</p></div></div>
 <div class="grid g2"><div class="card"><div class="cnt"><span>Серия</span><b>${S.streak} дн.</b></div></div><div class="card"><div class="cnt"><span>Выполнено сегодня</span><b>${n}</b></div></div></div>
 <h2>Стадии ящерицы</h2><div class="gal">`+ST.map((nm,i)=>`<button class="card" style="opacity:${i<=s?1:.35};padding:8px;text-align:center" data-click="stageTip|${i}">${liz(i,1)}<small><b>${i<=s?nm:'Закрыто'}</b></small></button>`).join('')+`</div>
 <h2>Достижения</h2><div class="grid g2">`+a.map(([t,d,ok])=>`<div class="card" style="opacity:${ok?1:.5}"><b>${ok?'✓ ':''}${t}</b><br><small class="mut">${d}</small></div>`).join('')+`</div>
 <h2>Как растёт ящерка</h2><div class="card"><ul style="padding-left:20px;margin:0"><li>Курс: ${w} нед. Полный рост рассчитан на закрытую норму примерно в 80% дней.</li><li>Очки дают только выполненные упражнения. Частичное выполнение, пропуск и остановка из-за самочувствия не штрафуются, но и очков не дают.</li><li>Пропуски замедляют рост, но ничего не отнимают: ящерка просто скучает и ждёт.</li></ul><p class="mut" style="margin:8px 0 0"><small>Дни с закрытой нормой: ${S.loy}. До подарка: ${6-S.loy%6} дн.</small></p></div>
 <details class="demo2"><summary>Для демонстрации команды</summary><div class="row"><button class="btn sm ghost" data-click="demoDay">День с закрытой нормой</button><button class="btn sm ghost" data-click="demoMiss">Пропуск дня</button><button class="btn sm ghost" data-click="askNotif">Включить напоминания</button></div></details>`}

/* ---------- настройки ---------- */
function vSettings(){const fq=Object.keys(FREQ_L);
 return `<div class="pagehead"><div><h1>Настройки</h1><p class="mut">Голос ящерицы и данные на этом устройстве.</p></div></div><div class="grid g2"><div>
 <h2>Голос</h2><div class="card">
 <label class="chk"><input type="checkbox" ${S.vs.on?'checked':''} data-change="setVoiceOn|@checked"><span>Озвучивать подсказки</span></label>
 <label>Громкость: <b>${Math.round(S.vs.vol*100)}%</b><input type="range" min="0" max="1" step="0.1" value="${S.vs.vol}" data-change="setVol|@num"></label>
 <label style="display:block;margin-top:8px">Как часто комментировать<select data-change="setFreq|@value">${fq.map(f=>`<option value="${f}" ${S.vs.freq==f?'selected':''}>${FREQ_L[f]}</option>`).join('')}</select></label>
 <small class="mut">«Редко» — только важные подсказки и счёт; «часто» — ещё и похвала. Важные подсказки всегда дублируются текстом.</small>
 <div class="row"><button class="btn ghost sm" data-click="voiceTest">Проверить голос</button><button class="btn ghost sm" data-click="vRepeat">🔁 Повторить подсказку</button></div>
 <p class="mut"><small>Сейчас звучит системный голос браузера. Когда команда подготовит аудиофайлы, они подключатся без изменения логики.</small></p></div></div><div>
 <h2>Данные</h2><div class="card"><p>${storageOk?'Прогресс, журнал и настройки сохраняются в этом браузере на этом устройстве. На сервер ничего не отправляется.':'Браузер не разрешил сохранять данные: после перезагрузки прогресс сбросится.'}</p>
 <p class="mut"><small>Статус хранилища: <b>${storageOk?'сохранение работает':'ошибка — '+storageReasonText()}</b></small></p>
 <p class="mut"><small>Версия приложения: <b>${esc(APP_BUILD)}</b></small></p>
 <div class="row"><button class="btn ghost sm" data-click="openErrors">Показать ошибки (${errCount()})</button><button class="btn ghost sm" data-click="downloadErrors">Скачать ошибки (JSON)</button></div>
 <button class="btn ghost" data-click="resetDemo">Сбросить демо-данные</button></div>
 <h2>Мои данные</h2><div class="card"><p style="margin-top:0"><small>Сохраните копию на телефон или компьютер: браузер может очистить хранилище, а при смене телефона данные не переносятся сами.</small></p>
 <div class="row"><button class="btn sm" data-click="exportMyData">Скачать мои данные (JSON)</button><label class="btn ghost sm filebtn">Восстановить из файла<input type="file" accept=".json,application/json" data-change="restoreData|@el"></label></div>
 <p class="mut" style="margin-bottom:0"><small>Восстановление заменит данные на этом устройстве. Прежние данные сохранятся одной резервной копией.</small></p></div>
 <h2>Согласие на обработку данных</h2><div class="card">${hasPd()?`<p style="margin-top:0">Согласие дано ${esc(fmtDate(S.pd.at))}. <button class="link inline-link" data-click="openPdText">Текст согласия</button></p>
 <button class="btn ghost" data-click="withdrawPd">Отозвать согласие</button><p class="mut" style="margin-bottom:0"><small>При отзыве все данные «Ящерицы» на этом устройстве будут удалены. Перед этим можно скачать их выше.</small></p>`
  :`<p class="mut" style="margin:0">Согласие не дано.</p>`}</div>
 ${pwaCard()}
 <details class="demo2"><summary>Вход для врача</summary><div class="card"><label for="dcode">Код врача</label><input type="text" id="dcode" autocomplete="off" autocapitalize="characters" placeholder="Демоверсия: введите слово «врач»" style="width:100%"><button class="btn ghost" data-click="doctorLogin">Войти как врач</button><p class="mut" style="margin-bottom:0"><small>Можно открыть и по ссылке вида …/index.html#doc=КОД. В прототипе это разделение экранов, а не защита данных.</small></p></div></details>
 </div></div>`}
const fmtDate=iso=>{try{return new Date(iso).toLocaleString('ru',{day:'2-digit',month:'2-digit',year:'numeric',hour:'2-digit',minute:'2-digit'})}catch(e){return String(iso||'')}};
function pwaCard(){
 let body;
 if(isStandalone())body='<p style="margin:0">✅ Ящерица установлена и открыта как приложение.</p>';
 else if(PWA.evt)body='<p style="margin-top:0">Установите «Ящерицу» на главный экран: она будет открываться как приложение и работать без интернета.</p><button class="btn" data-click="installApp">Установить на экран</button>';
 else if(isIOS())body='<p style="margin:0">iPhone: откройте страницу в Safari, нажмите «Поделиться» <b>⎋</b> → «На экран „Домой“».</p>';
 else body='<p style="margin:0"><small>Установка на экран доступна, когда приложение открыто по защищённому адресу (https). Android/Chrome: меню ⋮ → «Установить приложение» или «Добавить на главный экран».</small></p>';
 const st=PWA.persisted==null?'':`<p class="mut" style="margin-bottom:0"><small>Защита данных от автоочистки браузером: <b>${PWA.persisted?'включена':'не включена'}</b></small></p>`;
 return `<h2>Приложение на телефоне</h2><div class="card">${body}${st}</div>`}

/* ===================================================================
   Упражнения по таймеру: «Дыхание» и «Ходьба» (камера не используется)
   Время считается по часам устройства — не сбивается, если экран погас.
   =================================================================== */
const T={iv:0,wl:null};
function tInit(e,k,keep){if(keep&&S.t&&S.t.k==k&&!['end','walkdone'].includes(S.t.phase))return;tStop();
 const br=e.blk=='breath';S.t={k,kind:br?'br':'walk',total:(br?brMin(e):e.min)*60000,el:0,run:0,since:0,step:0,key:-1,half:0,feel:null,man:0,
  phase:br?(e.mode=='short'?'practice':'prep'):'walk'};
 if(br&&S.t.phase=='prep')say(PREP(e)[0])}
function tEl(){const t=S.t;return t?t.el+(t.run?Date.now()-t.since:0):0}
function tStart(){const t=S.t;if(!t||t.run)return;t.run=1;t.since=Date.now();clearInterval(T.iv);T.iv=setInterval(tick,100);
 if(t.el>0)vSay('resume');
 if(t.kind=='br'&&navigator.wakeLock)navigator.wakeLock.request('screen').then(w=>T.wl=w).catch(()=>{})}
function tPause(){const t=S.t;if(!t||!t.run)return;t.el=tEl();t.run=0;clearInterval(T.iv);vSay('pause');R()}
function tStop(){clearInterval(T.iv);T.iv=0;const t=S.t;if(t&&t.run){t.el=tEl();t.run=0}
 if(T.wl){T.wl.release().catch(()=>{});T.wl=null}}
function tick(){const t=S.t;if(!t)return;
 if(t.phase=='learn')return breath(Date.now()-t.ls,0);
 const el=tEl(),left=t.total-el,tm=$('#tmr'),tb=$('#tbar');
 if(tm)tm.textContent=fmt(left);if(tb)tb.style.width=Math.min(100,el/t.total*100)+'%';
 if(t.kind=='br')breath(el,1);
 else if(!t.half&&el>=t.total/2){t.half=1;say('Половина времени позади. Продолжай в комфортном темпе.')}
 if(left<=0){t.el=t.total;tStop();
  if(t.kind=='br'){t.phase='end';vSay('say',{text:'Отлично! Ты завершил дыхательную практику.',mood:'joy',prio:1})}
  else{t.phase='walkdone';vSay('say',{text:'Время ходьбы закончилось. Отлично!',mood:'joy',prio:1})}
  R()}}
const sndBtn=()=>vq();

/* --- Дыхание: этапы и тексты из модуля «Дыхание» (документ команды). Положение сидя — [ТРЕБУЕТ ПРОВЕРКИ ВРАЧОМ] --- */
const B_LIE='Ляг на спину. Согни ноги в коленях и поставь стопы на поверхность. Расслабь плечи и шею.';
const B_SIT='Сядь удобно, обопрись спиной на спинку стула, стопы поставь на пол. Расслабь плечи и шею.';
const B_HANDS='Положи одну руку на грудь, а вторую — на живот чуть ниже рёбер. Постарайся почувствовать движения живота во время дыхания.';
const B_LEARN='При вдохе диафрагма опускается, а живот мягко поднимается. При выдохе живот постепенно возвращается обратно. Дыши спокойно, без усилия.';
const B_SHORT='Займи исходное положение, руки — на груди и на животе. Дыши спокойно, без усилия.';
const PREP=e=>[e.pos=='sitting'?B_SIT:B_LIE,B_HANDS];
const FEEL=['Комфортно','Без изменений','Появилось головокружение','Стало некомфортно'];
function breath(ms,voice){const t=S.t,rh=S.rh,h=(rh.h||0)*1000,I=rh.i*1000,O=rh.o*1000,cyc=I+h+O+h,n=Math.floor(ms/cyc),p=ms%cyc;
 let ph,f;if(p<I){ph=0;f=p/I}else if(p<I+h){ph=1;f=1}else if(p<I+h+O){ph=2;f=1-(p-I-h)/O}else{ph=3;f=0}
 const ea=.5-.5*Math.cos(Math.PI*f),ring=$('#bring'),av=$('#bav'),pe=$('#bph'),bub=$('#bbub');
 if(ring)ring.style.transform=`scale(${.68+.34*ea})`;
 if(av)av.style.transform=`scale(${1+.06*ea},${1+.035*ea})`;
 if(pe)pe.textContent=['Вдох','Задержка','Выдох','Пауза'][ph];
 const key=n*4+ph;if(key==t.key)return;t.key=key;
 if(!voice)return;
 const IN=['Мягкий вдох через нос','Вдох. Плечи расслаблены','Вдох. Живот мягко поднимается'],OUT=['Плавный выдох','Выдох. Отпусти напряжение','Выдох, живот возвращается'];
 const txt=ph==0?IN[n%3]:ph==2?OUT[n%3]:'Короткая пауза, без усилия';
 if(bub)bub.textContent=txt;
 vSay('breath',{text:ph==0?'Вдох':ph==2?'Выдох':'Пауза'})}
function boxToggle(){S.box=!S.box;S.rh=S.box?{i:4,o:4,h:4}:{i:4,o:6,h:0};toast(S.box?'Квадратное дыхание. Задержки короткие: при головокружении дыши обычно':'Плавное дыхание');R()}
const brMin=e=>{const n=S.brDone||0;return Math.min(e.min,n<2?2:n<4?3:e.min)};
function avatar(txt){return `<div class="av"><div class="ring" id="bring"></div><img id="bav" src="${IMG[stage()]}" alt="Ящерица-помощник"></div><div class="bub" id="bbub">${esc(txt)}</div>`}
function vBreath(e,x,bad){const t=S.t;
 const man=`<button class="btn ghost" data-click="bManual">Гимнастика завершена</button><p class="mut"><small>Нажми, если занятие прервалось из-за технического сбоя, а гимнастику ты выполнил(а). В журнале для врача будет пометка «со слов пациента».</small></p>`;
 const note=e.note?`<div class="card warn"><b>Рекомендация врача</b><br>${esc(e.note)}</div>`:'';
 const skip=`<button class="link" data-click="skipFromTimer">Пропустить</button>`;
 if(t.phase=='end')return vBreathEnd(e);
 if(t.phase=='prep'){const st=PREP(e),last=t.step>=st.length-1;
  return `<p class="mut">Это упражнение поможет освоить спокойное диафрагмальное дыхание. Следуй подсказкам и не старайся дышать слишком глубоко. Сегодня ${brMin(e)} из ${e.min} мин: время растёт постепенно.</p>`+avatar(st[t.step])+note+
  `<button class="btn" data-click="bNext">${last?'Я готов(а)':'Дальше'}</button>`+man+bad+skip}
 if(t.phase=='learn')return avatar(B_LEARN)+`<div class="phase" id="bph"></div><p class="mut" style="text-align:center"><small>Посмотри на ящерицу: кольцо расширяется на вдохе и сужается на выдохе.</small></p><button class="btn" data-click="bPractice">Начать практику</button>`+man+bad+skip;
 const started=t.run||t.el>0;
 return `<div class="big" id="tmr">${fmt(t.total-tEl())}</div><div class="tbar"><i id="tbar" style="width:${Math.min(100,tEl()/t.total*100)}%"></i></div>`+
  avatar(started?(t.run?'Дыши вместе со мной':'Пауза. Продолжай, когда будешь готов(а).'):(e.mode=='short'?B_SHORT:'Когда будешь готов(а), нажми «Начать».'))+
  `<div class="phase" id="bph" aria-live="polite"></div>`+note+
  (t.run?`<button class="btn ghost" data-click="tPause">Пауза</button>`:`<button class="btn" data-click="timerStart">${started?'Продолжить':'Начать'}</button>`)+
  `<button class="btn ghost sm" data-click="boxToggle">${S.box?'Квадратное 4-4-4-4. Вернуть плавное':'Попробовать квадратное дыхание 4-4-4-4'}</button><div class="row"><button class="btn ghost sm" style="flex:1" data-click="rhy|1">Медленнее</button><button class="btn ghost sm" style="flex:1" data-click="rhy|-1">Быстрее</button></div><p class="mut" style="text-align:center"><small>Ритм: вдох ${S.rh.i} с · выдох ${S.rh.o} с. Это ориентир — подбери комфортный для себя.</small></p>`+man+bad+skip}
function bNext(){const t=S.t,e=B[S.b].ex[S.e],st=PREP(e);
 if(t.step<st.length-1){t.step++;say(st[t.step]);return R()}
 t.phase='learn';t.ls=Date.now();t.key=-1;clearInterval(T.iv);T.iv=setInterval(tick,100);say(B_LEARN);R()}
function bPractice(){const t=S.t;clearInterval(T.iv);t.phase='practice';t.el=0;t.key=-1;tStart();R()}
function rhy(d){const r=S.rh;r.i=Math.min(6,Math.max(2.5,r.i+d*.5));r.o=Math.min(8,Math.max(3,r.o+d*.5));R()}
function bManual(){const t=S.t;tStop();clearInterval(T.iv);t.man=1;t.phase='end';say('Хорошо, отмечаю гимнастику с твоих слов.');R()}
function vBreathEnd(e){const t=S.t;
 if(t.feel>=2)return `<div class="card warn serious"><b>Прекрати упражнение</b><p>Вернись к обычному спокойному дыханию. Если симптомы выраженные или не проходят — обратись за медицинской помощью.</p><small class="mut">Отметка сохранена в журнале на этом устройстве. Врачу автоматически не отправляется.</small></div><button class="btn" data-click="bDone">Понятно</button>`;
 return `<div class="av"><img class="lzimg a2" style="height:200px;width:auto" src="${IMG[stage()]}" alt="Ящерица"></div><div class="bub">${t.man?'Гимнастика отмечена с твоих слов.':'Отлично! Ты завершил(а) дыхательную практику.'}</div>`+
  `<div class="card"><div class="cnt"><span>Продолжительность</span><b>${fmt(t.el)}</b></div></div><h2>Как ты себя чувствуешь после упражнения?</h2>`+
  FEEL.map((f,i)=>`<button class="btn ghost" data-click="bFeel|${i}">${f}</button>`).join('')}
function bFeel(i){const t=S.t,e=B[S.b].ex[S.e],x=S.ex[K(S.b,S.e)];t.feel=i;x.feel=FEEL[i];
 if(i>=2){calmMode();S.al.unshift({kind:'feel',t:now()+' · '+e.n,x:'После дыхательной практики: '+FEEL[i].toLowerCase(),owner_id:S.uid});vSay('say',{text:'Прекрати упражнение и вернись к обычному спокойному дыханию.',prio:3,mood:'serious'});return R()}
 bDone()}
function bDone(){const t=S.t;S.brDone=(S.brDone||0)+1;fin('done',{src:t.man?'patient':'timer'})}

/* --- Ходьба --- */
function vWalk(e,x,bad){const t=S.t,started=t.run||t.el>0;
 if(t.phase=='walkdone')return `<div class="av"><img class="lzimg a4" style="height:200px;width:auto" src="${IMG[stage()]}" alt="Ящерица"></div><div class="bub">Время ходьбы закончилось. Отлично!</div><button class="btn" data-click="walkDone">Отметить выполненным</button>`;
 return `<div class="big" id="tmr">${fmt(t.total-tEl())}</div><div class="tbar"><i id="tbar" style="width:${Math.min(100,tEl()/t.total*100)}%"></i></div><p class="mut" style="text-align:center"><small>Осталось из ${e.min} мин</small></p>`+
  `<div class="av"><img class="${t.run?'walking':''}" src="${IMG[stage()]}" alt="Ящерица идёт"></div><div class="bub">${t.run?'Иди в комфортном темпе. Я слежу за временем.':started?'Пауза. Продолжай, когда будешь готов(а).':esc(e.steps[0])}</div>`+
  (t.run?`<button class="btn ghost" data-click="tPause">Пауза</button>`:`<button class="btn" data-click="wGo">${started?'Продолжить':'Начать ходьбу'}</button>`)+
  `<button class="btn ghost" data-click="wManual">Дистанция пройдена</button><p class="mut"><small>Нажми, если таймер сбился, а назначенное время ты уже прошёл(ла). В журнале для врача будет пометка «со слов пациента». Экран можно выключить: время считается по часам.</small></p>`+bad+
  `<button class="link" data-click="skipFromTimer">Пропустить</button>`}
function wGo(){if(!S.t.el)say('Начинаем. Иди в комфортном темпе.');tStart();R()}
function wManual(){tStop();fin('done',{src:'patient'})}

/* ===================================================================
   Кабинет врача. В прототипе это тот же браузер, что у пациента:
   врач видит журнал этого устройства, обмена с сервером нет.
   =================================================================== */
const DEMO_NOTE=`<div class="card demo-note"><b>Демо-режим.</b> Показаны данные, сохранённые в этом браузере на этом устройстве. Сервера и обмена данными между пациентом и врачом пока нет.</div>`;
function vIntro(){return `<div class="pagehead"><div><h1>Кабинет врача</h1><p class="mut">Как работать с «Ящерицей» между визитами пациента</p></div></div>`+DEMO_NOTE+`<div class="grid g2"><div class="card"><b>Порядок работы</b><ol style="padding-left:20px;margin:8px 0"><li>На очном приёме вы решаете, подходит ли пациенту сценарий. Приложение диагноз не ставит.</li><li>На вкладке «Программа» выберите упражнения, задайте дозировку и допустимую амплитуду.</li><li>Пациент проходит три шага: описание → видео → выполнение. Камера считает повторы для трёх упражнений, остальные отмечаются вручную или по таймеру.</li><li>На вкладке «Карточка и журнал» видно, что сделано, как это подтверждено и были ли сбои.</li><li>На вкладке «Видео и замечания» можно оставить замечание по технике.</li></ol></div><div class="card warn"><b>Важно знать</b><ul style="padding-left:20px;margin:8px 0"><li>Камера только считает повторы и даёт простые подсказки по утверждённым правилам. Технику оцениваете вы.</li><li>Источник каждого результата помечен: камера, ручная отметка, таймер или «со слов пациента».</li><li>Кнопка «${WORSE_LBL}» останавливает упражнение и создаёт отдельную запись.</li><li>Приложение не меняет программу само и не пишет «всё в порядке» при жалобах.</li><li>Стадия ящерки — игровой показатель участия, не клиническая оценка.</li></ul></div></div><button class="btn" data-click="go|edit">Собрать программу</button><h2>Пригласить пациента</h2><div class="card"><p class="mut"><small>Демо: код создаётся локально и никуда не отправляется.</small></p>${S.docCode?`<div class="codebox">${S.docCode}</div>`:''}<button class="btn ghost sm" data-click="docInvite">Создать код</button></div>`}
function vPl(){const tot=dayTotal(),dn=dayDone(),p=tot?Math.round(dn/tot*100):0;
 const demo=[['Олег Н.',92],['Ирина С.',35]];
 return `<div class="pagehead"><div><h1>Пациенты</h1><p class="mut">Выполнение программы на сегодня.</p></div></div><div class="grid g2">`+
 `<button class="card" data-click="go|card"><b>Мария К.</b><br><small class="mut">Сегодня: ${dn} из ${tot} (${p}%) · данные этого устройства</small>${miniSegs(Math.round(p/10),10)}${S.al.some(a=>a.kind=='worse')?'<br><span class="chip worse">Есть ухудшение самочувствия</span>':''}</button>`+
 demo.map(([n,q])=>`<button class="card" data-click="demoPatient"><b>${n}</b> <span class="chip">демо</span><br><small class="mut">Вымышленные данные: ${q}%</small>${miniSegs(Math.round(q/10),10)}</button>`).join('')+`</div>`}
function vCard(){
 const w=S.log.filter(r=>r.st=='worse'),fl=S.al.filter(a=>a.kind!='worse');
 const row=r=>`<tr><td>${esc(r.day==todayKey()?'сегодня':r.day)} ${esc(r.time)}</td><td>${esc(r.n)}${r.early?' <small class="mut">(досрочно)</small>':''}</td><td>${esc(r.plan)}</td><td>${esc(r.fact)}</td><td>${chip(r.st,r.src)}</td><td>${esc(SRC[r.src]||'—')}</td><td><small>${[hintTxt(r.hints),r.lost?'потеря кадра: '+r.lost:'',r.camFail?'сбой камеры':'',r.noVideo?'без видео-эталона':'',r.video?'есть видео (до перезагрузки)':'',r.feel?'самочувствие: '+r.feel:'',r.note?'комментарий: '+r.note:''].filter(Boolean).map(esc).join('; ')||'—'}</small></td></tr>`;
 return `<div class="pagehead"><div><h1>Мария К.</h1><p class="mut">Флексионный паттерн: облегчение при разгибании</p></div><div class="card" style="margin:0;padding:10px 14px">Игровая стадия: <b>${ST[stage()]}</b></div></div>`+DEMO_NOTE+
 (w.length?`<h2 class="worse-h">⚠ ${WORSE_LBL}</h2><div class="grid g2">`+w.map(r=>`<div class="card warn serious"><b>${esc(r.n)}</b> · ${esc(r.day==todayKey()?'сегодня':r.day)} ${esc(r.time)}<br><small>Сделано до остановки: ${esc(r.fact)} · источник: ${esc(SRC[r.src]||'—')}</small><br><small>${r.note?'Пациент: «'+esc(r.note)+'»':'Комментария нет'}</small></div>`).join('')+`</div>`:'')+
 (fl.length?`<h2>Другие флажки</h2><div class="grid g2">`+fl.map(a=>`<div class="card warn"><b>${esc(a.t)}</b><br><small>${esc(a.x)}</small></div>`).join('')+`</div>`:'')+
 `<h2>Программа сегодня</h2><div class="grid g2">`+B.map((b,i)=>`<div class="card"><b>${b.name}</b> ${chip(bs(i))}<br><small class="mut">${b.ex.map((e,j)=>{const x=X(i,j);return esc(e.n)+': '+(STL[x.st]||STL.todo).toLowerCase()}).join(' · ')}</small></div>`).join('')+`</div>`+
 `<h2>Журнал выполнения</h2>`+(S.log.length?`<div class="table-wrap"><table class="jt"><thead><tr><th>Когда</th><th>Упражнение</th><th>Назначено</th><th>Факт</th><th>Статус</th><th>Подтверждение</th><th>Детали</th></tr></thead><tbody>${S.log.slice(0,60).map(row).join('')}</tbody></table></div><button class="btn ghost sm" data-click="exportLog">Скачать журнал (CSV)</button>`:'<div class="card"><span class="mut">Записей пока нет.</span></div>')+
 `<h2>Дневник симптомов</h2><div class="grid g2">`+S.diary.map(d=>`<div class="card"><b>${esc(d.d)}: боль ${d.p} из 10</b>${d.r?' · отдаёт в ногу':''}<br><small class="mut">${esc(d.c||'')}</small></div>`).join('')+`</div>`}
function vVid(){return `<div class="pagehead"><div><h1>Видео и замечания</h1><p class="mut">Замечания касаются техники в рамках назначенной программы. Новые назначения и диагноз остаются за очным приёмом.</p></div></div>`+DEMO_NOTE+`<div class="grid g2">`+
 (S.vid.map((v,i)=>`<div class="card">${v.u?`<video controls playsinline src="${v.u}" style="width:100%;border-radius:12px"></video>`:`<div class="demo" style="min-height:90px">${v.gone?'Запись больше недоступна: в прототипе видео хранится в памяти и не сохраняется на устройстве.':'Видео: '+esc(v.n)+' (демо-заглушка, записи нет)'}</div>`}<p><b>${esc(v.n)}</b><br><small class="mut">${esc(v.t)}${v.src?' · '+esc(SRC[v.src]||''):''}</small> ${chip(v.st,v.src)} <span class="chip ${v.ok?'done':''}">${v.ok?'Оценено':'Не оценено'}</span></p><select id="vk${i}">${Object.keys(REM_L).map(o=>`<option value="${o}" ${v.k==o?'selected':''}>${REM_L[o]}</option>`).join('')}</select><textarea id="vc${i}" rows="2" placeholder="Замечание по технике">${esc(v.c)}</textarea><button class="btn sm" data-click="rmk|${i}">Сохранить замечание</button></div>`).join('')||'<p class="mut">Видео пока нет.</p>')+`</div>`}
function rmk(i){const v=S.vid[i];v.ok=1;v.c=$('#vc'+i).value;v.k=$('#vk'+i).value;S.rem.unshift({ex:v.n,exId:v.exId||null,k:v.k,c:v.c,owner_id:S.uid});toast('Замечание сохранено: пациент увидит его в программе на этом устройстве');R()}
function tg(id,on){const e=LIB.find(x=>x.id==id);if(on)PR[id]={r:e.r,min:e.min,a:'medium',...(id=='e9'?{pos:'lying',mode:'learn'}:{})};else delete PR[id];build();S.upd=1;R()}
/* правка программы врачом: единая точка (вызывается из inline-обработчиков) */
function prSet(id,f,v){if(!PR[id])return;PR[id][f]=v;build();S.upd=1;saveDebounced()}
function setN(v){N=Math.min(5,Math.max(3,+v||3));saveDebounced()}
function bSet(p){const sel=(f,L)=>{const o=Object.keys(L);return `<select style="width:auto" data-change="prSet|e9|${f}|@value">${o.map(v=>`<option value="${v}" ${(p[f]||o[0])==v?'selected':''}>${L[v]}</option>`).join('')}</select>`};
 return `<div class="ex"><span>Исходное положение</span>${sel('pos',POS_L)}</div><div class="ex"><span>Сценарий</span>${sel('mode',MODE_L)}</div><div class="ex"><span>Рекомендации и ограничения</span><input type="text" style="width:55%" value="${esc(p.note||'')}" placeholder="Например: дышать без задержек" data-change="prSet|e9|note|@value"></div>`}
function vEdit(){return `<div class="pagehead"><div><h1>Программа пациента</h1><p class="mut">Выберите упражнения из библиотеки. Значения дозировки условные: утверждает врач.</p></div></div><div class="grid g2">`+LIB.map(e=>{const p=PR[e.id];return `<div class="card"><label class="chk"><input type="checkbox" ${p?'checked':''} data-change="tg|${e.id}|@checked"><span><b>${e.n}</b></span></label><small class="mut">Блок: ${blkName(e.blk)}${e.cam?' · камера: '+(CAM_L[e.cam]||e.cam)+(window.Cam&&Cam.supports(e.id)?' (считает повторы)':' (только запись, повторы вручную)'):' · по таймеру'}${e.only?' · только по назначению':''}</small>`+(p?`<div class="ex"><span>${e.r?'Повторы':'Минуты'}</span><input type="number" min="1" value="${p.r||p.min}" data-input="prSet|${e.id}|${e.r?'r':'min'}|@num"></div>${e.cam?`<div class="ex"><span>Допустимая амплитуда</span><select style="width:auto" data-change="prSet|${e.id}|a|@value">${Object.keys(AMP_L).map(o=>`<option value="${o}" ${p.a==o?'selected':''}>${AMP_L[o]}</option>`).join('')}</select></div>`:''}${e.id=='e9'?bSet(p):''}`:'')+`</div>`}).join('')+
 `</div><div class="card"><div class="ex"><span>Неудачных попыток до «Пропустить» (N)</span><input type="number" min="3" max="5" value="${N}" data-input="setN|@value"></div><small class="mut">Встроенные видео-эталоны появятся в следующей версии.</small></div>`+setsCard()}
function snapSet(n,el,i){const c=cfgOf(n);let v=+el.value,r=Math.round(v);if(Math.abs(v-r)<.22){v=r;el.value=r}c.n=r;const l=$('#sv'+i);if(l)l.textContent=r}
function setLim(n,k,v){const c=cfgOf(n);c[k]=Math.max(1,Math.min(10,+v||1));if(c.lo>c.hi){if(k=='lo')c.hi=c.lo;else c.lo=c.hi}c.n=Math.min(c.hi,Math.max(c.lo,c.n));S.upd=1;R()}
function setGap(n,v){cfgOf(n).gap=+v;S.upd=1;R()}
function setsCard(){return `<h2>Подходы и интервалы</h2><p class="mut"><small>Для каждого блока задайте допустимые минимум и максимум и число подходов в день. Подходы не идут подряд: следующий открывается после паузы.</small></p><div class="grid g2">`+
 B.map((b,i)=>{const c=cfgOf(b.id),q=b.id;return `<div class="card"><b>${b.name}</b><div class="ex"><span>Допустимо: от <input type="number" min="1" max="10" value="${c.lo}" style="width:56px" data-change="setLim|${q}|lo|@value"> до <input type="number" min="1" max="10" value="${c.hi}" style="width:56px" data-change="setLim|${q}|hi|@value"></span></div><label>Подходов в день: <b id="sv${i}">${c.n}</b><input type="range" min="${c.lo}" max="${c.hi}" step="0.05" value="${c.n}" data-input="snapSet|${q}|@el|${i}" data-change="markUpd"></label><label>Пауза между подходами <select data-change="setGap|${q}|@value">${[0,30,60,120,180,240].map(g=>`<option value="${g}" ${c.gap==g?'selected':''}>${g?g+' мин':'без паузы'}</option>`).join('')}</select></label></div>`}).join('')+
 `</div><h2>Длительность курса</h2><div class="card"><label>Недель <select data-change="setCourse|@value">${[2,4,6,8,12].map(w=>`<option ${S.course.weeks==w?'selected':''}>${w}</option>`).join('')}</select></label><br><small class="mut">Влияет на темп игрового роста ящерки.</small></div>`}

/* Перенесено из v8 без изменения логики: магазины, «Вместе», справочник врача. */
/* ===== Магазины: два независимых контура, две валюты ===== */
function vShopPet(){
 const owned=a=>S.items.includes(a.id);
 return `<div class="shophead pet"><div><b>🪙 Магазин Ящерки</b><br><small>Корм, уют и аксессуары. Только монеты.</small></div><span class="walletpill">🪙 ${S.coins}</span></div><div class="wrap-pet">
 <h2>Корм</h2><div class="card"><div class="ex"><span><b>🦗 Кузнечик</b><br><small class="mut">Поднимает настроение. Рост ящерки это не ускоряет</small></span><button class="btn sm" data-click="buyFood">${FOOD_PRICE} 🪙</button></div><small class="mut">В запасе: ${S.food}</small></div>
 <h2>Аксессуары</h2><div class="grid g2">`+ACC.map(a=>`<div class="card"><div class="ex"><span><b>${a.e} ${a.n}</b><br><small class="mut">${a.d}</small></span>${owned(a)?'<span class="chip done">Есть</span>':`<button class="btn sm" data-click="buyAcc|${a.id}">${a.p} 🪙</button>`}</div></div>`).join('')+
 `</div><p class="mut"><small>Монеты начисляются только за действия в приложении: упражнения и ежедневный вход. Купить монеты нельзя.</small></p></div>`}
function buyFood(){
 if(!spend('coin',FOOD_PRICE,'purchase_food'))return toast('Недостаточно монет');
 S.food++;toast('Кузнечик куплен: покормите ящерку');R();react('buy','Корм в террариуме!')}
function buyAcc(id){
 const a=ACC.find(x=>x.id==id);if(!a)return;
 if(!spend('coin',a.p,'purchase_accessory'))return toast('Недостаточно монет');
 S.items.push(a.id);toast('Аксессуар для ящерки куплен!');R();react('buy','Обновка для ящерки!')}
function vShopBonus(){
 return `<div class="shophead bonus"><div><b>⭐ Магазин Скидок</b><br><small>Купоны и промокоды. Только бонусные баллы.</small></div><span class="walletpill">⭐ ${S.bonus}</span></div><div class="wrap-bonus">
 <h2>Купоны</h2><div class="grid g2">`+COUPONS.map(c=>`<div class="card"><div class="ex"><span><b>${c.n}</b><br><small class="mut">Стоимость: ${c.p} ⭐</small></span><button class="btn sm" data-click="buyCoupon|${c.id}">${c.p} ⭐</button></div></div>`).join('')+`</div>
 <h2>Мои купоны</h2><div class="grid g2">`+(S.coupons.length?S.coupons.map(c=>`<div class="card coupon"><div class="ex"><span><b>${c.title}</b><br><small class="mut">Код: ${c.code} · ${c.value}</small></span><span class="chip done">${c.redeemed_at?'Использован':'Активен'}</span></div></div>`).join(''):'<p class="mut"><small>Пока нет купонов. Баллы начисляются за упражнения и ежедневный вход.</small></p>')+`</div>
 <p class="mut"><small>Баллы начисляются только за действия в приложении. Купить баллы нельзя. Купоны не зависят от состояния ящерки.</small></p></div>`}
function buyCoupon(id){
 const c=COUPONS.find(x=>x.id==id);if(!c)return;
 if(!spend('bonus',c.p,'purchase_coupon'))return toast('Недостаточно бонусных баллов');
 const code='YASH-'+Math.random().toString(36).slice(2,6).toUpperCase();
 S.coupons.unshift({id:Date.now(),user_id:S.uid,owner_id:S.uid,code,title:c.n,discount_value:c.v,redeemed_at:null});
 toast('Вот твой купон за баллы!');R()}

/* ===== v7: «Вместе» — совместная реабилитация без давления =====
   Принципы: вместо «онлайн» показываем прогресс по своей норме («Выполнено: 3 из 5»);
   никаких «сейчас занимается», «не занимался», рейтингов и чужих серий;
   одно мягкое сообщение в день и только когда близкий закрыл свою норму;
   статус виден только с согласия, которое можно отозвать. Совместные занятия не дают доп. очков. */
const SHOW_EXT=false; /* ссылки на чужие видео выключены, пока нет разрешений или своих роликов */
const planTotal=()=>dayTotal();
const vb=(b,f,m,u)=>b.g=='f'?f:b.g=='m'?m:u;
function bStatus(b){
 if(b.mode=='support')return 'Поддерживает вас';
 if(!b.plan)return 'Сегодня день отдыха';
 if(b.done>=b.plan)return 'Норма на сегодня закрыта';
 if(b.done>0)return 'Выполнено: '+b.done+' из '+b.plan;
 return 'Занятия ещё впереди'}
const miniSegs=(done,plan)=>plan?`<div class="segs mini" aria-hidden="true">`+Array.from({length:plan},(_,i)=>`<i class="${i<done?'on':''}"></i>`).join('')+`</div>`:'';
const rndCode=()=>'YASH-'+Math.random().toString(36).slice(2,6).toUpperCase();
/* одно мягкое сообщение в день: только если близкий закрыл норму, а вы ещё нет */
function nudgeCard(){
 if(S.pause||S.nudge===todayKey())return '';
 const tot=planTotal();if(!tot||dayDone()>=tot)return '';
 const b=S.buddies.find(x=>x.notify&&x.mode=='own'&&x.plan>0&&x.done>=x.plan);if(!b)return '';
 return `<div class="card soft"><b>${esc(b.name)} сегодня ${vb(b,'закрыла','закрыл','закрыл(а)')} свою норму — ты тоже можешь!</b><br><small class="mut">Когда вам будет удобно. У каждого своя норма, сравнивать себя не нужно.</small><div class="row"><button class="btn sm ghost" data-click="nudgeThanks">Спасибо</button><button class="link" data-click="mute|${b.id}">Отключить такие сообщения</button></div></div>`}
function mute(id){const b=S.buddies.find(x=>x.id==id);if(b)b.notify=0;S.nudge=todayKey();toast('Готово. Таких сообщений больше не будет');R()}
function bTg(id){const b=S.buddies.find(x=>x.id==id);if(b){b.notify=b.notify?0:1;R()}}
function bDel(id){S.buddies=S.buddies.filter(x=>x.id!=id);toast('Человек убран из круга');R()}
function demoNote(){toast('Анна сегодня закрыла свою норму — ты тоже можешь!')}
function docInvite(){S.docCode=rndCode();toast('Код создан (демо)');R()}
function inviteMake(){
 if(!S.consent)return toast('Сначала дайте согласие на показ статуса');
 S.inv={code:rndCode(),rel:($('#ir')||{}).value||'Близкий человек',mode:($('#im')||{}).value||'own'};R()}
function copyInv(){const i=S.inv;if(!i)return;const t='Присоединяйся ко мне в «Ящерице»: код '+i.code+'. Это демо-прототип.';
 try{navigator.clipboard.writeText(t).then(()=>toast('Приглашение скопировано'),()=>toast(t))}catch(e){toast(t)}}
function joinCode(){
 const v=((($('#jc')||{}).value)||'').trim().toUpperCase();
 if(!/^YASH-[A-Z0-9]{4}$/.test(v))return toast('Код выглядит так: YASH-AB12');
 if(!S.consent)return toast('Сначала дайте согласие на показ статуса');
 S.buddies.push({id:'j'+Date.now(),name:'Новый участник',g:'',rel:'По приглашению',mode:'own',plan:4,done:1,notify:1});
 toast('Демо: в готовой версии здесь откроется общий круг');R()}
function vTogether(){
 const tot=planTotal(),dn=dayDone();
 const mine=tot?'Выполнено: '+dn+' из '+tot:'Сегодня день отдыха';
 const chk=(on,fn,t)=>`<label class="chk"><input type="checkbox" ${on?'checked':''} data-change="${fn}"><span>${t}</span></label>`;
 const buds=S.buddies.length?`<div class="grid g2">`+S.buddies.map(b=>`<div class="card"><b>${esc(b.name)}</b> <span class="chip">${esc(b.rel)}</span><p style="margin:8px 0 0">${bStatus(b)}</p>${b.mode=='own'?miniSegs(b.done,b.plan):''}${b.mode=='own'?chk(b.notify,`bTg|${b.id}`,'Сообщить мне, когда закроет норму'):''}<button class="link" data-click="bDel|${b.id}">Убрать из круга</button></div>`).join('')+`</div>`
  :`<div class="card"><span class="mut">Пока никого. Пригласите близкого ниже.</span></div>`;
 return `<div class="pagehead"><div><h1>Вместе</h1><p class="mut">Занимайтесь рядом с друзьями, детьми, мужем или женой, партнёром. У каждого своя программа и своя норма: рейтингов и сравнений нет.</p></div></div>
<div class="grid g2"><div>
<h2>Что видят близкие</h2><div class="card"><b>${mine}</b>${miniSegs(dn,tot)}<p class="mut" style="margin:6px 0"><small>Только это. Они не видят боль, дневник, видео, названия упражнений и диагноз. Не показываем «в сети» и «сейчас занимается».</small></p>
${chk(S.consent,'setFlag|consent|@checked','Согласен(на) показывать близким это число. Отозвать согласие можно в любой момент.')}</div>
<h2>Круг близких</h2>${buds}
<p class="mut"><small>Демо: имена вымышленные. В готовой версии близкий появляется в круге только после принятия приглашения и собственного согласия.</small></p>
</div><div>
<h2>Уведомления без перегрузки</h2><div class="card">
<ul style="padding-left:20px;margin:0 0 6px"><li>Одно сообщение — когда близкий закрыл свою норму. Не чаще раза в день.</li><li>Никаких «сейчас занимается», «не занимался» и «пропустил».</li><li>Когда вы закроете свою норму, близкие получат одно тёплое сообщение, если они его включили.</li></ul>
${chk(S.quiet,'setFlag|quiet|@checked','Тихие часы: с 21:00 до 09:00 без сообщений')}${chk(S.pause,'setFlag|pause|@checked','Пауза на сегодня: не присылать сообщения от близких')}
<button class="btn ghost sm" data-click="demoNote">Показать пример сообщения</button></div>
<h2>Пригласить близкого</h2><div class="card">
<p class="mut" style="margin-top:0"><small>Подключиться можно по коду: его даёт врач или близкий человек. Если близкому меньше 18 лет, подключать его должен родитель или законный представитель.</small></p>
<label>Кто это<select id="ir"><option>Друг или подруга</option><option>Сын или дочь</option><option>Муж или жена</option><option>Партнёр или партнёрша</option><option>Другой родственник</option><option>Другое</option></select></label>
<label style="display:block;margin-top:8px">Как участвует<select id="im"><option value="own">У него или у неё своя программа: занимаемся параллельно</option><option value="support">Только поддерживает, без упражнений</option></select></label>
<button class="btn" data-click="inviteMake">Создать приглашение</button>
${S.inv?`<div class="codebox">${S.inv.code}</div><p class="mut"><small>${esc(S.inv.rel)} · ${S.inv.mode=='own'?'своя программа':'поддержка'}. В готовой версии код будет одноразовым и временным.</small></p><button class="btn ghost sm" data-click="copyInv">Скопировать приглашение</button>`:''}
<h2 style="margin-top:16px">Есть код приглашения?</h2><input type="text" id="jc" placeholder="YASH-AB12" style="width:100%" autocomplete="off"><button class="btn ghost" data-click="joinCode">Присоединиться</button></div>
<div class="card warn"><b>Совместные занятия не дают бонусов</b><br><small>Монеты, очки и рост ящерки зависят только от вашего плана. Нагрузку выше назначенной врачом приложение не поощряет.</small></div>
</div></div>`}

/* --- справочник врача: дорсопатии --- */
function vRef(){const c=(t,b)=>`<div class="card"><b>${t}</b><div style="margin-top:6px;font-size:14px">${b}</div></div>`;
 return `<div class="pagehead"><div><h1>Справочник: дорсопатии</h1><p class="mut">Краткая выжимка для врача. Приложение диагноз не ставит; тип эпизода и красные флаги определяет врач. [УТВЕРДИТЬ ВРАЧАМ]</p></div></div><div class="grid g2">`+
 c('Коды МКБ-10','Дорсопатии: M40–M54. Деформирующие: M40–M43. Спондилопатии: M45–M49. Другие: M50–M54 (M50 шейные диски, M51 другие диски, M53 другие дорсопатии, M54 дорсалгия). Неспецифическая боль внизу спины в российской КР: M54.5.')+
 c('Длительность эпизода','Острая: до 4 недель. Подострая: 5–12 недель (ACP: 4–12). Хроническая: 12 недель и более.')+
 c('Скелетно-мышечная (неспецифическая) боль внизу спины','Боль между XII ребром и ягодичными складками, не связанная с радикулопатией, стенозом и специфическими причинами (перелом, инфекция, системное воспаление, онкология). Для неё применимы домашние упражнения по назначению врача.')+
 c('Люмбоишиалгия и радикулопатия','Люмбоишиалгия по КР — преимущественно скелетно-мышечный синдром с иррадиацией в ногу, без компрессии корешка. Радикулопатия: боль или чувствительные нарушения в дерматоме, слабость в миотоме, снижение рефлексов. При радикулопатии программу назначают только после очной оценки. У ACP доказательств для радикулярной боли недостаточно.')+
 c('Красные флаги: исключить до программы','Недавняя травма или подозрение на перелом. Лихорадка, подозрение на инфекцию. Онкологический анамнез, необъяснимая потеря веса. Нарастающая слабость в ноге. Нарушение мочеиспускания или дефекации, онемение в промежности. Постоянная ночная боль. В приложении это отражено в блоке «Перед занятием» и кнопке «При выполнении упражнения самочувствие ухудшилось». Полный перечень смотрите в актуальной КР.')+
 c('ACP (США, 2017): острая и подострая боль','Объяснить пациенту благоприятный прогноз: чаще боль проходит со временем. Первая линия без лекарств: поверхностное тепло, массаж, иглоукалывание, мануальная терапия. Если нужны лекарства: НПВП или миорелаксанты. Системные глюкокортикоиды не показаны.')+
 c('ACP (США, 2017): хроническая боль','Первая линия: упражнения, междисциплинарная реабилитация, иглоукалывание, снижение стресса на основе осознанности, тай-чи, йога, упражнения на контроль движений, релаксация, КПТ. При недостаточном ответе: НПВП. Всем: оставаться активными в пределах боли.')+
 c('Как это отражено в приложении','Нагрузка по переносимости, без прогрессии «через боль». Ходьба и дыхание — вспомогательные блоки. Упражнения по Маккензи (разгибание, боковое смещение) — только по назначению врача. Дневник боли и флажки дают динамику между визитами.')+
 `</div><div class="card warn"><b>Источники</b><div style="margin-top:6px;font-size:13px">КР «Скелетно-мышечные (неспецифические) боли в нижней части спины», Минздрав РФ, утв. 2023, ID 778, M54.5. КР «Профессиональные дорсопатии пояснично-крестцового отдела», 2023. ACP, Qaseem A. et al., Ann Intern Med 2017;166(7):514–530. МКБ-10, ВОЗ.<br>КР пересматриваются: перед использованием сверяйтесь с актуальной редакцией в рубрикаторе Минздрава. Шейный и грудной отделы, деформирующие дорсопатии (M40–M43) здесь не разобраны.</div></div>`}

/* ===================================================================
   Норма дня, подарок за регулярность, демо-дни, «О прототипе», обучалка, запуск
   =================================================================== */
function normCheck(){const t=dayTotal();if(!t||dayDone()<t||S.normDay===todayKey())return;S.normDay=todayKey();S.miss=0;loyaltyTick();R()}
function giftCard(){return S.loyReady?`<div class="card soft"><b>🎁 Седьмой день в подарок</b><br><small class="mut">Ты закрыл(а) норму 6 дней. Просто приятный бонус, ничего делать не нужно.</small><button class="btn sm" data-click="claimGift">Забрать +10 ⭐</button></div>`:''}
function claimGift(){if(!S.loyReady)return;S.loyReady=0;earn('bonus',10,'loyalty_gift');react('done',pick(LZ.gift),1);toast('Подарок: +10 ⭐');R()}
function demoMiss(){S.miss++;R();lzNotify(pick(S.miss>=2?LZ.miss2:LZ.miss1))}
function demoDay(){const was=S.miss;addXp(dayXP());S.streak++;S.miss=0;loyaltyTick();care();react(was>=2?'back':'done',pick(was>=2?LZ.back:LZ.done),1);vSay(was>=2?'back':'finish');R()}
function setCourse(w){S.course.weeks=+w;rescale();S.upd=1;toast('Курс: '+w+' нед. Темп роста пересчитан');R()}

/* ---------- «О прототипе, источниках и правах» ---------- */
function openAbout(){if($('#about'))return;
 const d=document.createElement('div');d.className='ov';d.id='about';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
 d.innerHTML=`<div class="card abt"><h1>О прототипе, источниках и правах</h1>
<h2>Статус</h2><p>Это UI-прототип v9 для демонстрации идеи, а не готовый продукт. Приложение не является медицинским изделием, не ставит диагноз и не назначает лечение.</p>
<h2>Что работает и что нет</h2><ul>
<li>Данные (прогресс, журнал, дневник, настройки) хранятся только в этом браузере на этом устройстве. Сервера, входа и передачи данных врачу нет: «кабинет врача» показывает данные этого же устройства.</li>
<li>Камера считает повторы экспериментально, только для трёх упражнений: разгибание стоя, вставание со стула, отведение ноги. Точность не измерена, пороги ждут проверки врачами. Остальные упражнения отмечаются вручную или по таймеру, и это видно в журнале.</li>
<li>Видео выполнения доступно только до перезагрузки страницы.</li>
<li>Встроенные видео-эталоны появятся в следующей версии.</li>
<li>Голос — системный синтез речи браузера. Подготовлен слой для подключения собственных аудиофайлов.</li>
<li>Купоны, круг близких и коды приглашений работают в демо-режиме.</li></ul>
<h2>Сторонние компоненты</h2><ul><li>MediaPipe Tasks Vision (Google, Apache 2.0) — поставляется вместе с приложением в папке vendor/mediapipe, внешние CDN не используются.</li><li>Модель Pose Landmarker (Google) — поставляется вместе с приложением в папке vendor/mediapipe. Условия лицензии на модель проверяются перед пилотом.</li><li>Шрифты Manrope и Unbounded (SIL OFL) — загружаются с Google Fonts.</li><li>Из-за загрузки шрифтов браузер обращается к серверам Google. Видео с камеры туда не отправляется: анализ идёт на устройстве.</li></ul>
<h2>Метод Маккензи</h2><p>Часть упражнений описана по принципам метода Маккензи. Проект не связан с Институтом Маккензи. «McKenzie Method» и «MDT» — обозначения их правообладателей.</p>
<h2>Авторство</h2><p>Код прототипа разработан командой проекта, в том числе с помощью ИИ-инструментов (Claude). Тексты упражнений, реплики и пороги распознавания подлежат проверке врачами.</p>
<h2>Персональные данные</h2><p>Не вводите реальные персональные данные и не используйте прототип с реальными пациентами. Для реального запуска нужна отдельная проверка требований 152-ФЗ и к медицинскому ПО.</p>
<p class="mut"><small>Это не юридическое заключение.</small></p>
<button class="btn ghost" data-click="resetDemo">Сбросить демо-данные на этом устройстве</button>
<button class="btn" data-click="closeOverlay|@el">Закрыть</button></div>`;
 d.addEventListener('click',ev=>{if(ev.target===d)d.remove()});document.body.appendChild(d);d.querySelector('button.btn:last-child').focus()}
document.addEventListener('keydown',ev=>{if(ev.key==='Escape'){const a=$('#about')||$('#tour')||$('#errs');if(a)a.remove()}});

/* ---------- обучалка ---------- */
const TOUR=[['🏠','Программа','Здесь упражнения на сегодня. Открой блок, выбери упражнение и пройди три шага: описание, видео, выполнение.'],
 ['📖','Три шага','Сначала прочитай описание, потом посмотри видео (в этой версии его пока нет), и только потом включается камера или таймер.'],
 ['⚠️','Если стало плохо','Кнопка «'+WORSE_LBL+'» сразу останавливает упражнение. Ящерица не уговаривает продолжать, а запись сохраняется для врача.'],
 ['🦎','Ящерка','Она растёт от занятий по плану — это игра, а не оценка здоровья. За пропуски не наказывает, просто скучает.'],
 ['🪙','Монеты и баллы','Приятное дополнение: корм, уют, купоны. Рост ящерки они не ускоряют.'],
 ['⚙️','Настройки','Голос можно выключить, сделать тише или реже. Важные подсказки всегда дублируются текстом.']];
function openTour(i){let o=$('#tour');if(!o){o=document.createElement('div');o.className='ov tour';o.id='tour';o.setAttribute('role','dialog');o.setAttribute('aria-modal','true');document.body.appendChild(o)}
 if(i>=TOUR.length)return o.remove();const t=TOUR[i];
 o.innerHTML=`<div class="card"><div class="big2">${t[0]}</div><h1 style="text-align:center">${t[1]}</h1><p>${esc(t[2])}</p><div class="dots">${TOUR.map((_,k)=>`<i class="${k==i?'on':''}"></i>`).join('')}</div><div class="row">${i?`<button class="btn ghost" data-click="openTour|${i-1}">Назад</button>`:''}<button class="btn" data-click="openTour|${i+1}">${i==TOUR.length-1?'Готово':'Дальше'}</button></div><button class="link" data-click="openTour|99">Пропустить</button></div>`;
 const f=o.querySelector('.row .btn:last-child');if(f)f.focus()}


/* ---------- согласие 152-ФЗ при первом запуске ----------
   #dis — экран «Перед началом» с обязательной галочкой. Пока согласия нет, приложение под ним
   недоступно (inert). Версия текста — PD_CONSENT_VERSION: при её смене согласие спрашивается снова. */
function showGate(){const d=$('#dis'),app=$('#app');if(!d)return;d.hidden=false;d.style.display='';if(app)app.inert=true;
 const c=$('#pdok'),b=$('#pdgo');if(c)c.checked=false;if(b)b.disabled=true}
function closeGate(){const d=$('#dis'),app=$('#app');if(d){d.hidden=true;d.style.display='none'}if(app)app.inert=false}
function pdCheck(on){const b=$('#pdgo');if(b)b.disabled=!on}
function acceptPd(){if(!($('#pdok')||{}).checked)return toast('Отметьте согласие, чтобы продолжить');
 S.pd={v:PD_CONSENT_VERSION,at:new Date().toISOString(),owner_id:S.uid};saveFull();requestPersist();closeGate();R();
 if(!S.toured){S.toured=1;saveFull();openTour(0)}}
function withdrawPd(){if(!confirm('Отозвать согласие на обработку данных?\nВсе данные «Ящерицы» на этом устройстве будут удалены без возможности восстановления (если вы не скачали их заранее).'))return;
 stopCam();vStop();wipeAll();location.reload()}
function openPdText(){if($('#pdtext'))return;
 const d=document.createElement('div');d.className='ov';d.id='pdtext';d.setAttribute('role','dialog');d.setAttribute('aria-modal','true');
 d.innerHTML=`<div class="card abt"><h1>Согласие на обработку персональных данных</h1><p class="mut"><small>Черновик, версия ${esc(PD_CONSENT_VERSION)}. Текст будет проверен юристом. TBD — поля, которые ещё не заполнены.</small></p>`+
  PD_TEXT.map(([h,t])=>`<h2>${esc(h)}</h2><p>${esc(t)}</p>`).join('')+`<button class="btn" data-click="closeOverlay|@el">Закрыть</button></div>`;
 d.addEventListener('click',ev=>{if(ev.target===d)d.remove()});document.body.appendChild(d);d.querySelector('.btn').focus()}

/* ---------- действия, ранее записанные прямо в inline-атрибутах ---------- */
function closeOverlay(el){const o=el&&el.closest('.ov');if(o)o.remove()}
function setPh(ph){S.ph=ph;R()}
function setStep(i){S.vstep=i;R()}
function skipFromTimer(){tPause();setPh('skip')}
function timerStart(){tStart();R()}
function skipWithNote(){fin('skip',{note:($('#nt')||{}).value||''})}
function walkDone(){fin('done',{src:'timer'})}
function voiceTest(){vSay('greet',{force:1,prio:2})}
function demoPatient(){toast('Это вымышленный демо-пациент: карточка недоступна')}
function painVal(v){const e=$('#pv');if(e)e.textContent=v}
function hideUpd(){S.upd=0;R()}
function markUpd(){S.upd=1;R()}
function nudgeThanks(){S.nudge=todayKey();R()}
function setVol(v){S.vs.vol=v;R()}
function setVoiceOn(on){S.vs.on=on?1:0;if(!S.vs.on)vStop();R()}
function setFreq(f){S.vs.freq=f;R()}
const FLAGS=['consent','quiet','pause']; /* «Вместе»: согласие показывать статус, тихие часы, пауза */
function setFlag(k,on){if(!FLAGS.includes(k))return;S[k]=on?1:0;R()}

/* ---------- действия интерфейса: data-click / data-change / data-input ----------
   Inline-обработчиков (onclick="…") нет: их запрещает Content-Security-Policy в index.html.
   Разметка: data-click=«имя|арг1|арг2» (в кавычках). Аргументы — строки, числа (если похожи на число) и
   подстановки: @value (значение поля), @num (+значение), @checked, @el (сам элемент), @event.
   Вызвать можно только функцию из ACTIONS. Полноту списка проверяет тест харнесса. */
const ACTIONS={
 /* общее */ go,openAbout,openTour,openErrors,closeStorageWarn,downloadErrors,resetDemo,closeOverlay,toast,
 /* согласие, роли, данные, PWA */ pdCheck,acceptPd,openPdText,withdrawPd,doctorLogin,doctorExit,exportMyData,restoreData,installApp,
 /* ящерка и программа */ feed,tap,claimLogin,claimGift,stageTip,demoDay,demoMiss,askNotif,hideUpd,nudgeThanks,
 /* блок и упражнение */ skipWait,closeSet,earlyFinish,stepDone,setStep,setPh,begin,rep,selfReport,skipWithNote,worse,worseSave,
 /* таймер, дыхание, ходьба */ tPause,timerStart,skipFromTimer,bNext,bPractice,bManual,bFeel,bDone,boxToggle,rhy,wGo,wManual,walkDone,
 /* голос */ vRepeat,toggleVoice,voiceTest,setVoiceOn,setVol,setFreq,
 /* дневник, магазины, «Вместе» */ painVal,saveD,buyFood,buyAcc,buyCoupon,mute,bTg,bDel,setFlag,demoNote,docInvite,inviteMake,copyInv,joinCode,
 /* кабинет врача */ demoPatient,exportLog,rmk,tg,prSet,setN,snapSet,setLim,setGap,setCourse,markUpd};
function actArgs(raw,el,ev){return raw.split('|').slice(1).map(x=>x==='@value'?el.value:x==='@num'?+el.value:x==='@checked'?!!el.checked
 :x==='@el'?el:x==='@event'?ev:/^-?\d+(\.\d+)?$/.test(x)?+x:x)}
function runAction(type,ev){
 const el=ev.target&&ev.target.closest?ev.target.closest('[data-'+type+']'):null;if(!el||el.disabled)return;
 const raw=el.getAttribute('data-'+type)||'',name=raw.split('|')[0],fn=Object.prototype.hasOwnProperty.call(ACTIONS,name)?ACTIONS[name]:null;
 if(typeof fn!=='function'){logError({type:'action',msg:'Неизвестное действие: '+name,view:S.v,role:S.role});return}
 fn.apply(el,actArgs(raw,el,ev))}
['click','change','input'].forEach(t=>document.addEventListener(t,ev=>runAction(t,ev)));

/* ---------- запуск ---------- */
load();dayRoll();build();rescale();
R();
checkDoctorLink();window.addEventListener('hashchange',checkDoctorLink); /* ссылка врача, открытая во вкладке, где приложение уже запущено */
if(S.role=='p'&&!hasPd())showGate(); /* согласие 152-ФЗ — до любой работы с данными пациента */
registerSW();checkPersist();
/* cv.js — ES-модуль: если он не загрузился по http(s), это сбой, а не режим — пишем в журнал ошибок */
window.addEventListener('load',()=>{if(!window.Cam&&location.protocol!=='file:')logError({type:'cv',msg:'cv.js не загрузился: метки на теле и автосчёт недоступны'})});
setTimeout(()=>{if(isCalm())return;react('greet',pick(LZ.greet),1)},600);
