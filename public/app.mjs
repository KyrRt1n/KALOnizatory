import {names,points,defaults,ranges,costs,afford,rate,bankDeal,defaultBoard,piecesLeft,spots} from './rules.mjs'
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
let key=memory.get('seat-'+invite)||''
let state=null,g=null,me=-1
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
const goods=list=>`<span class="goods">${list.map((n,i)=>n?`<span class="chip" ${res(i)} title="${names[i]}">${icon('r'+i,20)}${n}</span>`:'').join('')}</span>`
const price=(cost,bag)=>{
  const left=[...bag]
  return `<span class="cost">${cost.flatMap((n,i)=>Array.from({length:n},()=>`<i class="${left[i]-->0?'':'miss'}" ${res(i)}>${icon('r'+i,14)}</i>`)).join('')}</span>`
}
const pipMap=[[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]]
const face=n=>`<svg viewBox="0 0 88 88"><rect x="1" y="1" width="86" height="86" rx="12" fill="#fff" stroke="#c9d2df" stroke-width="2"/>${pipMap[n-1].map(i=>`<circle cx="${22+i%3*22}" cy="${22+Math.floor(i/3)*22}" r="8" fill="${n===1?'#d3202f':'#14213d'}"/>`).join('')}</svg>`
const put=(q,html)=>{
  const el=typeof q==='string'?$(q):q
  if(el.html===html)return false
  // Redrawing replaces the elements, so the keyboard focus and the log position are carried over.
  const old=document.activeElement,held=old&&el.contains(old)?{...old.dataset,label:old.getAttribute('aria-label')}:null
  const y=el.querySelector('.log')?.scrollTop
  el.innerHTML=el.html=html
  if(y&&el.querySelector('.log'))el.querySelector('.log').scrollTop=y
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
const playing=()=>g?.phase==='play'
const myTurn=()=>playing()&&g.turn===me
const settling=()=>g.discards?.some(Boolean)||g.moveRobber||g.victims?.length
const free=()=>myTurn()&&!g.setup&&!g.mustRoll&&!settling()&&!g.freeRoads
const forcedMode=()=>!myTurn()||g.discards?.some(Boolean)?null:g.setup?(g.setup.site===null?'house':'road'):g.moveRobber?'robber':g.freeRoads?'road':null
const canMake=type=>free()&&afford(g.players[me],costs[type])&&(type==='card'?g.deck>0:spots(g,me,type).length>0)

/* Screens */
function links(){
  if(state.url)return `<h2>Ссылка для друзей</h2><div class="url">${esc(state.url)}</div><div class="stack">${btn('copy','Скопировать ссылку','dark')}</div><p class="hint">Друзьям нужен только браузер. Ссылка живёт, пока открыто окно сервера.</p>`
  return `<h2>Позвать друзей</h2><div class="stack">${btn('online',state.active?'Подключаем…':'Включить онлайн','dark',state.active)}</div><p class="hint">${esc(state.status||'Cloudflare даст временную ссылку на твою игру.')}</p>`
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
  ['timer','Таймер хода','Когда время выйдет, ход закончится сам']
]
function settingsView(){
  const value=(key,n)=>key==='timer'?clockText(n):n
  return settingRows.map(([key,label,hint])=>{
    const n=g.settings[key],list=key==='timer'?ranges.timer:null
    const down=list?list[list.indexOf(n)-1]:n>ranges[key][0]?n-1:undefined,up=list?list[list.indexOf(n)+1]:n<ranges[key][1]?n+1:undefined
    const step=(to,sign,name)=>`<button class="step" data-do="set-${key}-${to}" ${to===undefined?'disabled':''} aria-label="${label}: ${name}">${sign}</button>`
    return `<div class="setting"><div><b>${label}</b><small>${hint}</small></div>${state.host?step(down,'−','меньше'):''}<output>${value(key,n)}</output>${state.host?step(up,'+','больше'):''}</div>`
  }).join('')
}
function lobby(){
  const n=g.players.length,big=g.map.length>19,own=g.custom==='file'
  const seats=g.players.map((p,i)=>`<div class="seat" ${paint(colors[i])}><span>${esc(p.name)}</span><small>${i===me?'ты':p.bot?'бот':p.online?'подключён':'нет связи'}</small>${state.host&&i?`<button data-do="remove-${i}" aria-label="Убрать: ${esc(p.name)}">×</button>`:''}</div>`).join('')
  const maps=(state.maps||[]).map((file,i)=>{const name=file.replace(/\.kal$/i,'');return btn('open-'+i,esc(name),own&&(g.title===name)?'dark':'')}).join('')
  const map=state.host?`<div class="two">${btn('map-small','Случайная',!big&&!own?'dark':'')}${btn('map-big','Случайная большая',big&&!own?'dark':'')}${maps}</div>
    <div class="stack">${btn('upload','Загрузить карту из файла',own&&!(state.maps||[]).some(f=>f.replace(/\.kal$/i,'')===g.title)?'dark':'')}</div>
    ${own?`<p class="hint"><b>${esc(g.title)}</b>. ${esc(g.description)}</p>`:`<p class="hint">Нажми ещё раз, чтобы перемешать. <button class="link" data-do="save">Сохранить эту карту</button></p>`}
    <p class="hint">Подойдёт файл .kal. Если положить его в папку maps рядом с игрой, карта останется в этом списке.</p>`:`<p>${esc(own?g.title+'. '+g.description:big?'Случайная большая':'Случайная')}</p>`
  return `<h1>Настройки партии</h1><h2>За столом ${n} из 6</h2>${seats}${n<6?`<div class="seat empty"><span>Ждём ещё игроков</span></div>`:''}${state.host&&n<6?`<div class="stack">${btn('bot','Добавить бота')}</div>`:''}
    ${state.host?links():''}<h2>Правила</h2>${settingsView()}<h2>Карта</h2>${map}
    <div class="launch">${state.host?btn('start',n<2?'Нужен ещё хотя бы один игрок':'Начать партию','main',n<2):'Ждём, когда ведущий начнёт партию'}</div>`
}

function playersView(){
  const row=(p,i)=>{
    const stat=(id,n,title,award)=>`<span title="${title}" class="${award?'award':''}">${icon(id,17)}${n}</span>`
    const note=i===me?'ты':p.auto?'играет бот':p.bot?'бот':p.online?'':'нет связи'
    const help=state.host&&i&&!p.bot&&!p.online&&!p.auto&&playing()?btn('auto-'+i,'Отдать боту'):''
    return `<div class="player${playing()&&g.turn===i?' active':''}" ${paint(colors[i])}><span class="name">${esc(p.name)}</span><span class="score" title="Очки">${points(g,i)}</span><span class="note">${note}</span>
      <span class="stats">${stat('hand',p.cards,'Карты ресурсов')}${stat('card',p.devs,'Гэмбла')}${stat('knight',p.knights,'Рыцари'+(g.army===i?', самая большая армия':''),g.army===i)}${stat('length',p.length,'Длина дороги'+(g.longest===i?', самая длинная':''),g.longest===i)}</span>${help}</div>`
  }
  // My own block comes first, then everyone in turn order after me.
  const n=g.players.length,from=Math.max(me,0)
  return Array.from({length:n},(_,k)=>(from+k)%n).map(i=>row(g.players[i],i)).join('')
}
const bankView=()=>`<div class="bank"><header><h3>Банк</h3><span>Гэмблы: ${g.deck}</span></header><ul>${g.bank.map((n,i)=>{
  const r=rate(g,me,i)
  return `<li title="${names[i]}: в банке ${n}, твой курс ${r} к 1"><span class="chip" ${res(i)}>${icon('r'+i,24)}${n}</span><span class="${r<4?'better':''}">${r}:1</span></li>`
}).join('')}</ul></div>`
const logView=()=>`<ol class="log">${g.log.map(l=>`<li ${l.id>=0?paint(colors[l.id]):''}>${esc(l.text).replace(/\{([0-4]):(\d+)\}/g,(_,i,n)=>`<span class="mini" ${res(i)} title="${names[i]}">${icon('r'+i,14)}${n}</span>`)}</li>`).join('')}</ol>`

function dockView(){
  const p=g.players[me],left=piecesLeft(g,me)
  const hand=p.bag.map((n,i)=>`<div class="card${n?'':' none'}" ${res(i)} title="${names[i]}">${icon('r'+i,30)}<small>${names[i]}</small><span>${n}</span>${gains?.[i]?`<b class="gain">+${gains[i]}</b>`:''}</div>`).join('')
  const kinds=[...new Set(p.dev.map(d=>d.type))]
  const dev=kinds.map(type=>{
    const all=p.dev.filter(d=>d.type===type)
    return `<button class="card${canPlay(type)?'':' off'}" data-do="dev-${type}" ${paint(faces[type][1])} title="${cards[type][0]}. ${cards[type][1]}" aria-label="${cards[type][0]}, ${all.length}">${icon(type,34)}<small>${faces[type][0]}</small>${all.length>1?`<b class="count">×${all.length}</b>`:''}</button>`
  }).join('')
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
  if(!myTurn())return say(g.setup?who+' выбирает место':g.moveRobber?who+' двигает грабителя':g.victims.length?who+' выбирает, кого обокрасть':g.mustRoll?who+' бросает кубики':'Ходит '+who)
  const again=chosen?' Нажми ещё раз, чтобы подтвердить':''
  if(g.setup)return say((g.setup.site===null?(g.setup.step<g.players.length?'Поставь первое поселение.':'Поставь второе поселение, оно даст ресурсы.'):'Теперь дорога от него.')+again,true)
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
  return `<div class="pick">${values.map((n,i)=>{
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
  if(g?.phase!=='end')return ''
  const order=g.players.map((_,i)=>i).sort((a,b)=>points(g,b)-points(g,a)||(b===g.winner)-(a===g.winner))
  const line=i=>{
    const own=g.houses.filter(h=>h?.owner===i),cities=own.filter(h=>h.city).length,houses=own.length-cities
    const parts=[houses&&count(houses,'поселение','поселения','поселений'),cities&&count(cities,'город','города','городов')].filter(Boolean)
    if(g.players[i].vp)parts.push(count(g.players[i].vp,'очко','очка','очков')+' с карт')
    if(g.longest===i)parts.push('длинная дорога')
    if(g.army===i)parts.push('большая армия')
    return `<div class="place" ${paint(colors[i])}><b>${esc(g.players[i].name)}</b><strong>${points(g,i)}</strong><small>${parts.join(', ')}</small></div>`
  }
  return `<div><h2>${g.winner===me?'Победа твоя!':'Победа: '+esc(g.players[g.winner].name)}</h2>${order.map(line).join('')}<div class="foot">${state.host?btn('again','Вернуться в лобби','main'):'<p class="hint">Ведущий может вернуть всех в лобби и начать ещё одну партию.</p>'}</div></div>`
}

function render(){
  const screen=!g?'home':g.phase==='lobby'?'lobby':'play'
  document.body.dataset.screen=screen
  const nick=$('#nick'),typed=nick?.value,focused=document.activeElement===nick&&nick
  if(screen!=='play'){
    if(put('#lobby',g?lobby():home())&&typed!==undefined&&$('#nick')){$('#nick').value=typed;if(focused)$('#nick').focus()}
  }
  put('#menu',btnless('rules','Правила')+btnless('sound',silent?'Включить звук':'Выключить звук')+(screen==='play'?`<button class="phone" data-do="info">Банк и журнал</button>`:'')+(state.host&&g?btnless('settings',state.status&&!state.active?'Комната: онлайн отключён':'Комната'):''))
  const shown=g||preview
  const sig=JSON.stringify([shown.map,shown.ports])
  if(sig!==mapDrawn){
    mapDrawn=sig
    $('#board').setAttribute('viewBox',bounds(shown.map).join(' '))
    put('#terrain',terrain(shown))
  }
  mode=screen==='play'?forcedMode()||(mode&&mode!=='robber'&&free()&&canMake(mode)?mode:null):null
  if(chosen&&!mode)chosen=''
  put('#pieces',pieces(g||{...preview,phase:'lobby'},{me,mode,chosen,fresh,lit}))
  if(screen==='play'){
    if(g.discards[me]){if(tray?.kind!=='discard')tray={kind:'discard',give:none(),limit:g.discards[me]}}
    else if(tray&&(tray.kind==='discard'||!trayAllowed()))tray=null
    put('#players',playersView())
    $('#players').style.setProperty('--cols',g.players.length>4?3:g.players.length)
    put('#side',bankView()+logView())
    put('#dock',dockView())
    put('#last',g.dice.length?g.dice.map(face).join(''):'')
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
  put('#result',resultView())
  $('#result').hidden=g?.phase!=='end'
  document.title=myTurn()||g?.discards?.[me]?'● Твой ход — Калонизаторы':'Калонизаторы'
  if($('dialog').open&&['settings','info'].includes(dialogName))openDialog(dialogName)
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

/* Dialogs */
function openDialog(name){
  dialogName=name
  const d=$('dialog')
  let html=''
  if(name==='rules')html=`<h2>Как играть</h2><p>Побеждает тот, кто первым в свой ход наберёт ${(g?.settings||defaults).goal} очков.</p>
    <h3>Начало</h3><p>Каждый ставит два поселения с дорогами. Второй круг идёт в обратном порядке, и второе поселение сразу приносит по карте с соседних участков. Между поселениями всегда остаётся хотя бы один свободный перекрёсток.</p>
    <h3>Ход</h3><p>Брось два кубика. Участки, на которых стоит эта сумма, дают ресурсы всем соседям: поселению одну карту, городу две. Чем больше точек под числом, тем чаще оно выпадает. Потом торгуйся и строй сколько хватит карт.</p>
    <h3>Семёрка и грабитель</h3><p>Если выпало 7, все, у кого в руке больше ${(g?.settings||defaults).hand} карт, сбрасывают половину. Ходящий переставляет грабителя и крадёт карту у соседа этого участка. Пока грабитель стоит, участок ничего не даёт.</p>
    <h3>Обмен</h3><p>Банк меняет 4 одинаковые карты на 1 любую. Поселение у порта улучшает курс до 3 к 1 или до 2 к 1 для ресурса на порту. С игроками можно договориться о любом обмене, но участвовать должен тот, чей ход.</p>
    <h3>Очки</h3><p>Поселение даёт 1 очко, город 2. Самая длинная дорога (от 5 участков подряд) и самая большая армия (от 3 рыцарей) дают по 2. Некоторые карты гэмблы дают 1 очко.</p>
    <h3>Гэмбла</h3><p>Покупаешь карту вслепую: рыцарь, две дороги, два ресурса, монополия или очко. За ход можно сыграть одну карту, и не в тот ход, когда она куплена.</p>
    <h3>Значки у игроков</h3><ul class="legend"><li>${icon('hand',22)}карт ресурсов в руке</li><li>${icon('card',22)}карт гэмблы в руке</li><li>${icon('knight',22)}сыграно рыцарей</li><li>${icon('length',22)}длина самой длинной дороги</li></ul><p>Жёлтым отмечены самая большая армия и самая длинная дорога, каждая даёт 2 очка.</p>`
  if(name==='info')html=`<h2>Стол</h2>${bankView()}${logView()}`
  if(name==='settings')html=`<h2>Комната</h2>${links()}${state.active?`<div class="stack">${btn('offline','Отключить онлайн')}</div>`:''}<p class="hint">Если друг потерял связь, пусть откроет ссылку и выберет своё имя. Партия сохраняется на этом ПК после каждого хода.</p>${playing()?`<div class="stack">${btn('tolobby','Вернуться в лобби')}</div>`:''}<p><button class="link bad" data-do="reset">Завершить партию и удалить её</button></p>`
  if(name==='tolobby')html=`<h2>Остановить партию?</h2><p>Все вернутся в лобби на свои места. Настройки и карта останутся, а постройки и карты в руках пропадут.</p><div class="foot">${btn('dialog-off','Играть дальше')}${btn('stop','В лобби','dark')}</div>`
  if(name==='reset')html=`<h2>Удалить партию?</h2><p>Все игроки отключатся, вернуть её не получится.</p><div class="foot">${btn('dialog-off','Оставить')}${btn('confirm','Удалить партию','dark')}</div>`
  if(cards[name]){
    const card=g.players[me].dev.filter(d=>d.type===name),why=name==='vp'||canPlay(name)?'':g.played?'В этом ходу карта уже сыграна.':!myTurn()?'Её можно сыграть в свой ход.':card.every(d=>d.bought>=g.serial)?'Куплена только что, сыграть можно со следующего хода.':'Сначала закончи текущее действие.'
    html=`<h2>${cards[name][0]}</h2><p>${cards[name][1]}</p>${why?`<p class="hint">${why}</p>`:''}${name==='vp'?'':`<div class="foot">${btn('play-'+name,'Сыграть карту','main',!canPlay(name))}</div>`}`
  }
  put(d,'<button class="close" data-do="dialog-off" aria-label="Закрыть">×</button>'+html)
  if(!d.open)d.showModal()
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
  me=data.id
  endsAt=data.endsAt
  fresh=before&&g?difference(before,g):new Set()
  if(before&&g&&(before.turn!==g.turn||before.setup?.site!==g.setup?.site)){chosen='';if(before.turn!==g.turn)mode=null}
  if(data.key&&data.key!==key){key=data.key;memory.set('seat-'+invite,key)}
  if(before&&g)hear(before,g)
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
async function perform(action,el){
  const [verb,a,b,c,d]=action.split('-')
  const enter=()=>{const name=$('#nick').value.trim();if(!name){$('#nick').focus();toast('Сначала напиши имя');return null}memory.set('name',name);return name}
  if(verb==='create'||verb==='solo'){const name=enter();return name&&send('create',{name,solo:verb==='solo'})}
  if(verb==='join'){const name=enter();return name&&send('join',{name})}
  if(verb==='claim'||verb==='auto'||verb==='remove'||verb==='steal')return send(verb,{id:+a,...(verb==='remove'?{name:g.players[a].name}:{})})
  if(verb==='map')return send('random',{big:a==='big'})
  if(verb==='upload')return upload()
  if(verb==='open')return send('open',{file:state.maps[a]})
  if(verb==='set')return send('settings',{name:a,value:+b})
  if(verb==='copy'){
    try{await navigator.clipboard.writeText(state.url);el.textContent='Скопировано'}catch{prompt('Скопируй ссылку',state.url)}
    return
  }
  if(verb==='mode'){mode=a==='off'||mode===a?null:a;chosen='';tray=null;return render()}
  if(verb==='trade'){tray=tray?null:{kind:'trade',give:none(),want:none()};mode=null;return render()}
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
  if(['online','offline','bot','start','roll','end','buy','again','save'].includes(verb))return send(verb)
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
  if(e.target.id==='nick'&&e.key==='Enter')$('#lobby .main').click()
  if(e.key==='Escape'&&(mode||tray)&&!$('dialog').open&&tray?.kind!=='discard'){tray=null;mode=null;chosen='';if(g)render()}
})
let lastTick=0
setInterval(()=>{
  const el=$('#clock'),left=Math.max(0,Math.ceil((endsAt-performance.now())/1000))
  el.hidden=!endsAt||!playing()
  el.textContent=Math.floor(left/60)+':'+String(left%60).padStart(2,'0')
  el.classList.toggle('late',left<=10)
  // The last ten seconds tick for whoever has to hurry.
  const hurry=playing()&&(g.discards[me]||!g.discards.some(Boolean)&&g.turn===me)
  if(endsAt&&hurry&&!rolling&&left&&left<=10&&left!==lastTick){
    play(left%2?'tock':'tick')
    if(left<=5)setTimeout(play,500,left%2?'tock':'tick')
  }
  lastTick=left
},250)
addEventListener('resize',()=>{if(g)document.documentElement.style.setProperty('--dock',$('#dock').offsetHeight+'px')})
addEventListener('hashchange',()=>location.reload())
listen()
