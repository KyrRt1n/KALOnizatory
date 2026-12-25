import {randomInt} from 'node:crypto'
import {parseMap} from './public/geo.mjs'
import {graph,defaultBoard,islands,build,afford,blocked,supply,spots,defaults,allowed} from './public/rules.mjs'
import {check,token,log,pay,empty,total} from './util.mjs'
import {roll,robberAction,trade,pruneOffers} from './economy.mjs'
import {initCards,cardAction,refresh} from './cards.mjs'

const botNames=['Мира','Мартин','Ян','Лада','Феликс','Кай','Рей']
function player(name,bot=false){
  check(typeof name==='string'&&name.trim().length>0&&name.trim().length<=16&&!/[\x00-\x1F\u202A-\u202E\u2066-\u2069]/.test(name),'Нужно имя от 1 до 16 знаков')
  return {name:name.trim(),bot,auto:false,key:token(),bag:empty(),dev:[],vp:0,knights:0,length:0}
}
const fresh=()=>({
  phase:'lobby',log:[],turn:0,first:0,round:1,serial:0,setup:null,mustRoll:false,dice:[],rollId:0,yields:[],shortage:[],bank:empty(),deck:[],
  discards:[],moveRobber:false,victims:[],stolen:null,offers:[],played:false,freeRoads:0,army:null,longest:null,winner:null
})
export const room=name=>({invite:token(),custom:false,settings:{...defaults},players:[player(name)],...defaultBoard(),...fresh()})

// More than four players need the larger island unless the host has loaded a map.
function fitBoard(g){
  if(!g.custom&&g.players.length>4&&g.map.length===19)Object.assign(g,defaultBoard(islands(3)))
}
export function join(g,name,bot=false){
  check(g.phase==='lobby','Партия уже началась')
  check(g.players.length<6,'Все шесть мест заняты')
  const p=player(name,bot)
  check(!g.players.some(a=>a.name.toLowerCase()===p.name.toLowerCase()),'Это имя уже занято')
  g.players.push(p)
  fitBoard(g)
  return p.key
}

function start(g){
  check(g.players.length>=2,'Нужно хотя бы два игрока')
  Object.assign(g,fresh(),{phase:'play',setup:{step:0,site:null},bank:Array(5).fill(supply(g.players.length)),first:randomInt(g.players.length)})
  g.turn=g.first
  initCards(g)
  log(g,-1,'Первым ходит '+g.players[g.turn].name)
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
  }else g.turn=(g.first+(s.step<n?s.step:2*n-1-s.step))%n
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
  if(b.op==='random')return Object.assign(g,defaultBoard(islands(b.big?3:2)),{custom:b.big===g.players.length>4?false:'size'})
  if(b.op==='load'){
    let board
    try{board=parseMap(b.text)}catch(e){check(false,e.message)}
    return Object.assign(g,defaultBoard(board.map),board,{custom:'file'})
  }
  if(b.op==='settings'){
    check(allowed(b.name,b.value),'Такое значение не подходит')
    g.settings[b.name]=b.value
    return
  }
  if(b.op==='start')return start(g)
  if(b.op==='bot')return join(g,botNames.find(n=>!g.players.some(a=>a.name.toLowerCase()===n.toLowerCase())),true)
  check(b.op==='remove'&&Number.isInteger(b.id)&&b.id>0&&g.players[b.id])
  // The list shifts after each removal, so a double click could hit the next player.
  check(b.name===undefined||b.name===g.players[b.id].name,'Этот игрок уже убран')
  g.players.splice(b.id,1)
  if(!g.custom&&g.players.length<5&&g.map.length===37)Object.assign(g,defaultBoard())
}

// Everyone keeps their seat, the settings stay. A finished game gets a new random map, a stopped one keeps its own.
function toLobby(g,id){
  check(id===0,'Это может сделать только ведущий')
  const same=g.custom==='file'||g.phase==='play'
  const board=defaultBoard(same?g.map:islands(g.map.length===19?2:3))
  if(same)Object.assign(board,{ports:g.ports,title:g.title,description:g.description})
  for(const p of g.players)Object.assign(p,{bag:empty(),dev:[],vp:0,knights:0,length:0,auto:false})
  Object.assign(g,board,fresh())
}

export function act(g,id,b){
  check(g.players[id])
  if(g.phase==='lobby')return lobby(g,id,b)
  if(b.op==='again')return toLobby(g,id)
  check(g.phase==='play','Партия закончена')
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
  if(g.mustRoll&&!blocked(g)){
    act(g,id,{op:'roll'})
    if(g.phase!=='play'||g.discards.some(Boolean))return
  }
  if(g.moveRobber){
    const tiles=g.map.flatMap((_,i)=>i===g.robber?[]:[i])
    act(g,id,{op:'robber',tile:tiles[any(tiles.length)]})
  }
  if(g.victims.length)act(g,id,{op:'steal',id:g.victims[any(g.victims.length)]})
  g.freeRoads=0
  if(g.phase==='play')act(g,id,{op:g.mustRoll?'roll':'end'})
}

// What one player is allowed to know. id -1 is a spectator.
export function view(g,id){
  const over=g.phase==='end'
  const {invite,deck,stolen,...open}=g
  return {...open,deck:deck.length,
    stolen:stolen&&{...stolen,type:[stolen.by,stolen.from].includes(id)?stolen.type:null},
    players:g.players.map(({key,bag,dev,vp,...p},i)=>({...p,
      cards:bag.reduce((n,v)=>n+v,0),devs:dev.length,
      ...(i===id?{bag,dev,vp}:over?{vp}:{})}))}
}
