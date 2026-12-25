import {randomInt} from 'node:crypto'
import {graph,build,points,goal} from './public/rules.mjs'

const counts={knight:14, roads:2, plenty:2, monopoly:2, vp:5}
const titles={knight:'Рыцарь',roads:'Строительство дорог',plenty:'Изобретение',monopoly:'Монополия'}
const resource=i=>Number.isInteger(i)&&i>=0&&i<5
function ensure(ok,message){if(!ok)throw new Error(message)}
function log(g,line){g.log.unshift(line);if(g.log.length>40)g.log.length=40}

export function initCards(g){
  g.deck=Object.entries(counts).flatMap(([type,n])=>Array(n).fill(type))
  for(let i=g.deck.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[g.deck[i],g.deck[j]]=[g.deck[j],g.deck[i]]
  }
  g.serial??=0
  Object.assign(g,{played:false,freeRoads:0,army:null,longest:null,winner:null})
  for(const p of g.players)Object.assign(p,{dev:[],vp:0,knights:0,length:0})
}

export function cardAction(g,id,b){
  ensure(g.phase==='play' && g.turn===id && !g.setup,'Сейчас нельзя использовать карты')
  ensure(!g.freeRoads&&!g.moveRobber&&!g.victims?.length&&!g.discards?.some(Boolean),'Сначала заверши текущее действие')
  const p=g.players[id]
  if(b.op==='buy'){
    ensure(!g.mustRoll,'Сначала брось кубики')
    ensure(g.deck.length,'Колода пуста')
    const cost=[1,2,4]
    ensure(cost.every(i=>p.bag[i]>0),'Нужны руда, зерно и шерсть')
    for(const i of cost){p.bag[i]--;g.bank[i]++}
    const type=g.deck.pop()
    p.dev.push({type,bought:g.serial})
    if(type==='vp')p.vp++
    g.offer=null
    log(g,p.name+' покупает карту развития')
    return
  }
  ensure(b.op==='card'&&Number.isInteger(b.index)&&p.dev[b.index],'Выбери карту развития')
  const {type,bought}=p.dev[b.index]
  ensure(type!=='vp','Это очко уже учтено')
  ensure(!g.played,'За ход можно сыграть одну карту')
  ensure(bought<g.serial,'Новую карту можно сыграть со следующего хода')
  switch(type){
    case 'knight':
      p.knights++
      g.moveRobber=true
      break
    case 'monopoly': {
      const i=b.resource
      ensure(resource(i),'Выбери вид сырья')
      for(const other of g.players){
        if(other===p)continue
        p.bag[i]+=other.bag[i]
        other.bag[i]=0
      }
      break
    }
    case 'plenty': {
      const r=b.resources
      ensure(Array.isArray(r)&&r.length===2&&resource(r[0])&&resource(r[1]),'Выбери две карты сырья')
      ensure(r.every(i=>g.bank[i]>=(r[0]===r[1]?2:1)),'В банке не хватает выбранного сырья')
      for(const i of r){g.bank[i]--;p.bag[i]++}
      break
    }
    case 'roads': {
      const left=15-g.roads.filter(r=>r===id).length
      const preview={...g,freeRoads:Math.min(2,left),mustRoll:false}
      ensure(left>0&&g.roads.some((_,i)=>build(preview,id,'edge',i)),'Нет места или фигурок для дороги')
      g.freeRoads=preview.freeRoads
      break
    }
    default:throw new Error('Неизвестная карта')
  }
  p.dev.splice(b.index,1)
  g.played=true
  g.offer=null
  log(g,p.name+' играет карту «'+titles[type]+'»')
}

// Search trails, not connected components. Junctions can repeat, edges cannot.
// A rival building can be an endpoint but never an intermediate junction.
function lengthOfRoad(g,id,{vertices,edges}){
  const starts=new Set()
  const used=new Set()
  g.roads.forEach((owner,i)=>{
    if(owner===id){starts.add(edges[i].a);starts.add(edges[i].b)}
  })
  let longest=0
  function visit(v){
    longest=Math.max(longest,used.size)
    const building=g.houses[v]
    if(used.size&&building&&building.owner!==id)return
    for(const e of vertices[v].edges){
      if(g.roads[e]!==id||used.has(e))continue
      const {a,b}=edges[e]
      used.add(e)
      visit(a===v?b:a)
      used.delete(e)
    }
  }
  for(const v of starts)visit(v)
  return longest
}

function title(g,key,stat,minimum,label){
  const record=Math.max(...g.players.map(p=>p[stat]))
  const leaders=g.players.flatMap((p,id)=>p[stat]===record&&record>=minimum?[id]:[])
  if(leaders.includes(g[key]))return
  const winner=leaders.length===1?leaders[0]:null
  if(g[key]===winner)return
  g[key]=winner
  log(g,winner===null?'Приз «'+label+'» свободен':g.players[winner].name+' получает приз «'+label+'»')
}

export function refresh(g){
  if(g.phase!=='play'||g.setup)return
  const geo=graph(g.map)
  g.players.forEach((p,i)=>p.length=lengthOfRoad(g,i,geo))
  title(g,'longest','length',5,'Самый длинный тракт')
  title(g,'army','knights',3,'Самое большое войско')
  if(points(g,g.turn)>=goal){
    g.phase='end'
    g.winner=g.turn
    g.offer=null
    log(g,g.players[g.turn].name+' побеждает')
  }
}
