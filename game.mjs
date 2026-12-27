import {randomInt} from 'node:crypto'
import {parseMap} from './public/geo.mjs'
import {graph,defaultBoard,islands,build,afford,blocked,supply,spots,defaults,allowed,riverPath,robberTiles,shapes,sizes,capacity,radiusOf} from './public/rules.mjs'
import {check,token,log,pay,empty,total} from './util.mjs'
import {roll,robberAction,trade,pruneOffers} from './economy.mjs'
import {initCards,cardAction,refresh} from './cards.mjs'

const botNames=['Мира','Мартин','Ян','Лада','Феликс','Кай','Рей']
function checkedName(name,players=[],self){
  check(typeof name==='string'&&name.trim().length>0&&name.trim().length<=16&&!/[\x00-\x1F\u202A-\u202E\u2066-\u2069]/.test(name),'Нужно имя от 1 до 16 знаков')
  const nick=name.trim()
  check(!players.some(p=>p!==self&&p.name.toLowerCase()===nick.toLowerCase()),'Это имя уже занято')
  return nick
}
function player(name,bot=false){
  return {name,bot,auto:false,key:token(),bag:empty(),dev:[],vp:0,knights:0,length:0,finds:0,ports:0}
}
const fresh=()=>({
  phase:'lobby',log:[],turn:0,first:0,round:1,serial:0,setup:null,mustRoll:false,dice:[],rollId:0,rollHistory:[],matchId:null,rollCounts:Array(11).fill(0),yields:[],shortage:[],bank:empty(),deck:[],
  discards:[],moveRobber:false,victims:[],stolen:null,offers:[],played:false,freeRoads:0,army:null,longest:null,harbor:null,winner:null,paused:null
})
export const room=name=>({invite:token(),custom:false,shape:'land',settings:{...defaults},players:[player(checkedName(name))],...defaultBoard(),...fresh()})

// The usual size for this many players. Straits take room, so an archipelago starts one step larger.
const usual=(g,shape)=>(g.players.length>4?3:2)+(shape==='isles'?1:0)
function random(g,size,shape=g.shape||'land'){
  for(let radius=size||usual(g,shape);;radius++){
    const board={...defaultBoard(islands(radius,!!g.settings.river,shape)),shape,title:shapes[shape]}
    if(size||radius===sizes.at(-1)||capacity({...board,settings:g.settings})>=g.players.length)return board
  }
}
// The size follows the number of players until the host picks a size or loads a map.
function fitBoard(g){
  if(!g.custom&&(radiusOf(g.map)!==usual(g,g.shape)||capacity(g)<g.players.length))Object.assign(g,random(g))
}
export function join(g,name,bot=false){
  check(g.phase==='lobby','Партия уже началась')
  check(g.players.length<6,'Все шесть мест заняты')
  const p=player(checkedName(name,g.players),bot)
  g.players.push(p)
  fitBoard(g)
  return p.key
}

function start(g){
  check(g.players.length>=2,'Нужно хотя бы два игрока')
  check(capacity(g)>=g.players.length,'На этой карте не хватит места на всех. Выбери карту побольше'+(g.settings.river?' или выключи реку':''))
  Object.assign(g,fresh(),{matchId:Date.now()+'-'+token().slice(0,8),phase:'play',setup:{step:0,site:null},bank:Array(5).fill(supply(g.players.length)),first:randomInt(g.players.length)})
  g.turn=g.first
  initCards(g)
  log(g,-1,'Первым ходит '+g.players[g.turn].name)
  spawnFirst(g)
}
function spawnFirst(g){
  if(!g.settings.randomSpawn||g.setup.step>=g.players.length)return
  const sites=spots(g,g.turn,'house')
  place(g,g.turn,{op:'build',kind:'vertex',index:sites[randomInt(sites.length)]})
}
function beginTurn(g){
  Object.assign(g,{mustRoll:true,played:false,offers:[]})
  g.serial++
}
function next(g){
  g.turn=(g.turn+1)%g.players.length
  if(g.turn===g.first)g.round++
  beginTurn(g)
}
function place(g,id,b){
  const s=g.setup,n=g.players.length
  check(id===g.turn,'Сейчас выбирает другой игрок')
  check(b.op==='build'&&build(g,id,b.kind,b.index),'Здесь строить нельзя')
  if(s.site===null){
    s.site=b.index
    g.houses[b.index]={owner:id,city:false}
    if(s.step>=n){
      const cards=empty()
      for(const tile of graph(g.map).vertices[b.index].tiles)if(g.map[tile].type<5)cards[g.map[tile].type]++
      pay(g.bank,g.players[id].bag,cards)
    }
    log(g,id,g.players[id].name+' основывает поселение')
    return
  }
  g.roads[b.index]=id
  s.site=null
  s.step++
  if(s.step===2*n){
    g.setup=null
    g.turn=g.first
    beginTurn(g)
  }else{
    g.turn=(g.first+(s.step<n?s.step:2*n-1-s.step))%n
    spawnFirst(g)
  }
}
function construct(g,id,b){
  const p=g.players[id],plan=build(g,id,b.kind,b.index)
  check(plan,'Здесь строить нельзя')
  check(afford(p,plan.cost),'Не хватает ресурсов')
  pay(p.bag,g.bank,plan.cost)
  if(plan.type==='road'){
    g.roads[b.index]=id
    if(g.freeRoads&&(--g.freeRoads)&&!spots(g,id,'road').length)g.freeRoads=0
  }else g.houses[b.index]={owner:id,city:plan.type==='city'}
  log(g,id,p.name+{road:' строит дорогу',house:' строит поселение',city:' строит город'}[plan.type])
}

function lobby(g,id,b){
  check(id===0,'Это может сделать только ведущий')
  if(b.op==='random'){
    check(Object.hasOwn(shapes,b.shape)&&(b.size===undefined||sizes.includes(b.size)),'Такой карты нет')
    // Another type of map keeps the chosen size.
    const size=b.size||(g.custom==='size'?radiusOf(g.map):undefined)
    return Object.assign(g,random(g,size,b.shape),{custom:size&&size!==usual(g,b.shape)?'size':false})
  }
  if(b.op==='load'){
    let board
    try{board=parseMap(b.text)}catch(e){check(false,e.message)}
    if(!riverPath(board.map))g.settings.river=0
    return Object.assign(g,defaultBoard(board.map),board,{custom:'file'})
  }
  if(b.op==='settings'){
    check(allowed(b.name,b.value),'Такое значение не подходит')
    // The jungle and the river both take the only desert.
    if(b.value&&b.name==='river'){
      check(g.custom!=='file'||riverPath(g.map),'На этой карте реке негде течь: нужны подряд горы, лес и пустыня. Выбери случайную карту')
      g.settings.jungle=0
    }
    if(b.value&&b.name==='jungle')g.settings.river=0
    g.settings[b.name]=b.value
    if(g.settings.river&&!riverPath(g.map))Object.assign(g,random(g,radiusOf(g.map)))
    return
  }
  if(b.op==='start')return start(g)
  if(b.op==='bot')return join(g,botNames.find(n=>!g.players.some(a=>a.name.toLowerCase()===n.toLowerCase())),true)
  check(b.op==='remove'&&Number.isInteger(b.id)&&b.id>0&&g.players[b.id])
  // The list shifts after each removal, so a double click could hit the next player.
  check(b.name===undefined||b.name===g.players[b.id].name,'Этот игрок уже убран')
  g.players.splice(b.id,1)
  fitBoard(g)
}

// Everyone keeps their seat, the settings stay. A finished game gets a new random map, a stopped one keeps its own.
function toLobby(g,id){
  check(id===0,'Это может сделать только ведущий')
  const same=g.custom==='file'||g.phase==='play'
  const board=same?defaultBoard(g.map):random(g,g.custom?radiusOf(g.map):undefined)
  if(same)Object.assign(board,{ports:g.ports,title:g.title,description:g.description})
  for(const p of g.players)Object.assign(p,{bag:empty(),dev:[],vp:0,knights:0,length:0,finds:0,ports:0,auto:false})
  Object.assign(g,board,fresh())
}

export function act(g,id,b){
  check(g.players[id])
  if(b.op==='rename'){
    check(g.phase==='lobby','Сменить ник можно только в лобби')
    const self=g.players[id]
    self.name=checkedName(b.name,g.players,self)
    return
  }
  if(g.phase==='lobby')return lobby(g,id,b)
  if(b.op==='again')return toLobby(g,id)
  check(g.phase==='play','Партия закончена')
  // Anyone at the table may stop the game and anyone may resume it.
  if(b.op==='pause'){
    const on=b.on===true
    if(on===(g.paused!==null&&g.paused!==undefined))return
    g.paused=on?id:null
    log(g,id,g.players[id].name+(on?' ставит игру на паузу':' снимает игру с паузы'))
    return
  }
  check(g.paused===null||g.paused===undefined,'Сейчас пауза')
  if(g.setup)return place(g,id,b)
  if(blocked(g)&&!g.freeRoads)robberAction(g,id,b)
  else if(['market','offer','cancel','reply','deal'].includes(b.op)){
    check(!g.freeRoads,'Сначала построй бесплатные дороги')
    trade(g,id,b)
  }else{
    check(id===g.turn,'Сейчас ход другого игрока')
    if(b.op==='build')construct(g,id,b)
    else{
      check(!g.freeRoads,'Сначала построй бесплатные дороги')
      if(b.op==='roll')roll(g)
      else if(b.op==='buy'||b.op==='card')cardAction(g,id,b)
      else{
        check(b.op==='end')
        check(!g.mustRoll,'Сначала брось кубики')
        next(g)
      }
    }
  }
  refresh(g)
  if(g.phase==='play')pruneOffers(g)
}

// The turn clock ran out: finish what must be finished at random, build and buy nothing.
export function expire(g){
  const any=n=>randomInt(n),id=g.turn
  // Nobody rolled in time: the dice go by themselves and the turn itself continues.
  if(!g.setup&&g.mustRoll&&!blocked(g))return act(g,id,{op:'roll'})
  g.expired=(g.expired||0)+1
  if(g.setup)return act(g,id,{op:'build',kind:g.setup.site===null?'vertex':'edge',index:(list=>list[any(list.length)])(spots(g,id,g.setup.site===null?'house':'road'))})
  if(g.discards.some(Boolean))return g.discards.forEach((n,i)=>{
    if(!n)return
    const left=[...g.players[i].bag],cards=empty()
    for(;n;n--){
      let k=any(total(left))
      const type=left.findIndex(c=>(k-=c)<0)
      left[type]--
      cards[type]++
    }
    act(g,i,{op:'discard',cards})
  })
  log(g,id,'Время вышло: '+g.players[id].name)
  if(g.moveRobber){
    const tiles=robberTiles(g)
    act(g,id,{op:'robber',tile:tiles[any(tiles.length)]})
  }
  if(g.victims.length)act(g,id,{op:'steal',id:g.victims[any(g.victims.length)]})
  g.freeRoads=0
  if(g.phase==='play')act(g,id,{op:g.mustRoll?'roll':'end'})
}

// What one player is allowed to know. id -1 is a spectator.
export function view(g,id){
  const over=g.phase==='end'
  const {invite,deck,stolen,rollHistory,matchId,...open}=g
  return {...open,deck:deck.length,
    stolen:stolen&&{...stolen,type:[stolen.by,stolen.from].includes(id)?stolen.type:null},
    players:g.players.map(({key,bag,dev,vp,...p},i)=>({...p,
      cards:bag.reduce((n,v)=>n+v,0),devs:dev.length,
      ...(i===id?{bag,dev,vp}:over?{vp}:{})}))}
}
