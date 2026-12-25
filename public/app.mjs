import {names,points,goal,build,afford,rate,defaultBoard} from './rules.mjs'
import {board,colors} from './art.mjs'
const $=s=>document.querySelector(s)
const esc=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const btn=(action,label,style='',disabled=false)=>`<button type="button" data-action="${action}" class="${style}" ${disabled?'disabled':''}>${label}</button>`
const [invite,secret]=location.hash.slice(1).split('.')
let key=secret||localStorage.getItem('user-'+invite)||''
if(secret)history.replaceState(null,'','#'+invite)
let state,g,me,selected='',cache='',last='',inFlight=false,pending=null,notice,dialogName=''
const sample={...defaultBoard(),phase:"lobby"}
const panel=$('#panel'),dialog=$('dialog')

const toast=msg=>{
 if(dialog.open){
   let feedback=dialog.querySelector('.feedback')
   if(!feedback){feedback=document.createElement('p');feedback.className='feedback';feedback.setAttribute('role','status');dialog.append(feedback)}
   feedback.textContent=msg
   feedback.scrollIntoView({block:'nearest'})
   return
 }
 clearTimeout(notice);$('#toast').textContent=msg;$('#toast').hidden=false;notice=setTimeout(()=>$('#toast').hidden=true,3800)}
const isTurn=()=>g?.phase==='play'&&me===g.turn
const resource=i=>`<i class="res r${i}"></i>${names[i]}`
function people(){
 return g.players.map((p,i)=>`<div class="person ${g.phase==='play'&&i===g.turn?'active':''}">
 <b class="color" style="background:${colors[i]}">${i+1}</b>
 <span class="grow">${esc(p.name)}${i===me?' <small>ты</small>':''}${p.bot?' <small>бот</small>':!p.online?' <small>нет сети</small>':''}</span>
 ${g.phase==='lobby'?(state.host&&i?btn('remove-'+i,'<span aria-label="Закрыть">×</span>','mini'):''):`<b>${points(g,i)}</b>`}</div>`).join('')
}
function invites(){
 return state.url?btn('copy','Скопировать ссылку')+`<small>Отправь ссылку только своим друзьям.</small>`:
 `${state.status?`<p>${state.status}</p>`:''}${!state.active?btn('online','Включить онлайн')+'<small>Cloudflare создаст временную ссылку на игру.</small>':''}`
}
function home(){
 if(!state.host && state.phase!=='lobby')return '<h2>Партия уже началась</h2><p>Попроси у ведущего личную ссылку.</p>'
 return `<h2>${state.host?'Новая партия':'Войти в игру'}</h2><label for="nick">Имя капитана</label><input id="nick" maxlength="16" value="${esc(localStorage.getItem('captain')||'Капитан')}">
 ${state.host?btn('create','Создать комнату','primary')+btn('solo','Играть с ботами')+`<div class="info"><h3>Своя карта</h3><p>В комнате можно загрузить карту из файла .txt и выбрать соперников.</p><a href="/example.txt" download="Карта.txt">Скачать пример карты</a></div>`:btn('join','Войти','primary')}`
}
const parts=()=>{let [kind,n]=selected.split('-');return {kind,index:Number(n)}}
function actionPanel(){
 const {kind,index}=parts()
 if(kind==='port'){
  const p=g.ports[index]
  return `<div class="inspect">${btn('clear','<span aria-label="Отменить выбор">×</span>','mini')}<h3>${p.give===5?'Любой ресурс 3:1':names[p.give]+' 2:1'}</h3><p>Дом на одном из концов причала открывает этот курс.</p></div>`
 }
 if(!isTurn())return ''
 if(!g.actions)return '<p>Обе постройки готовы. Можно обменять ресурсы или передать ход.</p>'
 const plan=build(g,me,kind,index)
 if(!plan)return `<p>Нажми «+» на ребре для дороги, на вершине для дома или на своём доме для маяка.</p>`
 const can=afford(g.players[me],plan.cost)
 return `<div class="inspect">${btn('clear','<span aria-label="Отменить выбор">×</span>','mini')}<h3>${plan.name}</h3><p>${plan.cost.map((n,i)=>n?n+' '+names[i].toLowerCase():'').filter(Boolean).join(', ')}</p>${can?btn('build','Подтвердить','primary'):'Не хватает ресурсов'}</div>`
}
function die(n){
 const dots=[[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]][n-1]
 return '<svg width="40" height="40" viewBox="0 0 40 40" role="img" aria-label="Выпало '+n+'"><rect x="1" y="1" width="38" height="38" rx="7" stroke="#193d48" fill="#fffdf5"/>'+dots.map(i=>'<circle cx="'+(10+i%3*10)+'" cy="'+(10+Math.floor(i/3)*10)+'" r="3.1" fill="#193d48"/>').join('')+'</svg>'
}
function playing(){
 const current=g.players[g.turn],o=g.offer
 if(g.setup){
 const n=g.players.length,road=g.setup.site!==null,idx=parts()
 const plan=build(g,me,idx.kind,idx.index)
 const order=g.players.map((_,i)=>i)
 return `<h2>${isTurn()?'Твой выбор':esc(current.name)}</h2><p>${g.setup.step<n?'Первый':'Второй'} круг расстановки</p>
 <div class="order">${order.concat([...order].reverse()).map((id,i)=>'<b class="color" style="background:'+colors[id]+';opacity:'+(i===g.setup.step?1:.35)+'">'+(id+1)+'</b>').join(' ')}</div>
 <div class="inspect"><h3>${road?'Дорога от дома':'Место для дома'}</h3>
 <p>${isTurn()?(road?'Выбери ребро со знаком «+» у нового дома.':'Нажми на свободный кружок между участками. Соседние перекрёстки должны быть пустыми.'):'Ждём выбора игрока.'}</p>
 ${plan?btn('build',plan.name,'primary')+btn('clear','Отменить выбор'):''}
 ${state.host&&!current.online?btn('skip','Выбрать за игрока'):''}</div>
 <p>Второй дом приносит по одному ресурсу с каждого соседнего участка.</p>${people()}`
 }
 if(g.phase==='end')return `<h2>${g.turn===me?'Ты победил!':'Победитель '+esc(current.name)}</h2>${people()}${state.host?btn('again','Ещё партия','primary'):''}`
 return `<div class="line"><h2>${isTurn()?'Твой ход':'Ходит '+esc(current.name)}</h2><small>Раунд ${g.round}</small></div>
 ${g.mustRoll?(isTurn()?btn('roll','Бросить кубики','primary')+'<p>Каждый кубик активирует свой номер. Дубль удваивает добычу.</p>':'<p>Ждём броска кубиков.</p>'):''}
 ${g.dice?.length?'<div class="row dice">'+g.dice.map(die).join('')+'<small>'+(g.mustRoll?'Прошлый бросок':g.dice[0]===g.dice[1]?'Двойная добыча':'Выпали '+g.dice.join(' и '))+'</small></div>':''}
 <p ${g.mustRoll?'hidden':''}>${g.actions===2?"Можно построить дважды":g.actions===1?"Осталась одна постройка":"Строительство завершено"}</p>
 <div class="stocks">${g.players[me].bag.map((n,i)=>`<div>${resource(i)} <b>${n}</b>${g.yields?.[me]?.[i]?`<small>+${g.yields[me][i]}</small>`:''}</div>`).join('')}</div>
 ${o?`<div class="offer">${esc(current.name)} отдаёт ${names[o.give].toLowerCase()} за ${names[o.want].toLowerCase()}${isTurn()?btn('cancel','Отменить'):btn('accept','Принять обмен','primary',!g.players[me].bag[o.want])}</div>`:''}
 ${g.mustRoll&& !selected.startsWith("port-")?"":actionPanel()}
 ${isTurn()&&!g.mustRoll?`<div class="row">${btn('trade','Обмен')}${btn('end','Передать ход',g.actions?'':'primary')}</div>`:state.host&&!current.online?btn('skip','Пропустить ход игрока'):''}
 <div class="line info"><h3>Игроки</h3><small>До ${goal} очков</small></div>${people()}${btn('log','Журнал партии','text')}`
}
function render(){
 const before=$('#nick')?.value
 $('#nav').innerHTML=(g?btn('about',esc(g.title),'top'):'')+btn('rules','Правила','top')+(state.host&&g?btn('settings','Комната','top'):'')
 panel.innerHTML=!g?home():g.phase==='lobby'?`<h2>${esc(g.title)}</h2><p>${esc(g.description)}</p>${state.host?`<div class="row">${btn('load','Загрузить .txt')}${btn('random','Случайная карта')}</div><a download="Карта.txt" href="/example.txt">Пример файла</a>`:''}<h3>Игроки ${g.players.length}/6</h3>${people()}${state.host?`${g.players.length<6?btn('bot','Добавить бота'):''}${invites()}${btn('start','Начать игру',g.players.length>1?'primary':'',g.players.length<2)}`:'<p>Ожидаем старта.</p>'}`:playing()
 if(before!==undefined && $('#nick'))$('#nick').value=before
 const sig=JSON.stringify([state.version,selected])
 if(sig!==cache){$('#map').innerHTML=board(g||sample,selected,me);cache=sig}
 $('#caption').textContent=g?.phase==='play'?g.log[0]:'Дерево, камень, зерно, глина и овцы'
 if(dialog.open && ['settings','log'].includes(dialogName))modal(dialogName)
 if(dialog.open && dialogName==='trade'&&!isTurn())dialog.close()
}
function modal(type){
 dialogName=type
 let html=''
 if(type==='about')html='<h2>'+esc(g.title)+'</h2><p>'+esc(g.description)+'</p>'
 if(type==='rules')html=`<h2>Как играть</h2><p>Собери 12 очков. Дом приносит 2 очка, улучшение до маяка даёт ещё 2.</p>
 <h3>Начало хода</h3><p>Сначала каждый ставит дом и дорогу. Во втором круге порядок обратный. Между домами оставляй хотя бы одну свободную вершину. </p><h3>Добыча</h3><p>Брось два кубика. Каждый активирует все участки с выпавшим номером. За каждый такой участок все игроки получают по ресурсу за соседний дом и по два за маяк. Дубль удваивает добычу.</p>
 <h3>До двух построек</h3><p>Дорога идёт по ребру от своего дома или дороги. Нужны дерево и глина. Чужой дом преграждает путь.</p><p>Дом ставится на свободной вершине у своей дороги. Нужны дерево, глина, зерно и овцы.</p><p>Маяк заменяет свой дом за зерно и два камня.</p>
 <h3>Обмен</h3><p>Обычный курс 4:1. Дом у причала даёт 3:1 для любого ресурса или 2:1 для указанного. Лучший курс применяется автоматически. С друзьями можно обменяться один к одному.</p><p>Обмен не тратит постройки. Закончив, нажми «Передать ход».</p>${btn('close','Закрыть','primary')}`
 if(type==='log')html='<h2>Журнал партии</h2>'+g.log.map(x=>`<p>${esc(x)}</p>`).join('')
 if(type==='settings')html=`<h2>Комната</h2>${invites()}${state.active?btn('offline','Отключить онлайн'):''}
 ${state.url&&g.players.some(p=>p.restore)?'<h3>Вернуть игрока</h3><p>Личную ссылку отправляй только её владельцу. Она даёт доступ к его месту.</p>'+g.players.map((p,i)=>p.restore?btn('restore-'+i,esc(p.name)):'').join(''):''}
 <hr><small>Партия сохраняется автоматически на этом ПК.</small>${btn('reset','Завершить и удалить партию','danger')}`
 if(type==='trade'){
   const options=i=>names.map((n,k)=>`<option value="${k}" ${i===k?'selected':''}>${n} (${g.players[me].bag[k]})</option>`).join('')
   const a=g.players[me].bag.indexOf(Math.max(...g.players[me].bag))
   html=`<h2>Обмен</h2><label>Отдаю<select id="give">${options(a)}</select></label><label>Получаю<select id="want">${options((a+1)%5)}</select></label>${btn('market','Обменять '+rate(g,me,a)+' за 1','primary')}${g.players.some((p,i)=>i!==me&&!p.bot)?btn('offer','Предложить игрокам 1 за 1'):''}<p>Обмен не расходует действия.</p>`
 }
 if(type==='reset')html=`<h2>Удалить партию?</h2><p>Игроки отключатся, текущее сохранение будет удалено.</p>${btn('confirm','Удалить партию','danger')}${btn('close','Назад')}`
 dialog.innerHTML=btn('close','<span aria-label="Закрыть">×</span>','mini cross')+html
 if(!dialog.open)dialog.showModal()
}
async function send(op='poll',more={}){
 if(inFlight){if(op!=='poll'&&!pending)pending=[op,more,state?.version];return}
 inFlight=true
 try{
  const r=await fetch('/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op,invite,key,version:state?.version,...more}),signal:AbortSignal.timeout(9000)})
  const data=await r.json()
  $('#connection').hidden=true
  if(!r.ok){
   if(op!=='poll')toast(data.error||'Ошибка подключения')
   else {panel.innerHTML='<h2>Нет доступа</h2><p>'+esc(data.error||'Проверь ссылку')+'</p>';last='';$('#map').innerHTML='';$('#nav').innerHTML='';$('#caption').innerHTML='';cache='';dialog.close()}
   return
  }
  if(op!=='poll' && !['online','offline'].includes(op))dialog.close()
  if(data.key){key=data.key;localStorage.setItem('user-'+invite,key)}
  if(JSON.stringify(data)!==last){
    last=JSON.stringify(data)
    if(g?.turn!==data.game?.turn || g?.phase!==data.game?.phase || op==='build'||op==='roll')selected=''
    state=data;g=state.game;me=state.id;render()
  }
 }catch(e){
   if(e.name==='TypeError' && !String(e).includes('fetch'))console.error(e)
   $('#connection').hidden=false
 }finally{
   inFlight=false
   if(pending){const [a,b,v]=pending;pending=null;if(v===state?.version)send(a,b);else toast('Ход изменился, попробуй снова')}
 }
}
async function copy(url){
 try{await navigator.clipboard.writeText(url);toast('Ссылка скопирована')}
 catch{prompt('Скопируй ссылку',url)}
}
document.addEventListener('click',e=>{
 const tile=e.target.closest('[data-pick]')
 if(tile&&g?.phase==='play'){
   selected=tile.dataset.pick;render()
   if(innerWidth<800)$('.inspect')?.scrollIntoView({block:'nearest',behavior:'smooth'})
   return
 }
 const a=e.target.closest('[data-action]')?.dataset.action
 if(!a)return
 if(a==='load')return $('#file').click()
 if(a==='in'||a==='out')return zoom(a==='in'?1:-1)
 if(['about','settings','rules','log','trade','reset'].includes(a))return modal(a)
 if(a==='close')return dialog.close()
 if(a==='clear'){selected='';return render()}
 if(a==='copy')return copy(state.url)
 if(a.startsWith('restore-'))return copy(g.players[a.split('-')[1]].restore)
 if(a.startsWith('remove-'))return send('remove',{id:Number(a.split('-')[1])})
 if(['create','solo','join'].includes(a)){
   const name=$('#nick').value.trim()||'Капитан'
   localStorage.setItem('captain',name)
   return send(a==='join'?'join':'create',{name,solo:a==='solo'})
 }
 if(a==='build')return send(a,parts())
 if(a==='accept')return send(a,{code:g.offer.code})
 if(['market','offer'].includes(a))return send(a,{give:Number($('#give').value),want:Number($('#want').value)})
 send(a==='confirm'?'reset':a)
})
document.addEventListener('keydown',e=>{
 if(e.key!=='Enter' && !(e.key===' '&&e.target.hasAttribute('data-pick')))return
 if(e.target.id==='nick')return panel.querySelector('.primary').click()
 if(e.target.hasAttribute('data-pick'))e.preventDefault()
 if(e.target.hasAttribute('data-pick'))e.target.dispatchEvent(new MouseEvent('click',{bubbles:true}))
})
send()
setInterval(()=>send(),1100)




document.addEventListener('change',async e=>{
 if(e.target.id==='give')$('[data-action=market]').textContent='Обменять '+rate(g,me,+e.target.value)+' за 1'
 if(e.target.id==='file'){
 const f=e.target.files[0];e.target.value=''
 if(!f)return
 if(f.size>14000)return toast('Размер файла превышает 14 КБ')
 try{send('load',{text:await f.text()})}catch{toast('Файл не читается')}
 }
})
let scale=1
function zoom(direction){
 const v=$('#viewport'),m=$('#map')
 const x=(v.scrollLeft+v.clientWidth/2)/scale,y=(v.scrollTop+v.clientHeight/2)/scale
 scale=Math.max(1,Math.min(3,scale+.5*direction))
 m.style.width=m.style.height=scale*100+'%'
 v.scrollLeft=x*scale-v.clientWidth/2;v.scrollTop=y*scale-v.clientHeight/2
}
