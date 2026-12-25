import {geo,defaultPorts} from './geo.mjs'

export const names=['Дерево','Камень','Зерно','Глина','Овцы']
export const lands=['Лес','Горы','Поля','Холмы','Пастбище','Пустыня']
// Above 12 points a full table can run out of sites and cards with nobody able to win.
// hand: how many cards survive a seven, goal: points to win, timer: seconds per turn, 0 is off.
export const defaults={hand:7,goal:10,timer:90}
export const ranges={hand:[5,20],goal:[5,12],timer:[0,30,45,60,90,120,180,300]}
export const allowed=(key,n)=>Number.isInteger(n)&&(key==='timer'?ranges.timer.includes(n):key in defaults&&n>=ranges[key][0]&&n<=ranges[key][1])
export const limits={road:15,house:5,city:4}
export const costs={road:[1,0,0,1,0],house:[1,0,1,1,1],city:[0,3,2,0,0],card:[0,1,1,0,1]}
// Five and six players use the larger supply from the expansion box.
export const supply=n=>n>4?24:19
export const pips=n=>n?6-Math.abs(7-n):0

export const points=(g,id)=>g.houses.reduce((n,h)=>n+(h?.owner===id?(h.city?2:1):0),0)+(g.longest===id?2:0)+(g.army===id?2:0)+(g.players?.[id]?.vp||0)
export const afford=(p,cost)=>cost.every((v,i)=>v<=p.bag[i])
// Something must be resolved before the turn can go on.
export const blocked=g=>!!(g.discards?.some(Boolean)||g.moveRobber||g.victims?.length||g.freeRoads)
export const piecesLeft=(g,id)=>({
  road:limits.road-g.roads.filter(r=>r===id).length,
  house:limits.house-g.houses.filter(h=>h?.owner===id&&!h.city).length,
  city:limits.city-g.houses.filter(h=>h?.owner===id&&h.city).length
})

const cache=new WeakMap()
export function graph(map){
  if(!cache.has(map))cache.set(map,geo(map))
  return cache.get(map)
}

function shuffle(a){
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a
}
const adjacent=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r))===1
const pairs=map=>map.flatMap((a,i)=>map.slice(i+1).flatMap((b,k)=>adjacent(a,b)?[[i,i+1+k]]:[]))

// Random, then improved by swaps that do not make it worse. Stops at a flawless layout or keeps the best one found.
function arrange(items,flaws){
  let best=null,least=Infinity
  for(let attempt=0;attempt<8&&least;attempt++){
    const a=shuffle([...items])
    let now=flaws(a)
    for(let k=0;k<1500&&now;k++){
      const i=Math.floor(Math.random()*a.length),j=Math.floor(Math.random()*a.length)
      if(a[i]===a[j])continue
      ;[a[i],a[j]]=[a[j],a[i]]
      const next=flaws(a)
      if(next<=now)now=next
      else [a[i],a[j]]=[a[j],a[i]]
    }
    if(now<least){least=now;best=a}
  }
  return best
}

// Equal lands do not touch, so every crossroads has different resources around it.
export function islands(radius=2){
  const amounts=radius===2?[4,3,4,3,4,1]:[8,6,8,6,8,1]
  const map=[]
  for(let r=-radius;r<=radius;r++)for(let q=-radius;q<=radius;q++)if(Math.abs(q+r)<=radius)map.push({q,r,type:0,number:null})
  const near=pairs(map)
  const types=arrange(amounts.flatMap((n,type)=>Array(n).fill(type)),a=>near.reduce((n,[i,j])=>n+(a[i]===a[j]),0))
  map.forEach((t,i)=>t.type=types[i])
  return map
}

// Fill in missing number tokens. Two red numbers (6 and 8) never touch. Equal numbers stay apart,
// one resource does not collect the same number twice, and none gets only rare or only frequent ones.
function number(map){
  if(map.every(t=>t.type===5||t.number))return
  const tokens=[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12]
  const land=map.filter(t=>t.type!==5),near=pairs(land),red=n=>n===6||n===8
  const groups=[0,1,2,3,4].map(type=>land.flatMap((t,i)=>t.type===type?[i]:[])).filter(g=>g.length)
  const pool=land.map((_,i)=>tokens[i%18]),average=pool.reduce((n,v)=>n+pips(v),0)/pool.length
  const numbers=arrange(pool,a=>{
    let n=0
    for(const [i,j] of near)n+=red(a[i])&&red(a[j])?100:a[i]===a[j]?10:0
    for(const g of groups){
      n+=3*(g.length-new Set(g.map(i=>a[i])).size)
      if(Math.abs(g.reduce((s,i)=>s+pips(a[i]),0)/g.length-average)>.8)n+=2
    }
    return n
  })
  land.forEach((t,i)=>t.number=numbers[i])
}

export function defaultBoard(map=islands()){
  number(map)
  const {vertices,edges}=graph(map)
  return {map,robber:map.findIndex(t=>t.type===5),ports:defaultPorts(map),houses:Array(vertices.length).fill(null),roads:Array(edges.length).fill(null),
    title:map.length===19?'Остров':'Большой остров',description:''}
}

export function rate(g,id,give){
  const {edges}=graph(g.map)
  let price=4
  for(const port of g.ports){
    const {a,b}=edges[port.edge]
    if(g.houses[a]?.owner!==id&&g.houses[b]?.owner!==id)continue
    if(port.give===give)return 2
    if(port.give===5)price=3
  }
  return price
}

// A bank deal may mix several resources: every given pile must be a multiple of its own rate.
export function bankDeal(g,id,give,want){
  let earned=0
  for(let i=0;i<5;i++){
    if(!give[i])continue
    const price=rate(g,id,i)
    if(give[i]%price||want[i])return false
    earned+=give[i]/price
  }
  return earned>0&&earned===want.reduce((n,v)=>n+v,0)
}

// Returns {type,cost} when the player may put a piece there now, otherwise null. Does not check the price.
export function build(g,id,kind,index){
  if(g.phase!=='play'||g.turn!==id||!Number.isInteger(index)||index<0)return null
  if((g.mustRoll&&!g.freeRoads)||g.moveRobber||g.discards?.some(Boolean)||g.victims?.length)return null
  const {vertices,edges}=graph(g.map)
  const vacant=v=>vertices[v]&&!g.houses[v]&&vertices[v].edges.every(e=>!g.houses[edges[e].a]&&!g.houses[edges[e].b])
  const free=[0,0,0,0,0]
  if(g.setup){
    const v=g.setup.site
    if(v===null)return kind==='vertex'&&vacant(index)?{type:'house',cost:free}:null
    return kind==='edge'&&vertices[v].edges.includes(index)&&g.roads[index]===null?{type:'road',cost:free}:null
  }
  const linked=v=>vertices[v].edges.some(e=>g.roads[e]===id)
  const left=piecesLeft(g,id)
  if(kind==='edge'){
    if(!edges[index]||g.roads[index]!==null||!left.road)return null
    const {a,b}=edges[index]
    return [a,b].some(v=>g.houses[v]?g.houses[v].owner===id:linked(v))?{type:'road',cost:g.freeRoads?free:costs.road}:null
  }
  if(g.freeRoads||kind!=='vertex'||!vertices[index])return null
  const h=g.houses[index]
  if(!h)return vacant(index)&&linked(index)&&left.house?{type:'house',cost:costs.house}:null
  return h.owner===id&&!h.city&&left.city?{type:'city',cost:costs.city}:null
}
export function spots(g,id,type){
  const kind=type==='road'?'edge':'vertex'
  return (kind==='edge'?g.roads:g.houses).flatMap((_,i)=>build(g,id,kind,i)?.type===type?[i]:[])
}
