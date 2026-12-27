import {myNumbers,rollCounts,names,resourceOrder,discardCount,points,graph,defaults,ranges,costs,afford,rate,bankDeal,defaultBoard,piecesLeft,spots,riverPath,shapes,sizes,capacity,radiusOf} from './rules.mjs'
import {terrain,pieces,bounds,icon,sprite,colors,resourceColors} from './art.mjs'
import {play,unlock,mute} from './sound.mjs'

const $=q=>document.querySelector(q)
const esc=v=>String(v).replace(/[&<>"]/g,ch=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[ch]))
const paint=color=>`style="--color:${color}"`
// White is unreadable on the yellow and the light green, those two carry dark ink.
const res=i=>`style="--color:${resourceColors[i]};--on:${i===2||i===4?'#14213d':'#fff'}"`
const total=a=>a.reduce((n,v)=>n+v,0)
const count=(n,one,few,many)=>n+' '+(n%10===1&&n%100!==11?one:n%10>1&&n%10<5&&(n%100<10||n%100>20)?few:many)
const none=()=>[0,0,0,0,0]
const calm=matchMedia('(prefers-reduced-motion:reduce)').matches
const touch=matchMedia('(pointer:coarse)').matches
const small=matchMedia('(max-width:900px),(max-height:500px) and (max-width:1000px)')
const invite=location.hash.slice(1)
const memory={get:k=>{try{return localStorage.getItem(k)}catch{return null}},set:(k,v)=>{try{localStorage.setItem(k,v)}catch{}}}
document.body.insertAdjacentHTML('afterbegin',sprite)

let silent=memory.get('silent')==='yes'
mute(silent)
let dot=Math.min(2,Math.max(.5,Number(memory.get('dot'))||1))
let key=memory.get('seat-'+invite)||''
let state=null,g=null,me=-1
let inspecting=false
let mode=null,chosen='',tray=null,lit=0,gains=null,endsAt=0,fresh=new Set()
let queued=null,rolling=false,busy=false,busySince=0,dialogName='',mapDrawn='',toastTimer,litTimer
const preview=defaultBoard()

const cards={
  knight:['Рыцарь','Перемести грабителя и укради карту у соседа. Можно сыграть и до броска кубиков.'],
  roads:['Строительство дорог','Построй две дороги бесплатно.'],
  plenty:['Изобилие','Возьми из банка две любые карты.'],
  monopoly:['Монополия','Назови ресурс. Все игроки отдадут тебе все карты этого ресурса.'],
  vp:['Победное очко','Уже засчитано. Соперники увидят его только в конце партии.']
}

// Short name and colour for a card in hand.
const faces={knight:['Рыцарь','#14213d'],roads:['2 дороги','#8a5a2b'],plenty:['+2 карты','#0b7f6f'],monopoly:['Монополия','#8a35cf'],vp:['+1 очко','#a87400']}

/* Small pieces of markup */
const btn=(action,label,style='',disabled=false,extra='')=>`<button type="button" class="btn ${style}" data-do="${action}" ${disabled?'disabled':''} ${extra}>${label}</button>`
const byResource=(list,draw)=>resourceOrder.map(i=>draw(list[i],i))
const goods=list=>`<span class="goods">${byResource(list,(n,i)=>n?`<span class="chip" ${res(i)} title="${names[i]}">${icon('r'+i,20)}${n}</span>`:'').join('')}</span>`
const price=(cost,bag)=>{
  const left=[...bag]
  return `<span class="cost">${resourceOrder.flatMap(i=>Array.from({length:cost[i]},()=>`<i class="${left[i]-->0?'':'miss'}" ${res(i)}>${icon('r'+i,14)}</i>`)).join('')}</span>`
}
const pipMap=[[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]
const face=n=>`<svg viewBox="0 0 88 88"><rect x="1" y="1" width="86" height="86" rx="12" fill="#fff" stroke="#c9d2df" stroke-width="2"/>${pipMap[n-1].map(i=>`<circle cx="${22+i%3*22}" cy="${22+Math.floor(i/3)*22}" r="8" fill="${n===1?'#d3202f':'#14213d'}"/>`).join('')}</svg>`
const put=(q,html)=>{
  const el=typeof q==='string'?$(q):q
  if(el.html===html)return false
  // Redrawing replaces the elements, so the keyboard focus and the log position are carried over.
  const old=document.activeElement,held=old&&el.contains(old)?{...old.dataset,label:old.getAttribute('aria-label')}:null
  const past=el.querySelector('.log'),y=past?.reading?past.scrollTop:null
  el.innerHTML=el.html=html
  // The log follows the newest line unless the player has scrolled up to read.
  const lines=el.querySelector('.log')
  if(lines){lines.reading=y!==null;lines.scrollTop=y??lines.scrollHeight}
  if(held?.do||held?.spot){
    const all=[...el.querySelectorAll('[data-do],[data-spot]')]
    const next=all.find(x=>x.dataset.do===held.do&&x.dataset.spot===held.spot)||held.label&&all.find(x=>x.getAttribute('aria-label')===held.label)
    next?.focus({preventScroll:true})
  }
  return true
}
const toastInfo=text=>toast(text,'info')
function toast(text,style=''){
  clearTimeout(toastTimer)
  $('#toast').textContent=text
  $('#toast').className=style
  $('#toast').hidden=false
  toastTimer=setTimeout(()=>$('#toast').hidden=true,4200)
}

/* What the player may do now */
const paused=()=>g?.phase==='play'&&typeof g.paused==='number'
const playing=()=>g?.phase==='play'&&!paused()
const myTurn=()=>playing()&&g.turn===me
const settling=()=>g.discards?.some(Boolean)||g.moveRobber||g.victims?.length
const free=()=>myTurn()&&!g.setup&&!g.mustRoll&&!settling()&&!g.freeRoads
const forcedMode=()=>!myTurn()||g.discards?.some(Boolean)?null:g.setup?(g.setup.site===null?'house':'road'):g.moveRobber?'robber':g.freeRoads?'road':null
const lacks=p=>[2,4,1].filter(i=>p.bag[i]<costs.card[i])
const canMake=type=>free()&&(type==='card'?g.deck>0&&lacks(g.players[me]).length<=(g.players[me].finds||0):afford(g.players[me],costs[type])&&spots(g,me,type).length>0)

/* Screens */
function links(){
  if(state.url)return `<h2>Ссылка для друзей</h2><div class="url">${esc(state.url)}</div><div class="stack">${btn('copy','Скопировать ссылку','dark')}${btn('offline','Отключить онлайн')}</div><p class="hint">Друзьям нужен только браузер. Ссылка живёт, пока открыто окно сервера.</p>`
  return `<h2>Позвать друзей</h2><div class="stack">${state.active?btn('offline','Отменить подключение'):btn('online','Включить онлайн','dark')}</div><p class="hint">${esc(state.status||'При первом подключении игра скачает клиент Cloudflare (56 МБ), если его ещё нет.')}</p>`
}
function home(){
  const name=esc(memory.get('name')||'')
  const field=`<label for="nick">Как тебя зовут?</label><input id="nick" maxlength="16" autocomplete="nickname" value="${name}" placeholder="Имя за столом">`
  if(state.host)return `<h1>Калонизаторы</h1><p>Строй дороги и города, торгуйся с друзьями и первым набери ${defaults.goal} очков.</p>${field}<div class="stack">${btn('create','Собрать стол','main')}${btn('solo','Сыграть с двумя ботами')}</div>`
  const seats=state.seats||[],away=seats.filter(p=>p.free)
  const back=away.length?`<h2>Уже играешь?</h2><p class="hint">Займи своё место, если связь оборвалась или ссылка сменилась.</p><div class="stack">${away.map(p=>btn('claim-'+p.id,'Я — '+esc(p.name))).join('')}</div>`:''
  if(state.phase!=='lobby')return `<h1>Партия уже идёт</h1><p>За столом: ${seats.map(p=>esc(p.name)).join(', ')}.</p>${back||'<p class="hint">Свободных мест нет. Подожди следующую партию.</p>'}`
  return `<h1>Калонизаторы</h1><p>${esc(seats[0]?.name)} зовёт тебя за стол.</p>${seats.length<6?field+`<div class="stack">${btn('join','Сесть за стол','main')}</div>`:'<p>Все шесть мест заняты.</p>'}${back}`
}
const clockText=n=>n?n<60?n+' сек':Math.floor(n/60)+(n%60?':'+String(n%60).padStart(2,'0'):'')+' мин':'нет'
const settingRows=[
  ['goal','Очков для победы','Обычно 10, для быстрой партии 7'],
  ['hand','Максимум карт в руке','У кого больше, тот на семёрке сбросит половину'],
  ['timer','Таймер хода','Идёт после броска. На сам бросок 5 секунд, потом кубики бросятся сами']
]
const expansions=[
  ['jungle','Джунгли','Вместо пустыни. Выпало число джунглей, и соседи получают находки. Одна находка заменяет любую карту при покупке гэмблы'],
  ['river','Большая река','Течёт с гор через лес к золотому прииску. На берегах нельзя начинать, а каждая постройка у прииска даёт ещё 1 очко'],
  ['harbor','Хозяин гавани','Поселение в порту даёт 1 очко гавани, город 2. Кто первым наберёт 3, получает +2 победных очка, пока его не обгонят'],
  ['friendly','Добрый грабитель','Защищает игроков с двумя или меньшим числом открытых очков'],
  ['randomSpawn','Рандомный спавн','Первое поселение ставится случайно. Ты выбираешь обе дороги и место второго поселения']
]
const expansionRules={
  jungle:'Вместо пустыни появляются джунгли с числом. Когда оно выпадает, соседнее поселение приносит 1 находку, город — 2. Грабитель блокирует добычу. Каждая находка заменяет один ресурс при покупке гэмблы. За 3 находки можно оплатить её целиком. Находки нельзя обменять, украсть или сбросить на семёрке.',
  river:'Река идёт по прямой от гор через лес к золотому прииску на месте пустыни. В обоих кругах расстановки нельзя ставить поселения у этих трёх участков. Потом строить можно. У прииска поселение стоит 2 победных очка, город — 3. Сам прииск ресурсов не даёт.',
  harbor:'Поселение у порта даёт 1 портовое очко, город — 2. Первый, кто наберёт 3 портовых очка, получает титул и 2 победных очка. При равенстве титул остаётся у владельца. Чтобы забрать его, нужно выйти вперёд.',
  friendly:'Грабителя нельзя поставить рядом с постройкой игрока, у которого не больше 2 открытых очков. Скрытые очки с карт не учитываются. Если защищены все доступные участки, ограничение снимается. Сброс на семёрке действует как обычно.',
  randomSpawn:'В первом круге игра сама ставит каждому первое поселение в случайном разрешённом месте. От него ты прокладываешь дорогу. Во втором круге игроки ходят в обратном порядке и сами выбирают места для второго поселения и дороги. Стартовые ресурсы даёт только второе поселение.'
}
const expansionsView=()=>expansions.map(([key,label,hint])=>{
  const on=!!g.settings[key],stuck=key==='river'&&!on&&g.custom==='file'&&!riverPath(g.map)
  return `<div class="setting"><div><b>${label}</b><small>${stuck?'На этой карте реке негде течь. Выбери случайную':hint}</small></div>${state.host?`<button class="switch" role="switch" aria-checked="${on}" aria-label="${label}" data-do="set-${key}-${on?0:1}" ${stuck?'disabled':''}></button>`:`<output>${on?'есть':'нет'}</output>`}</div>`
}).join('')
const dotView=()=>`<div class="setting"><div><b>Точки для поселений</b><small>Размер на твоём экране, у других не меняется</small></div><svg class="dot" viewBox="-15 -15 30 30" width="34" height="34" aria-hidden="true"><circle r="7" fill="${colors[me]}"/><circle r="3.6" fill="#fff"/></svg><input id="dot" type="range" min="0.5" max="2" step="0.1" aria-label="Размер точек для поселений"></div>`
function showDot(){
  if(!$('#dot'))return
  $('#dot').value=dot
  $('.dot').style.setProperty('--k',dot)
}
// The slider position lives outside the markup, so redrawing the lobby does not interrupt a drag.
let sizing=false,previewing=0
const sizeNames=['Маленькая','Средняя','Большая','Огромная']
const sizeText=radius=>sizeNames[radius-2]+', '+(3*radius*(radius+1)+1)+(radius>3?' клетка':' клеток')
function showSize(){
  if(!$('#size'))return
  if(!sizing)$('#size').value=radiusOf(g.map)
  $('#size-text').textContent=sizeText(+$('#size').value)
}
function settingsView(){
  const value=(key,n)=>key==='timer'?clockText(n):n
  return settingRows.map(([key,label,hint])=>{
    const n=g.settings[key],list=key==='timer'?ranges.timer:null
    const down=list?list[list.indexOf(n)-1]:n>ranges[key][0]?n-1:undefined,up=list?list[list.indexOf(n)+1]:n<ranges[key][1]?n+1:undefined
    const step=(to,sign,name)=>`<button class="step" data-do="set-${key}-${to}" ${to===undefined?'disabled':''} aria-label="${label}: ${name}">${sign}</button>`
    return `<div class="setting"><div><b>${label}</b><small>${hint}</small></div>${state.host?step(down,'−','меньше'):''}<output>${value(key,n)}</output>${state.host?step(up,'+','больше'):''}</div>`
  }).join('')
}
let editingNick=false
function ownSeat(name){
  if(editingNick)return `<input id="new-nick" aria-label="Новый ник" maxlength="16" autocomplete="nickname" value="${esc(name)}"><button data-do="renamesave" aria-label="Сохранить ник">✓</button><button data-do="renamecancel" aria-label="Отмена">×</button>`
  return `<button class="rename" data-do="rename" title="Сменить ник"><span>${esc(name)}</span><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linejoin="round" aria-hidden="true"><path d="M3 21l1-5L17 3q1-1 2 0l2 2q1 1 0 2L8 20zM14 6l4 4"/></svg></button><small>ты</small>`
}
function lobby(){
  const n=g.players.length,shape=g.shape||'land',own=g.custom==='file'
  const seats=g.players.map((p,i)=>`<div class="seat" ${paint(colors[i])}>${i===me?ownSeat(p.name):`<span>${esc(p.name)}</span><small>${p.bot?'бот':p.online?'подключён':'нет связи'}</small>`}${state.host&&i?`<button data-do="remove-${i}" aria-label="Убрать: ${esc(p.name)}">×</button>`:''}</div>`).join('')
  const maps=(state.maps||[]).map((file,i)=>{const name=file.replace(/\.kal$/i,'');return btn('open-'+i,esc(name),own&&(g.title===name)?'dark':'')}).join('')
  const map=state.host?`<div class="three">${Object.entries(shapes).map(([key,name])=>btn('map-'+key,name,!own&&shape===key?'dark':'')).join('')}</div>
    <p class="hint">${own?'Эти карты каждый раз собираются заново.':'Нажми ещё раз, чтобы перемешать. <button class="link" data-do="save">Сохранить эту карту</button>'}</p>
    <div class="setting"><div><b>Размер карты</b><small>${own?'У готовой карты он свой. Менять можно у острова, озера и архипелага':'<span id="size-text"></span>'}</small></div>${own?'':`<input id="size" type="range" min="${sizes[0]}" max="${sizes.at(-1)}" step="1" aria-label="Размер карты">`}</div>
    ${capacity(g)<n?`<p class="warn">Здесь хватит места на ${capacity(g)}, а за столом ${n}. Выбери карту побольше.</p>`:''}
    <h2>Готовые карты</h2><div class="two">${maps}</div>
    <div class="stack">${btn('upload','Загрузить карту из файла',own&&!(state.maps||[]).some(f=>f.replace(/\.kal$/i,'')===g.title)?'dark':'')}</div>
    ${own?`<p class="hint"><b>${esc(g.title)}</b>. ${esc(g.description)}</p>`:''}
    <p class="hint">Подойдёт файл .kal. Если положить его в папку maps рядом с игрой, карта останется в этом списке.</p>`:`<p>${esc(own?g.title+'. '+g.description:shapes[shape]+'. '+sizeText(radiusOf(g.map)))}</p>`
  return `<h1>Настройки партии</h1><h2>За столом ${n} из 6</h2>${seats}${n<6?`<div class="seat empty"><span>Ждём ещё игроков</span></div>`:''}${state.host&&n<6?`<div class="stack">${btn('bot','Добавить бота')}</div>`:''}
    ${state.host?links():''}<h2>Правила</h2>${settingsView()}<h2>Дополнения</h2>${expansionsView()}<h2>Карта</h2>${map}<h2>Твой экран</h2>${dotView()}
    <div class="launch">${state.host?btn('start',n<2?'Нужен ещё хотя бы один игрок':'Начать партию','main',n<2):'Ждём, когда ведущий начнёт партию'}</div>`
}

function playersView(){
  const row=(p,i)=>{
    const stat=(id,n,title,award)=>`<span title="${title}" class="${award?'award':''}">${icon(id,17)}${n}</span>`
    const loss=discardCount(p.cards,g.settings.hand)
    const handTitle=loss?'При выпадении семёрки сбросит '+count(loss,'карту','карты','карт'):'Карты ресурсов'
    const handCount=loss?`${p.cards}<b class="loss">(−${loss})</b>`:p.cards
    const note=i===me?'ты':p.auto?'играет бот':p.bot?'бот':p.online?'':'нет связи'
    const help=state.host&&i&&!p.bot&&!p.online&&!p.auto&&playing()?btn('auto-'+i,'Отдать боту'):''
    return `<div class="player${playing()&&g.turn===i?' active':''}" ${paint(colors[i])}><span class="name">${esc(p.name)}</span><span class="score" title="Очки">${points(g,i)}</span><span class="note">${note}</span>
      <span class="stats">${stat('hand',handCount,handTitle)}${stat('card',p.devs,'Гэмбла')}${stat('knight',p.knights,'Рыцари'+(g.army===i?', самая большая армия':''),g.army===i)}${stat('length',p.length,'Длина дороги'+(g.longest===i?', самая длинная':''),g.longest===i)}${g.settings.jungle?stat('find',p.finds||0,'Находки из джунглей'):''}${g.settings.harbor?stat('anchor',p.ports||0,'Очки гавани'+(g.harbor===i?', хозяин гавани':''),g.harbor===i):''}</span>${help}</div>`
  }
  // My own block comes first, then everyone in turn order after me.
  const n=g.players.length,from=Math.max(me,0)
  return Array.from({length:n},(_,k)=>(from+k)%n).map(i=>row(g.players[i],i)).join('')
}
const bankView=()=>`<div class="bank"><header><h3>Банк</h3><span>Гэмблы: ${g.deck}</span></header><ul>${byResource(g.bank,(n,i)=>{
  const r=rate(g,me,i)
  return `<li title="${names[i]}: в банке ${n}, твой курс ${r} к 1"><span class="chip" ${res(i)}>${icon('r'+i,24)}${n}</span><span class="${r<4?'better':''}">${r}:1</span></li>`
}).join('')}</ul></div>`
function numbersView(){
  const rows=myNumbers(g,me)
  if(!rows.length)return ''
  const tokens=rows.map(({sum,blocked,cards,finds,shortage})=>{
    const items=byResource(cards,(n,i)=>n?`<span>${icon('r'+i,18)}${names[i]} ×${n}</span>`:'').join('')
    const extra=finds?`<span>${icon('find',18)}Находки ×${finds}</span>`:''
    const missing=shortage.length?'<span>В банке не хватает карт ('+shortage.map(i=>names[i]).join(', ')+')</span>':''
    const detail=blocked?'Добычу блокирует грабитель':items+extra+missing
    return `<button type="button" class="yield-token${blocked?' muted':''}${sum===6||sum===8?' hot':''}" data-do="yield-${sum}">${sum}<span class="yield-tip"><b>При выпадении ${sum}</b>${detail}</span></button>`
  }).join('')
  return '<section class="numbers"><h3>Мои числа</h3><div>'+tokens+'</div></section>'
}
const logView=()=>`<ol class="log">${g.log.toReversed().map(l=>`<li ${l.id>=0?paint(colors[l.id]):''}><svg class="log-dot" aria-hidden="true" viewBox="0 0 12 12"><circle cx="6" cy="6" r="5.25" stroke="white" stroke-width="1.5" fill="var(--color,#fff)"/></svg>${esc(l.text.replace(/ крутит гэмблу$/,' гэмблит')).replace(/\{([0-4]):(\d+)\}/g,(_,i,n)=>`<span class="mini" ${res(i)} title="${names[i]}">${icon('r'+i,14)}${n}</span>`)}</li>`).join('')}</ol>`

function dockView(){
  const p=g.players[me],left=piecesLeft(g,me)
  const hand=byResource(p.bag,(n,i)=>`<div class="card${n?'':' none'}" ${res(i)} title="${names[i]}">${icon('r'+i,30)}<small>${names[i]}</small><span>${n}</span>${gains?.[i]?`<b class="gain">+${gains[i]}</b>`:''}</div>`).join('')
  const kinds=[...new Set(p.dev.map(d=>d.type))]
  const dev=kinds.map(type=>{
    const all=p.dev.filter(d=>d.type===type)
    return `<button class="card${canPlay(type)?'':' off'}" data-do="dev-${type}" ${paint(faces[type][1])} title="${cards[type][0]}. ${cards[type][1]}" aria-label="${cards[type][0]}, ${all.length}">${icon(type,34)}<small>${faces[type][0]}</small>${all.length>1?`<b class="count">×${all.length}</b>`:''}</button>`
  }).join('')
  if(g.phase==='end')return '<div class="review"><div class="hand">'+hand+'</div>'+(dev?'<div class="hand dev">'+dev+'</div>':'')+'<div class="row">'+btn('stats','Статистика')+btn('results','Итоги партии','main')+'</div></div>'
  const make=(type,label,extra)=>`<button data-do="${type==='card'?'buy':'mode-'+type}" ${canMake(type)?'':'disabled'} aria-pressed="${free()&&mode===type}">${extra===undefined?'':`<small title="Осталось">${extra}</small>`}${icon(type,26)}<span>${label}</span>${price(costs[type],p.bag)}</button>`
  const canTrade=playing()&&!g.setup&&!g.mustRoll&&!settling()&&!g.freeRoads
  const main=myTurn()&&!g.setup?(g.mustRoll?btn('roll','Бросить кубики','main',!!settling()||!!g.freeRoads):btn('end','Закончить ход','main',!free())):''
  return `<div style="--mine:${colors[me]}"><div class="hand">${hand}</div>${dev?`<div class="hand dev">${dev}</div>`:''}<div class="split"></div>
    <div class="make">${make('road','Дорога',left.road)}${make('house','Поселение',left.house)}${make('city','Город',left.city)}${make('card','Гэмбла',g.deck)}</div><div class="split"></div>
    <div class="act"><div class="pair">${btn('trade','Обмен','',!canTrade)}${main}</div></div></div>`
}
const canPlay=type=>myTurn()&&!g.setup&&!settling()&&!g.freeRoads&&!g.played&&type!=='vp'&&g.players[me].dev.some(d=>d.type===type&&d.bought<g.serial)

function promptView(){
  const now=g.players[g.turn],who=esc(now.name)
  const say=(text,mine=false)=>[text,mine]
  if(g.discards.some(Boolean)){
    if(g.discards[me])return say('Выпало 7. Сбрось '+count(g.discards[me],'карту','карты','карт'),true)
    return say('Сбрасывают карты: '+g.players.filter((_,i)=>g.discards[i]).map(p=>esc(p.name)).join(', '))
  }
  if(!myTurn())return say(g.setup?who+(g.setup.site===null?' выбирает место':' ставит дорогу'):g.moveRobber?who+' двигает грабителя':g.victims.length?who+' выбирает, кого обокрасть':g.mustRoll?who+' бросает кубики':'Ходит '+who)
  const again=chosen?' Нажми ещё раз, чтобы подтвердить':''
  if(g.setup)return say((g.setup.site===null?(g.setup.step<g.players.length?'Поставь первое поселение.':'Поставь второе поселение, оно даст ресурсы.'):g.settings.randomSpawn&&g.setup.step<g.players.length?'Первое поселение уже стоит. Поставь дорогу от него.':'Теперь дорога от него.')+again,true)
  if(g.moveRobber)return say('Выбери участок для грабителя.'+again,true)
  if(g.victims.length)return say('У кого украсть карту? '+g.victims.map(i=>btn('steal-'+i,esc(g.players[i].name),'who',false,paint(colors[i]))).join(''),true)
  if(g.freeRoads)return say('Бесплатных дорог: '+g.freeRoads+'. Выбери место.'+again,true)
  if(g.mustRoll)return say('Твой ход. Бросай кубики',true)
  if(mode)return say({road:'Где проложить дорогу?',house:'Где поставить поселение?',city:'Какое поселение станет городом?'}[mode]+again+' '+btn('mode-off','Отмена'),true)
  return say('Твой ход. Строй, торгуйся или заканчивай',true)
}
function offersView(){
  if(!playing()||settling()||g.freeRoads)return ''
  return g.offers.map(o=>{
    const from=g.players[o.from],mine=o.from===me
    const body=mine?`<span>Отдаёшь ${goods(o.give)} за ${goods(o.want)}</span>`:`<span><b>${esc(from.name)}</b> отдаёт ${goods(o.give)} за ${goods(o.want)}</span>`
    let right=''
    if(mine){
      const waiting=g.players.filter((_,i)=>i!==me&&!o.yes.includes(i)&&!o.no.includes(i)&&(myTurn()||i===g.turn))
      right=(myTurn()?o.yes.map(i=>btn(`deal-${o.code}-${i}`,'Меняться: '+esc(g.players[i].name),'who',false,paint(colors[i]))).join(''):'')
        +`<span class="said">${waiting.length?'Думают: '+waiting.map(p=>esc(p.name)).join(', '):o.yes.length?'':'Никто не согласился'}</span>`+btn('cancel-'+o.code,'Отозвать')
    }else if(myTurn()||o.from===g.turn){
      const enough=o.want.every((n,i)=>g.players[me].bag[i]>=n)
      right=o.yes.includes(me)?`<span class="said">Твой ответ: да. Решает ${esc(from.name)}</span>`+btn('no-'+o.code,'Передумать')
        :o.no.includes(me)?`<span class="said">Твой ответ: нет</span>`+btn('counter-'+o.code,'Предложить своё')
        :btn('yes-'+o.code,enough?'Согласиться':'Не хватает карт','main',!enough)+btn('no-'+o.code,'Нет')+(myTurn()?'':btn('counter-'+o.code,'Предложить своё'))
    }else return ''
    return `<div class="offer" ${paint(colors[o.from])}>${body}${right}</div>`
  }).join('')
}

/* Trade, discard and card choices share one resource picker */
function picker(side,{have,cap,rates}={}){
  const values=tray[side]
  return `<div class="pick">${byResource(values,(n,i)=>{
    const max=have?have[i]:cap?cap[i]:99
    const full=n>=max||tray.kind!=='monopoly'&&tray.limit&&total(values)>=tray.limit
    const under=rates?`<button class="rate" data-do="add-${side}-${i}-${rates[i]}" ${n+rates[i]>max?'disabled':''} title="Добавить ${rates[i]} для обмена с банком">${rates[i]}:1</button>`:`<span></span>`
    return `<div><button class="chip${n?'':' zero'}" ${res(i)} data-do="add-${side}-${i}-1" ${full&&!n||max===0?'disabled':''} aria-label="${names[i]}: ${n}. Добавить" title="${names[i]}">${icon('r'+i,24)}${n}<small>${names[i]}</small></button>
      <div class="under"><button class="minus" data-do="add-${side}-${i}--1" ${n?'':'disabled'} aria-label="Убрать: ${names[i]}">−</button>${under}</div></div>`
  }).join('')}</div>`
}
function trayView(){
  if(!tray)return ''
  const close='<button class="close" data-do="tray-off" aria-label="Закрыть">×</button>'
  const bag=g.players[me].bag
  if(tray.kind==='discard'){
    const need=g.discards[me],have=total(tray.give)
    return `<h2>Сбрось ${count(need,'карту','карты','карт')}</h2><p>На кубиках 7, а у тебя в руке больше ${g.settings.hand}. Нажимай на карты, которые не жалко.</p>${picker('give',{have:bag})}<div class="foot">${btn('discard',have<need?`Выбрано ${have} из ${need}`:'Сбросить','main',have!==need)}</div>`
  }
  if(tray.kind==='plenty'||tray.kind==='monopoly'){
    const two=tray.kind==='plenty',ready=total(tray.want)===(two?2:1)
    return `${close}<h2>${cards[tray.kind][0]}</h2><p>${cards[tray.kind][1]}</p>${picker('want',two?{cap:g.bank}:{})}<div class="foot">${btn('play-'+tray.kind,'Сыграть карту','main',!ready)}</div>`
  }
  const {give,want}=tray,rates=names.map((_,i)=>rate(g,me,i))
  const filled=total(give)&&total(want),clash=give.some((n,i)=>n&&want[i])
  const bankReady=filled&&bankDeal(g,me,give,want)&&want.every((n,i)=>n<=g.bank[i])
  const target=myTurn()?'Предложить игрокам':'Предложить: '+esc(g.players[g.turn].name)
  const credit=give.reduce((n,v,i)=>n+Math.floor(v/rates[i]),0)
  const hint=clash?'Один и тот же ресурс нельзя и отдать, и получить.':!myTurn()?'Меняться можно с тем, кто сейчас ходит.':credit?`За это банк даст ${count(credit,'карту','карты','карт')}.`:'Кнопка с курсом сразу добавит карты для обмена с банком.'
  return `${close}<h2>Обмен</h2><h3>Получаешь</h3>${picker('want',{cap:none().fill(19)})}<h3>Отдаёшь</h3>${picker('give',{have:bag,rates:myTurn()?rates:null})}<p>${hint}</p>
    <div class="foot">${myTurn()?btn('market','Обменять в банке','main',!bankReady):''}${btn('offer',target,myTurn()?'':'main',!filled||clash)}</div>`
}
function resultView(){
  if(g?.phase!=='end'||inspecting)return ''
  const order=g.players.map((_,i)=>i).sort((a,b)=>points(g,b)-points(g,a)||(b===g.winner)-(a===g.winner))
  const line=i=>{
    const own=g.houses.filter(h=>h?.owner===i),cities=own.filter(h=>h.city).length,houses=own.length-cities
    const parts=[houses&&count(houses,'поселение','поселения','поселений'),cities&&count(cities,'город','города','городов')].filter(Boolean)
    if(g.players[i].vp)parts.push(count(g.players[i].vp,'очко','очка','очков')+' с карт')
    if(g.longest===i)parts.push('длинная дорога')
    if(g.army===i)parts.push('большая армия')
    if(g.harbor===i)parts.push('хозяин гавани')
    return `<div class="place" ${paint(colors[i])}><b>${esc(g.players[i].name)}</b><strong>${points(g,i)}</strong><small>${parts.join(', ')}</small></div>`
  }
  return `<div><h2>${g.winner===me?'Победа твоя!':'Победа: '+esc(g.players[g.winner].name)}</h2>${order.map(line).join('')}<div class="foot">${btn('inspect','Осмотреть игру','dark')}${btn('stats','Статистика бросков')}</div><div class="foot">${state.host?btn('again','Вернуться в лобби','main'):'<p class="hint">Ведущий может вернуть всех в лобби и начать ещё одну партию.</p>'}</div></div>`
}

const newest=()=>document.querySelectorAll('.log').forEach(el=>{if(!el.reading)el.scrollTop=el.scrollHeight})
function render(){
  if(g?.phase!=='end')inspecting=false
  const screen=!g?'home':g.phase==='lobby'?'lobby':'play'
  document.body.dataset.screen=screen
  if(screen!=='lobby')editingNick=false
  const edit=editingNick&&$('#new-nick'),active=edit&&document.activeElement===edit
  const nick=$('#nick'),typed=nick?.value,focused=document.activeElement===nick&&nick
  if(screen!=='play'){
    if(put('#lobby',g?lobby():home())){
      if(typed!==undefined&&$('#nick')){$('#nick').value=typed;if(focused)$('#nick').focus()}
      if(edit&&$('#new-nick')){
        $('#new-nick').replaceWith(edit)
        if(active)edit.focus({preventScroll:true})
      }
      showDot()
    }
    if(g)showSize()
  }
  put('#menu',btnless('rules','Правила')+btnless('sound',silent?'<span class="long">Включить звук</span><span class="short">Звук вкл</span>':'<span class="long">Выключить звук</span><span class="short">Без звука</span>')+(screen==='play'?`<button class="phone" data-do="info">Журнал</button>`:'')+(g?.phase==='play'?btnless(paused()?'resume':'pause',paused()?'Продолжить':'Пауза'):'')+`<button class="fit" data-do="fit">Вся карта</button>`+(state.host&&g?btnless('settings',state.status&&!state.active?'Комната<span class="long">: онлайн отключён</span>':'Комната'):''))
  const shown=g||preview
  const sig=JSON.stringify([shown.map,shown.ports,shown.settings?.jungle,shown.settings?.river])
  if(sig!==mapDrawn){
    mapDrawn=sig
    base=bounds(shown.map)
    fit()
    put('#terrain',terrain(shown))
  }
  mode=screen==='play'?forcedMode()||(mode&&mode!=='robber'&&free()&&canMake(mode)?mode:null):null
  if(chosen&&!mode)chosen=''
  put('#pieces',pieces(g||{...preview,phase:'lobby'},{me,mode,chosen,fresh,lit,dot,preview:!!previewing}))
  if(screen==='play'){
    if(g.discards[me]){if(tray?.kind!=='discard')tray={kind:'discard',give:none(),limit:g.discards[me]}}
    else if(tray&&(tray.kind==='discard'||!trayAllowed()))tray=null
    put('#players',playersView())
    $('#players').style.setProperty('--cols',g.players.length>4?3:g.players.length)
    put('#side',bankView()+numbersView()+logView())
    put('#dock',dockView())
    put('#last',g.phase==='play'?'<button type="button" data-do="stats" title="Статистика бросков" aria-label="Статистика бросков"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 20V11M12 20V4M19 20V8" fill="none" stroke="currentColor" stroke-width="4"/></svg></button>'+g.dice.map(face).join(''):'')
    $('#last').title=(g.mustRoll?'Прошлый бросок: ':'Бросок: ')+total(g.dice)
    $('#last').classList.toggle('old',g.mustRoll)
    const [text,mine]=playing()?promptView():['',false]
    put('#prompt',text)
    $('#prompt').classList.toggle('mine',mine)
    put('#offers',offersView())
    document.documentElement.style.setProperty('--dock',$('#dock').offsetHeight+'px')
  }else tray=null
  put('#tray',trayView())
  $('#tray').hidden=!tray
  put('#pause',paused()?`<div><h2>Пауза</h2><p>${g.paused===me?'Её поставил ты':'Её поставил игрок '+esc(g.players[g.paused].name)}. Таймер и боты ждут. Продолжить может любой.</p>${btn('resume','Продолжить','main')}</div>`:'')
  $('#pause').hidden=!paused()
  positionBuy()
  put('#result',resultView())
  const results=g?.phase==='end'&&!inspecting
  $('#app').inert=results
  $('#result').hidden=!results
  newest()
  document.title=myTurn()||g?.discards?.[me]?'● Твой ход — Калонизаторы':'Калонизаторы'
  if($('dialog').open&&['settings','info','stats'].includes(dialogName))openDialog(dialogName)
}
const btnless=(action,label)=>`<button data-do="${action}">${label}</button>`
function trayAllowed(){
  if(!playing()||g.setup||settling()||g.freeRoads)return false
  if(tray.kind==='trade'){
    tray.give=tray.give.map((n,i)=>Math.min(n,g.players[me].bag[i]))
    return !g.mustRoll
  }
  return canPlay(tray.kind)
}

function statsView(){
  const bins=rollCounts(g),known=total(bins),high=Math.max(...bins),low=Math.min(...bins)
  const sums=n=>bins.flatMap((v,i)=>v===n?[i+2]:[]).join(', ')
  const summary=known<g.rollId?'Учтено '+known+' из '+g.rollId+' бросков. Проценты рассчитаны по доступным данным.':count(known,'бросок','броска','бросков')+' за партию'
  const rows=bins.map((n,i)=>{
    const pct=known?(100*n/known).toLocaleString('ru-RU',{maximumFractionDigits:1}):'0'
    return '<div class="bin'+(n&&n===high?' peak':'')+'"><div><strong>'+n+'</strong><i style="--share:'+100*n/(high||1)+'%"></i></div><b>'+(i+2)+'</b><small>'+pct+'%</small></div>'
  }).join('')
  return '<h2>Статистика бросков</h2><p>'+summary+'</p><div class="rolls">'+rows+'</div>'+
    (!known?'<p>Ждём первого броска.</p>':high===low?'<p>Все суммы выпадали поровну.</p>':'<p>Чаще всего: <b>'+sums(high)+'</b>　'+(low?'Реже всего':'Не выпадали')+': <b>'+sums(low)+'</b></p>')
}

/* Dialogs */
function openDialog(name){
  dialogName=name
  const d=$('dialog')
  let html=''
  if(name==='stats')html=statsView()
  if(name==='rules')html=`<h2>Как играть</h2><p>Побеждает тот, кто первым в свой ход наберёт ${(g?.settings||defaults).goal} очков.</p>
    <h3>Начало</h3><p>Каждый ставит два поселения с дорогами. Второй круг идёт в обратном порядке, и второе поселение сразу приносит по карте с соседних участков. Между поселениями всегда остаётся хотя бы один свободный перекрёсток.</p>
    <h3>Ход</h3><p>Брось два кубика. Участки, на которых стоит эта сумма, дают ресурсы всем соседям: поселению одну карту, городу две. Чем больше точек под числом, тем чаще оно выпадает. Потом торгуйся и строй сколько хватит карт.</p>
    <h3>Семёрка и грабитель</h3><p>Если выпало 7, все, у кого в руке больше ${(g?.settings||defaults).hand} карт, сбрасывают половину. Ходящий переставляет грабителя и крадёт карту у соседа этого участка. Пока грабитель стоит, участок ничего не даёт.</p>
    <h3>Обмен</h3><p>Банк меняет 4 одинаковые карты на 1 любую. Поселение у порта улучшает курс до 3 к 1 или до 2 к 1 для ресурса на порту. С игроками можно договориться о любом обмене, но участвовать должен тот, чей ход.</p>
    <h3>Очки</h3><p>Поселение даёт 1 очко, город 2. Самая длинная дорога (от 5 участков подряд) и самая большая армия (от 3 рыцарей) дают по 2. Некоторые карты гэмблы дают 1 очко.</p>
    <h3>Гэмбла</h3><p>Покупаешь карту вслепую: рыцарь, две дороги, два ресурса, монополия или очко. За ход можно сыграть одну карту, и не в тот ход, когда она куплена.</p>
    <h3>Дополнения</h3><p>Ведущий выбирает дополнения в лобби. Джунгли и Большую реку нельзя включить вместе.</p>
    ${expansions.map(([key,label])=>`<p><b>${label}${g?.settings[key]?' · включено':''}</b><br>${expansionRules[key]}</p>`).join('')}
    <h3>Поле</h3><p>Колёсико приближает карту, зажатая мышь двигает её. На телефоне то же самое делают пальцами.</p>
    <h3>Значки у игроков</h3><ul class="legend"><li>${icon('hand',22)}карт ресурсов в руке</li><li>${icon('card',22)}карт гэмблы в руке</li><li>${icon('knight',22)}сыграно рыцарей</li><li>${icon('length',22)}длина самой длинной дороги</li></ul><p>Жёлтым отмечены самая большая армия и самая длинная дорога, каждая даёт 2 очка.</p>`
  if(name==='info')html=`<h2>Стол</h2>${bankView()}${numbersView()}${logView()}`
  if(name==='settings')html=`<h2>Комната</h2>${links()}<p class="hint">Если друг потерял связь, пусть откроет ссылку и выберет своё имя. Партия сохраняется на этом ПК после каждого хода.</p>${g?.phase==='play'?`<div class="stack">${btn('tolobby','Вернуться в лобби')}</div>`:''}<p><button class="link bad" data-do="reset">Завершить партию и удалить её</button></p>`
  if(name==='buy'){
    const p=g.players[me],left=(p.finds||0)-cover.size
    html=`<h2>Чем заплатить за гэмблу?</h2><p>Находка из джунглей заменяет любую карту. Осталось находок: ${left}.</p>${[2,4,1].map(i=>{
      const on=cover.has(i),have=p.bag[i]>0
      return `<div class="setting"><span class="chip pay" ${res(i)}>${icon('r'+i,24)}</span><div><b>${names[i]}</b><small>${have?'В руке: '+p.bag[i]:'В руке нет'}</small></div>${btn('cover-'+i,on?'Находка':'Карта',on?'main':'',on?!have:!left)}</div>`
    }).join('')}<div class="foot">${btn('pay','Крутить гэмблу','main',!canMake('card')||[2,4,1].some(i=>!cover.has(i)&&!p.bag[i]))}</div>`
  }
  if(name==='tolobby')html=`<h2>Остановить партию?</h2><p>Все вернутся в лобби на свои места. Настройки и карта останутся, а постройки и карты в руках пропадут.</p><div class="foot">${btn('dialog-off','Играть дальше')}${btn('stop','В лобби','dark')}</div>`
  if(name==='reset')html=`<h2>Удалить партию?</h2><p>Все игроки отключатся, вернуть её не получится.</p><div class="foot">${btn('dialog-off','Оставить')}${btn('confirm','Удалить партию','dark')}</div>`
  if(cards[name]){
    const card=g.players[me].dev.filter(d=>d.type===name),why=name==='vp'||canPlay(name)?'':g.played?'В этом ходу карта уже сыграна.':!myTurn()?'Её можно сыграть в свой ход.':card.every(d=>d.bought>=g.serial)?'Куплена только что, сыграть можно со следующего хода.':'Сначала закончи текущее действие.'
    html=`<h2>${cards[name][0]}</h2><p>${cards[name][1]}</p>${why?`<p class="hint">${why}</p>`:''}${name==='vp'?'':`<div class="foot">${btn('play-'+name,'Сыграть карту','main',!canPlay(name))}</div>`}`
  }
  put(d,'<button class="close" data-do="dialog-off" aria-label="Закрыть">×</button>'+html)
  if(!d.open){
    d.showModal()
    const lines=d.querySelector('.log')
    if(lines)lines.scrollTop=lines.scrollHeight
  }
}

/* Looking around the board */
let base=[0,0,1,1],view={x:0,y:0,k:1},dragged=false,cover=new Set()
const fingers=new Map()
function look(){
  const [x,y,w,h]=base,clamp=(v,middle,room)=>Math.min(middle+room,Math.max(middle-room,v))
  view.x=clamp(view.x,x+w/2,w/2)
  view.y=clamp(view.y,y+h/2,h/2)
  $('#board').setAttribute('viewBox',[view.x-w/2/view.k,view.y-h/2/view.k,w/view.k,h/view.k].join(' '))
  document.body.toggleAttribute('data-moved',Math.abs(view.k-1)>.01||Math.hypot(view.x-x-w/2,view.y-y-h/2)>4)
}
function fit(){
  view={x:base[0]+base[2]/2,y:base[1]+base[3]/2,k:1}
  look()
}
// The point under the cursor stays where it is.
function zoom(factor,clientX,clientY){
  const p=new DOMPoint(clientX,clientY).matrixTransform($('#board').getScreenCTM().inverse())
  const k=Math.min(5,Math.max(.7,view.k*factor)),ratio=view.k/k
  view={x:p.x+(view.x-p.x)*ratio,y:p.y+(view.y-p.y)*ratio,k}
  look()
}
// Centre of the pressed fingers and the distance between two of them.
function middle(){
  const list=[...fingers.values()],n=list.length
  return {x:total(list.map(p=>p.x))/n,y:total(list.map(p=>p.y))/n,size:n===2?Math.hypot(list[0].x-list[1].x,list[0].y-list[1].y):0}
}

/* Dice */
const wait=ms=>new Promise(r=>setTimeout(r,ms))
const turnTo={1:[0,0],2:[0,-90],3:[-90,0],4:[90,0],5:[0,90],6:[0,180]}
const facing={1:'',2:'rotateY(90deg)',3:'rotateX(90deg)',4:'rotateX(-90deg)',5:'rotateY(-90deg)',6:'rotateY(180deg)'}
async function throwDice(dice,name){
  $('#last').innerHTML=$('#last').html=''
  const box=$('#dice'),half=small.matches?32:44,sum=total(dice)
  const cube=n=>`<div class="tilt"><div class="cube" style="transform:rotateX(${turnTo[n][0]}deg) rotateY(${turnTo[n][1]}deg)">${[1,2,3,4,5,6].map(k=>face(k).replace('<svg',`<svg style="transform:${facing[k]} translateZ(${half}px)"`)).join('')}</div></div>`
  box.innerHTML=`<div class="throw">${dice.map(cube).join('')}</div><div class="sum${sum===7?' seven':''}" style="visibility:hidden">${sum}<small>${sum===7?'Грабитель!':esc(name)}</small></div>`
  box.hidden=false
  play('dice')
  if(!calm&&!document.hidden){
    const roll=[...box.querySelectorAll('.cube')].map((el,i)=>{
      const [x,y]=turnTo[dice[i]],spin=i?-1:1
      return el.animate([{transform:`rotateX(${x+1080*spin}deg) rotateY(${y-720*spin}deg)`},{transform:`rotateX(${x}deg) rotateY(${y}deg)`}],{duration:1250+i*160,easing:'cubic-bezier(.15,.6,.25,1)'})
    })
    box.querySelector('.throw').animate([{transform:'translateY(70vh) scale(.6)',easing:'cubic-bezier(.2,.7,.3,1)'},{transform:'translateY(-70px) scale(1.12)',offset:.45,easing:'cubic-bezier(.6,0,.9,.6)'},{transform:'translateY(0)',offset:.72,easing:'ease-out'},{transform:'translateY(-16px)',offset:.84,easing:'ease-in'},{transform:'translateY(0)'}],{duration:1200})
    await Promise.race([Promise.all(roll.map(a=>a.finished)).catch(()=>{}),wait(2000)])
  }
  const label=box.querySelector('.sum')
  label.style.visibility=''
  if(sum===7)play('robber')
  if(!calm)label.animate([{transform:'scale(.3)'},{transform:'scale(1)'}],{duration:260,easing:'cubic-bezier(.3,1.7,.5,1)'})
  await wait(850)
  box.hidden=true
}

/* Network */
function difference(before,after){
  const out=new Set()
  if(!before||before.phase!=='play'||before.map.length!==after.map.length)return out
  after.roads.forEach((r,i)=>{if(r!==null&&before.roads[i]===null)out.add('edge-'+i)})
  after.houses.forEach((h,i)=>{if(h&&h.city!==before.houses[i]?.city)out.add('vertex-'+i)})
  if(after.robber!==before.robber)out.add('robber')
  return out
}
// Next to somebody's buildings the robber asks for more.
let shoutTimer=0
function shout(){
  const {vertices,centers}=graph(g.map),p=centers[g.robber]
  if(!vertices.some((v,i)=>g.houses[i]&&v.tiles.includes(g.robber)))return
  // Words fly out of the head to the left, up and to the right.
  $('#shout').innerHTML=[[-38,-30,-14,24],[-6,-54,4,0],[34,-34,14,-24]].map(([x,y,turn,from],i)=>`<g transform="translate(${p.x-26+x} ${p.y+y}) rotate(${turn})"><text text-anchor="middle" style="--x:${from}px;animation-delay:${.15+i*.28}s">дай</text></g>`).join('')
  clearTimeout(shoutTimer)
  shoutTimer=setTimeout(()=>$('#shout').innerHTML='',2400)
}
// One action per update, so the newest log line tells what happened when the board does not.
function hear(before,after){
  if(before.phase==='lobby'&&after.phase==='play'){if(after.turn===me)play('turn');return}
  if(after.phase==='end'&&before.phase==='play')return play('win')
  if(after.phase!=='play')return
  const line=after.log[0]?.text||'',news=line!==before.log[0]?.text||after.log.length!==before.log.length
  const vertex=[...fresh].find(k=>k.startsWith('vertex-'))
  const mineNow=after.turn===me&&(before.turn!==me||before.serial!==after.serial)
  if(vertex)play(after.houses[vertex.slice(7)].city?'city':'house')
  else if([...fresh].some(k=>k.startsWith('edge-')))play('road')
  else if(fresh.has('robber'))play('robber')
  else if(after.deck<before.deck||news&&line.includes(' играет «'))play('card')
  else if(news&&(line.includes(' меняет в банке ')||line.includes(' отдаёт ')))play('coins')
  else if(after.offers.some(o=>o.from!==me&&!before.offers.some(x=>x.code===o.code)))play('offer')
  if((after.expired||0)>(before.expired||0))play('late')
  if(mineNow||after.discards[me]&&!before.discards[me])setTimeout(play,vertex?500:220,'turn')
}
async function receive(data){
  data.endsAt??=data.left===undefined?0:performance.now()+data.left
  if(state&&data.boot===state.boot&&data.seq<(queued||state).seq)return
  if(rolling){queued=data;return}
  const before=g,next=data.game
  if(before&&next&&next.phase!=='lobby'&&next.rollId>before.rollId&&before.phase==='play'){
    rolling=true
    queued=data
    mode=null;chosen=''
    put('#pieces',pieces(before,{me,mode:null,chosen:'',fresh:new Set(),lit:0}))
    const roller=before.turn
    try{await throwDice(next.dice,before.players[roller]?.name||'')}finally{rolling=false}
    data=queued
    queued=null
    if(!data)return // The room closed while the dice were rolling.
    // Someone has rolled again meanwhile: show that throw too.
    if(data.game&&data.game.phase!=='lobby'&&data.game.rollId>next.rollId){g=next;return receive(data)}
    if(next.yields?.length&&total(next.dice)!==7){
      lit=total(next.dice)
      gains=next.yields[data.id]
      if(gains&&total(gains))play('gain')
      clearTimeout(litTimer)
      litTimer=setTimeout(()=>{lit=0;gains=null;if(!rolling)render()},2600)
    }
  }
  apply(data)
}
function apply(data){
  const before=g
  if(state?.url&&!data.url&&data.status)toast(data.status)
  state=data
  g=data.game||null
  if(before?.phase!==g?.phase&&$('dialog').open)$('dialog').close()
  me=data.id
  endsAt=data.endsAt
  fresh=before&&g?difference(before,g):new Set()
  if(before&&g&&(before.turn!==g.turn||before.setup?.site!==g.setup?.site)){chosen='';if(before.turn!==g.turn)mode=null}
  if(data.key&&data.key!==key){key=data.key;memory.set('seat-'+invite,key)}
  if(before&&g)hear(before,g)
  if(fresh.has('robber'))shout()
  const s=g?.stolen
  if(s&&before&&s.n!==before.stolen?.n&&s.type!==null)toastInfo(s.by===me?`Карта игрока ${g.players[s.from].name} теперь твоя: ${names[s.type].toLowerCase()}`:`${g.players[s.by].name} крадёт у тебя карту: ${names[s.type].toLowerCase()}`)
  render()
}
async function request(op,more={},signal=AbortSignal.timeout(15000)){
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,invite,key,...more}),signal})
  const data=await r.json()
  $('#connection').hidden=true
  if(!r.ok)throw Object.assign(new Error(data.error||'Ошибка запроса'),{answer:true})
  return data
}
async function send(op,more){
  // A double click is dropped quietly, a real wait gets an answer.
  if(busy||rolling&&!['reset','again','online','offline','auto'].includes(op)){
    if(rolling||performance.now()-busySince>700)toastInfo('Секунду, ещё не готово')
    return false
  }
  busy=true
  busySince=performance.now()
  try{
    const data=await request(op,more)
    receive(data)
    return true
  }catch(e){
    if(e.answer)toast(e.message)
    else $('#connection').hidden=false
    return false
  }finally{busy=false}
}
// The server holds a poll for 10 s and frees a silent seat after 22 s, so a lost poll must be dropped in between.
let hold=new AbortController(),woken=false
const wake=()=>{if(!document.hidden){woken=true;hold.abort()}}
document.addEventListener('visibilitychange',wake)
addEventListener('online',wake)
async function listen(){
  for(;;){
    hold=new AbortController()
    woken=false
    const limit=setTimeout(()=>hold.abort(),14000)
    try{
      const last=queued||state,sent=key
      const data=await request('poll',last?{boot:last.boot,seq:last.seq}:{},hold.signal)
      // A poll sent before taking a seat answers for a stranger, so it is ignored.
      if(sent===key)receive(data)
    }catch(e){
      if(woken)continue
      if(e.answer){
        // The room is gone or the link is old: say so and keep checking quietly.
        queued=null;g=null;me=-1;tray=null;mode=null;endsAt=0;state={host:false,id:-1}
        if($('dialog').open)$('dialog').close()
        render()
        state=null
        put('#lobby',`<h1>Стол закрыт</h1><p>${esc(e.message)}</p>`)
      }else{
        if(e.name!=='AbortError'&&e.name!=='TypeError'&&e.name!=='SyntaxError')console.error(e)
        $('#connection').hidden=false
      }
      await wait(1500)
    }finally{clearTimeout(limit)}
  }
}

/* Input */
function chooseSpot(id){
  // A finger covers the target, so touch screens confirm with a second tap.
  if(touch&&chosen!==id){chosen=id;return render()}
  const [kind,index]=id.split('-')
  chosen=''
  if(kind==='tile')return send('robber',{tile:+index})
  send('build',{kind,index:+index})
}
// Notepad may save Russian text in the old Windows encoding.
async function readMap(file){
  if(!file)return
  if(file.size>16000)return toast('Это не похоже на карту: файл слишком большой')
  const bytes=await file.arrayBuffer()
  let text
  try{text=new TextDecoder('utf-8',{fatal:true}).decode(bytes)}catch{text=new TextDecoder('windows-1251').decode(bytes)}
  if(await send('load',{text}))toastInfo('Карта загружена: '+g.title)
}
let chooser=null
function upload(){
  // Lives outside the lobby, which is redrawn while the file window is open.
  chooser=Object.assign(document.createElement('input'),{type:'file',accept:'.kal,.txt'})
  chooser.onchange=()=>readMap(chooser.files[0]).catch(()=>toast('Не получилось прочитать файл'))
  chooser.click()
}
// Keep the check above the card even when the phone dock scrolls.
const buyCheck=document.createElement('button')
buyCheck.id='buy-check'
buyCheck.hidden=true
buyCheck.title='Подтвердить покупку гэмблы'
buyCheck.setAttribute('aria-label',buyCheck.title)
buyCheck.innerHTML='<svg width="26" height="26" viewBox="0 0 24 24" aria-hidden="true"><path d="M4 12l5 5L20 6" fill="none" stroke="white" stroke-width="3.5" stroke-linejoin="round" stroke-linecap="round"/></svg>'
document.body.append(buyCheck)
const buyButton=()=>$('[data-do="buy"]')
function cancelBuy(){
  buyCheck.hidden=true
  buyButton()?.setAttribute('aria-pressed','false')
}
function positionBuy(){
  if(buyCheck.hidden)return
  const button=buyButton()
  if(!playing()||!button||button.disabled||!canMake('card')||tray||$('dialog').open)return cancelBuy()
  const box=button.getBoundingClientRect()
  if(box.top<48||box.top>=innerHeight)return cancelBuy()
  button.setAttribute('aria-pressed','true')
  buyCheck.style.left=box.left+box.width/2+'px'
  buyCheck.style.top=box.top-6+'px'
}
buyCheck.onclick=()=>{
  if(buyCheck.hidden)return
  cancelBuy()
  if(!canMake('card')||busy)return
  if(g.players[me].finds){
    cover=new Set(lacks(g.players[me]))
    return openDialog('buy')
  }
  send('buy')
}
document.addEventListener('click',e=>{
  if(!buyCheck.hidden&&!e.target.closest('#buy-check,[data-do="buy"]'))cancelBuy()
},true)
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!buyCheck.hidden){cancelBuy();buyButton()?.focus()}
})
addEventListener('resize',positionBuy)
$('#dock').addEventListener('scroll',positionBuy)
async function perform(action,el){
  const [verb,a,b,c,d]=action.split('-')
  const enter=()=>{const name=$('#nick').value.trim();if(!name){$('#nick').focus();toast('Сначала напиши имя');return null}memory.set('name',name);return name}
  if(verb==='rename'||verb==='renamecancel'){
    if(g?.phase!=='lobby')return
    editingNick=verb==='rename'
    render()
    if(editingNick){$('#new-nick').focus();$('#new-nick').select()}
    else $('.rename').focus()
    return
  }
  if(verb==='renamesave'){
    const input=$('#new-nick')
    if(!editingNick||!input||busy)return
    const name=input.value.trim()
    input.readOnly=true
    if(await send('rename',{name})){
      memory.set('name',name)
      editingNick=false
      render()
    }else{
      input.readOnly=false
      input.focus()
    }
    return
  }
  if(verb==='create'||verb==='solo'){const name=enter();return name&&send('create',{name,solo:verb==='solo'})}
  if(verb==='join'){const name=enter();return name&&send('join',{name})}
  if(verb==='claim'||verb==='auto'||verb==='remove'||verb==='steal')return send(verb,{id:+a,...(verb==='remove'?{name:g.players[a].name}:{})})
  if(verb==='map')return send('random',{shape:a})
  if(verb==='upload')return upload()
  if(verb==='open')return send('open',{file:state.maps[a]})
  if(verb==='set')return send('settings',{name:a,value:+b})
  if(verb==='copy'){
    try{await navigator.clipboard.writeText(state.url);el.textContent='Скопировано'}catch{prompt('Скопируй ссылку',state.url)}
    return
  }
  if(verb==='mode'){mode=a==='off'||mode===a?null:a;chosen='';tray=null;return render()}
  if(verb==='trade'){tray=tray?null:{kind:'trade',give:none(),want:none()};mode=null;return render()}
  if(verb==='yield')return el.focus({preventScroll:true})
  if(verb==='stats')return openDialog('stats')
  if(verb==='inspect'||verb==='results'){
    inspecting=verb==='inspect'
    render()
    $(inspecting?'[data-do="results"]':'[data-do="inspect"]')?.focus({preventScroll:true})
    return
  }
  if(verb==='fit')return fit()
  if(verb==='pause'||verb==='resume')return send('pause',{on:verb==='pause'})
  if(verb==='buy'){
    if(!buyCheck.hidden)return cancelBuy()
    if(!canMake('card')||busy)return
    mode=null;chosen='';tray=null
    render()
    buyCheck.hidden=false
    positionBuy()
    if(el.matches(':focus-visible'))buyCheck.focus({preventScroll:true})
    return
  }
  if(verb==='cover'){cover.has(+a)?cover.delete(+a):cover.add(+a);return openDialog('buy')}
  if(verb==='pay'){$('dialog').close();return send('buy',{use:[...cover]})}
  if(verb==='sound'){silent=!silent;memory.set('silent',silent?'yes':'no');mute(silent);if(!silent)play('gain');return render()}
  if(verb==='tray'){tray=null;return render()}
  if(verb==='add'){
    // Negative steps arrive as an empty part followed by the number.
    const step=c===''?-Number(d):Number(c),list=tray[a],i=+b
    const max=tray.kind==='plenty'?g.bank[i]:a==='give'?g.players[me].bag[i]:99
    if(tray.kind==='monopoly')list.fill(0)
    if(step>0&&(list[i]+step>max||tray.limit&&total(list)+step>tray.limit))return
    list[i]=Math.max(0,list[i]+step)
    return render()
  }
  if(verb==='market'){if(await send('market',{give:tray.give,want:tray.want})&&tray){tray.give=none();tray.want=none();render()}return}
  if(verb==='offer'){if(await send('offer',{give:tray.give,want:tray.want})){tray=null;render()}return}
  if(verb==='discard')return send('discard',{cards:tray.give})
  if(verb==='counter'){
    const o=g.offers.find(o=>o.code===a)
    if(o)tray={kind:'trade',give:o.want.map((n,i)=>Math.min(n,g.players[me].bag[i])),want:[...o.give]}
    return render()
  }
  if(verb==='yes'||verb==='no')return send('reply',{code:a,yes:verb==='yes'})
  if(verb==='cancel')return send('cancel',{code:a})
  if(verb==='deal')return send('deal',{code:a,id:+b})
  if(verb==='dev')return openDialog(a)
  if(verb==='play'){
    if((a==='plenty'||a==='monopoly')&&tray?.kind!==a){$('dialog').close();tray={kind:a,give:none(),want:none(),limit:a==='plenty'?2:1};return render()}
    const picked=tray?.want.flatMap((n,i)=>Array(n).fill(i))
    $('dialog').close()
    return send('card',{card:a,...(a==='plenty'?{resources:picked}:a==='monopoly'?{resource:picked[0]}:{})})
  }
  if(['rules','settings','info','reset','tolobby'].includes(verb))return openDialog(verb)
  if(verb==='dialog')return $('dialog').close()
  if(verb==='stop'){$('dialog').close();return send('again')}
  if(verb==='confirm'){$('dialog').close();return send('reset')}
  if(['online','offline','bot','start','roll','end','again','save'].includes(verb))return send(verb)
}
for(const event of ['pointerdown','keydown'])document.addEventListener(event,unlock,true)
document.addEventListener('click',e=>{
  const spot=e.target.closest('[data-spot]')
  if(spot)return chooseSpot(spot.dataset.spot)
  const el=e.target.closest('[data-do]')
  if(el&&!el.disabled)return perform(el.dataset.do,el)
  if(e.target===$('dialog'))$('dialog').close()
})
document.addEventListener('keydown',e=>{
  const spot=e.target.closest?.('[data-spot]')
  if(spot&&(e.key==='Enter'||e.key===' ')){e.preventDefault();chooseSpot(spot.dataset.spot)}
  if(e.target.id==='new-nick'&&!e.isComposing&&['Enter','Escape'].includes(e.key)){
    e.preventDefault()
    return perform(e.key==='Enter'?'renamesave':'renamecancel')
  }
  if(e.target.id==='nick'&&e.key==='Enter')$('#lobby .main').click()
  if(e.key==='Escape'&&inspecting&&!$('dialog').open)return perform('results')
  if(e.key==='Escape'&&(mode||tray)&&!$('dialog').open&&tray?.kind!=='discard'){tray=null;mode=null;chosen='';if(g)render()}
})
document.addEventListener('scroll',e=>{
  const el=e.target
  if(el.matches?.('.log'))el.reading=el.scrollHeight-el.scrollTop-el.clientHeight>30
},true)
document.fonts.ready.then(newest)
addEventListener('resize',newest)
document.addEventListener('input',e=>{
  if(e.target.id==='size'){sizing=true;return showSize()}
  if(e.target.id!=='dot')return
  dot=Number(e.target.value)
  memory.set('dot',dot)
  showDot()
  clearTimeout(previewing)
  previewing=setTimeout(()=>{previewing=0;render()},3000)
  render()
})
document.addEventListener('change',async e=>{
  if(e.target.id!=='size')return
  await send('random',{shape:g.shape||'land',size:+e.target.value})
  sizing=false
  showSize()
})
$('#board').addEventListener('wheel',e=>{
  e.preventDefault()
  zoom(Math.exp(-e.deltaY*(e.deltaMode===1?.05:e.ctrlKey?.01:.0016)),e.clientX,e.clientY)
},{passive:false})
$('#board').addEventListener('pointerdown',e=>{
  if(e.pointerType==='mouse'&&e.button>1)return
  if(e.button===1)e.preventDefault()
  if(!fingers.size)dragged=false
  fingers.set(e.pointerId,{x:e.clientX,y:e.clientY,x0:e.clientX,y0:e.clientY})
})
addEventListener('pointermove',e=>{
  const p=fingers.get(e.pointerId)
  if(!p)return
  const before=middle()
  // A small tremble is still a click.
  if(!dragged&&fingers.size===1&&Math.hypot(e.clientX-p.x0,e.clientY-p.y0)<6)return
  if(!dragged){dragged=true;document.body.dataset.drag=''}
  p.x=e.clientX
  p.y=e.clientY
  const after=middle(),scale=$('#board').getScreenCTM().a
  view.x-=(after.x-before.x)/scale
  view.y-=(after.y-before.y)/scale
  if(before.size&&after.size)zoom(after.size/before.size,after.x,after.y)
  else look()
})
for(const type of ['pointerup','pointercancel'])addEventListener(type,e=>{
  if(!fingers.delete(e.pointerId)||fingers.size)return
  delete document.body.dataset.drag
  // The click that ends a drag arrives right after this event.
  setTimeout(()=>{dragged=false})
})
$('#board').addEventListener('click',e=>{if(dragged)e.stopPropagation()},true)
let lastTick=0
setInterval(()=>{
  const el=$('#clock'),left=Math.max(0,Math.ceil((endsAt-performance.now())/1000))
  el.hidden=!endsAt||!playing()
  el.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
  // The roll has only five seconds, so it neither ticks nor turns red until the very end.
  const rolls=playing()&&g.mustRoll&&!g.setup&&!settling()
  el.classList.toggle('late',left<=(rolls?2:10))
  // The last ten seconds tick for whoever has to hurry.
  const hurry=playing()&&(g.discards[me]||!g.discards.some(Boolean)&&g.turn===me)
  if(endsAt&&hurry&&!rolls&&!rolling&&left&&left<=10&&left!==lastTick)play(left%2?'tock':'tick')
  lastTick=left
},250)
addEventListener('resize',()=>{if(g)document.documentElement.style.setProperty('--dock',$('#dock').offsetHeight+'px')})
addEventListener('hashchange',()=>location.reload())
listen()
