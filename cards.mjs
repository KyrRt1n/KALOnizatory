import {randomInt} from 'node:crypto'
import {graph,points,costs,piecesLeft,spots,portPoints} from './public/rules.mjs'
import {check,log,pay,covers,isResource} from './util.mjs'

const decks=[{knight:14,roads:2,plenty:2,monopoly:2,vp:5},{knight:20,roads:3,plenty:3,monopoly:3,vp:5}]
const titles={knight:'Рыцарь',roads:'Строительство дорог',plenty:'Изобилие',monopoly:'Монополия'}

export function initCards(g){
  g.deck=Object.entries(decks[Number(g.players.length>4)]).flatMap(([type,n])=>Array(n).fill(type))
  for(let i=g.deck.length-1;i>0;i--){
    const j=randomInt(i+1)
    ;[g.deck[i],g.deck[j]]=[g.deck[j],g.deck[i]]
  }
  for(const p of g.players)Object.assign(p,{dev:[],vp:0,knights:0,length:0,finds:0,ports:0})
}

export function cardAction(g,id,b){
  const p=g.players[id]
  if(b.op==='buy'){
    check(!g.mustRoll,'Сначала брось кубики')
    check(g.deck.length,'Гэмбла закончилась')
    // Finds from the jungle may stand in for any of the three resources.
    const use=b.use??[]
    check(Array.isArray(use)&&new Set(use).size===use.length&&use.every(i=>isResource(i)&&costs.card[i])&&use.length<=(p.finds||0),'Столько находок у тебя нет')
    const cost=costs.card.map((n,i)=>use.includes(i)?0:n)
    check(covers(p.bag,cost),'Нужны камень, зерно и овцы')
    pay(p.bag,g.bank,cost)
    if(use.length)p.finds-=use.length
    const type=g.deck.pop()
    p.dev.push({type,bought:g.serial})
    if(type==='vp')p.vp++
    log(g,id,p.name+' крутит гэмблу')
    return
  }
  // The client names the card by type, so a stale index can never play the wrong one.
  const index=p.dev.findIndex(c=>c.type===b.card&&c.bought<g.serial)
  check(titles[b.card]&&p.dev.some(c=>c.type===b.card),'У тебя нет такой карты')
  check(!g.played,'За ход можно сыграть одну карту гэмблы')
  check(index>=0,'Эту карту можно сыграть со следующего хода')
  let detail=''
  if(b.card==='knight'){
    p.knights++
    g.moveRobber=true
  }else if(b.card==='monopoly'){
    const i=b.resource
    check(isResource(i),'Выбери ресурс')
    let n=0
    for(const other of g.players)if(other!==p){n+=other.bag[i];p.bag[i]+=other.bag[i];other.bag[i]=0}
    detail=' и забирает '+`{${i}:${n}}`
  }else if(b.card==='plenty'){
    const r=b.resources
    check(Array.isArray(r)&&r.length===2&&r.every(isResource),'Выбери два ресурса')
    check(r.every(i=>g.bank[i]>=(r[0]===r[1]?2:1)),'В банке нет этих карт')
    for(const i of r){g.bank[i]--;p.bag[i]++}
    detail=' и берёт '+r.map(i=>`{${i}:1}`).join(' ')
  }else{
    const freeRoads=Math.min(2,piecesLeft(g,id).road)
    check(freeRoads&&spots({...g,freeRoads},id,'road').length,'Дорогу сейчас негде построить')
    g.freeRoads=freeRoads
  }
  p.dev.splice(index,1)
  g.played=true
  log(g,id,p.name+' играет «'+titles[b.card]+'»'+detail)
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
  log(g,winner??-1,winner===null?'«'+label+'» пока ни у кого':g.players[winner].name+' получает «'+label+'», +2 очка')
}

export function refresh(g){
  if(g.phase!=='play'||g.setup)return
  const geo=graph(g.map)
  g.players.forEach((p,i)=>p.length=lengthOfRoad(g,i,geo))
  title(g,'longest','length',5,'Самая длинная дорога')
  title(g,'army','knights',3,'Самая большая армия')
  if(g.settings.harbor){
    g.players.forEach((p,i)=>p.ports=portPoints(g,i))
    title(g,'harbor','ports',3,'Хозяин гавани')
  }
  if(points(g,g.turn)>=g.settings.goal){
    g.phase='end'
    g.winner=g.turn
    g.offers=[]
    log(g,g.turn,g.players[g.turn].name+' побеждает')
  }
}
