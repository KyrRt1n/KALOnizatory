import {geo,defaultPorts,radiusOf,WATER} from './geo.mjs'
export {radiusOf}

export const names=['Дерево','Камень','Зерно','Глина','Бараны']
// Resource ids remain stable in saved games and network payloads.
export const resourceOrder=[0,3,2,4,1]
export const discardCount=(cards,limit)=>cards>limit?Math.floor(cards/2):0
export const lands=['Лес','Горы','Поля','Холмы','Пастбище','Пустыня','Вода']
// Above 12 points a full table can run out of sites and cards with nobody able to win.
// hand: how many cards survive a seven, goal: points to win, timer: seconds per turn, 0 is off.
// The rest are expansions, 0 is off.
export const defaults={hand:7,goal:10,timer:90,jungle:0,river:0,harbor:0,friendly:0,randomSpawn:0}
export const ranges={hand:[5,20],goal:[5,12],jungle:[0,1],river:[0,1],harbor:[0,1],friendly:[0,1],randomSpawn:[0,1],timer:[0,30,45,60,90,120,180,300]}
export const allowed=(key,n)=>Number.isInteger(n)&&(key==='timer'?ranges.timer.includes(n):key in defaults&&n>=ranges[key][0]&&n<=ranges[key][1])
export const limits={road:15,house:5,city:4}
export const costs={road:[1,0,0,1,0],house:[1,0,1,1,1],city:[0,3,2,0,0],card:[0,1,1,0,1]}
// Five and six players use the larger supply from the expansion box.
export const supply=n=>n>4?24:19
export const pips=n=>n?6-Math.abs(7-n):0

export const points=(g,id)=>g.houses.reduce((n,h)=>n+(h?.owner===id?(h.city?2:1):0),0)+(g.longest===id?2:0)+(g.army===id?2:0)+(g.harbor===id?2:0)+(g.players?.[id]?.vp||0)+mine(g,id)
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

/* Expansions */
const around=[[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]]
// The jungle takes the place of the desert. Its number follows from the map, so nobody has to store it.
export function jungle(g){
  if(!g.settings?.jungle)return null
  const tile=g.map.findIndex(t=>t.type===5),d=g.map[tile]
  if(!d)return null
  const near=g.map.filter(t=>adjacent(t,d)).map(t=>t.number)
  const choice=[4,5,9,10,3,11].filter(n=>!near.includes(n))
  return {tile,number:choice.length?choice[g.map.reduce((n,t,i)=>n+(t.number||0)*i,0)%Math.min(3,choice.length)]:12}
}
// The river needs mountains, a forest and the desert in a row. The desert becomes the gold mine.
const rivers=new WeakMap()
export function riverPath(map){
  if(!rivers.has(map)){
    const d=map.findIndex(t=>t.type===5),end=map[d]
    const tile=(q,r)=>map.findIndex(t=>t.q===q&&t.r===r)
    const path=end&&around.map(([q,r])=>[tile(end.q+2*q,end.r+2*r),tile(end.q+q,end.r+r),d]).find(([m,f])=>map[m]?.type===1&&map[f]?.type===0)
    rivers.set(map,path||null)
  }
  return rivers.get(map)
}
export const river=g=>g.settings?.river?riverPath(g.map):null
// Every building at the gold mine is worth one more point.
function mine(g,id){
  const path=river(g)
  if(!path)return 0
  const {vertices}=graph(g.map)
  return g.houses.reduce((n,h,v)=>n+(h?.owner===id&&vertices[v].tiles.includes(path[2])?1:0),0)
}
export const portPoints=(g,id)=>g.ports.reduce((n,{edge})=>{
  const {a,b}=graph(g.map).edges[edge],h=[g.houses[a],g.houses[b]].find(h=>h?.owner===id)
  return n+(h?(h.city?2:1):0)
},0)
// Where the robber may go. The friendly one leaves players with two open points alone, unless nothing else is left.
export function robberTiles(g){
  const all=g.map.flatMap((t,i)=>i===g.robber||t.type===WATER?[]:[i])
  if(!g.settings?.friendly)return all
  const {vertices}=graph(g.map),spared=new Set()
  g.houses.forEach((h,v)=>{if(h&&points(g,h.owner)-(g.players[h.owner].vp||0)<=2)vertices[v].tiles.forEach(t=>spared.add(t))})
  const open=all.filter(i=>!spared.has(i))
  return open.length?open:all
}

function shuffle(a){
  for(let i=a.length-1;i>0;i--){const j=Math.floor(Math.random()*(i+1));[a[i],a[j]]=[a[j],a[i]]}
  return a
}
const adjacent=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r))===1
const pairs=map=>map.flatMap((a,i)=>map.slice(i+1).flatMap((b,k)=>adjacent(a,b)?[[i,i+1+k]]:[]))

// Random, then improved by swaps that do not make it worse. Stops at a flawless layout or keeps the best one found.
// Only the items at the free places move.
function arrange(items,flaws,free=items.map((_,i)=>i)){
  let best=null,least=Infinity
  const any=()=>free[Math.floor(Math.random()*free.length)]
  for(let attempt=0;attempt<8&&least;attempt++){
    const a=[...items],mixed=shuffle(free.map(i=>a[i]))
    free.forEach((i,k)=>a[i]=mixed[k])
    let now=flaws(a)
    for(let k=0;k<1500&&now;k++){
      const i=any(),j=any()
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

export const shapes={land:'Остров',lake:'Озеро',isles:'Архипелаг'}
export const sizes=[2,3,4,5]
// How many players surely find room: a settlement takes at most four crossroads.
export function capacity(g){
  const banks=river(g)||[]
  return Math.floor((graph(g.map).vertices.filter(v=>!v.tiles.some(t=>banks.includes(t))).length+3)/8)
}
const away=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r))
const pick=a=>a[Math.floor(Math.random()*a.length)]
// Three tiles of land in a straight line, for the river.
const rows=(map,wet)=>map.flatMap((a,i)=>around.flatMap(([q,r])=>{
  const at=k=>map.findIndex(t=>t.q===a.q+k*q&&t.r===a.r+k*r),line=[i,at(1),at(2)]
  return line.every(k=>k>=0&&!wet.has(k))?[line]:[]
}))
// Which tiles are under water.
function flood(map,rings,radius,shape){
  const wet=new Set()
  const parts=()=>{
    const seen=new Set(wet),list=[]
    map.forEach((_,i)=>{
      if(seen.has(i))return
      const part=[i]
      seen.add(i)
      for(const k of part)for(const next of rings[k])if(!seen.has(next)){seen.add(next);part.push(next)}
      list.push(part.length)
    })
    return list
  }
  if(shape==='lake')do{
    wet.clear()
    // Grows from the middle and always leaves two tiles of land around it.
    const inner=map.flatMap((t,i)=>away(t,{q:0,r:0})<=radius-2?[i]:[])
    wet.add(inner.find(i=>!map[i].q&&!map[i].r))
    while(wet.size<[1,4,9,15][radius-2])wet.add(pick(inner.filter(i=>!wet.has(i)&&rings[i].some(k=>wet.has(k)))))
  }while(parts().length>1)
  if(shape==='isles')for(;;){
    // Every tile belongs to the nearest island, and a strait one tile wide runs along each border.
    wet.clear()
    const centres=shuffle([...map]).reduce((list,t)=>list.length<radius&&list.every(c=>away(c,t)>=3)?[...list,t]:list,[])
    if(centres.length<radius)continue
    const home=map.map(t=>centres.reduce((best,c,k)=>away(t,c)<away(t,centres[best])?k:best,0))
    map.forEach((_,i)=>{if(rings[i].some(k=>home[k]<home[i]))wet.add(i)})
    // A few bites out of the outer shore, so islands are not all straight edges.
    for(let k=0;k<2*(radius-2);k++)wet.add(pick(map.flatMap((t,i)=>away(t,{q:0,r:0})===radius&&!wet.has(i)?[i]:[])))
    const islands=parts()
    if(islands.length===radius&&Math.min(...islands)>=(radius===2?4:5)&&map.length-wet.size>=map.length*.6&&rows(map,wet).length)break
  }
  return wet
}

// Plain chance decides which lands touch. Only fields of four and more equal tiles are broken up.
export function islands(radius=2,withRiver=false,shape='land'){
  const map=[]
  for(let r=-radius;r<=radius;r++)for(let q=-radius;q<=radius;q++)if(Math.abs(q+r)<=radius)map.push({q,r,type:0,number:null})
  const near=pairs(map),rings=map.map(()=>[])
  for(const [a,b] of near){rings[a].push(b);rings[b].push(a)}
  const wet=flood(map,rings,radius,shape)
  const line=withRiver?pick(rows(map,wet)):[],free=map.flatMap((_,i)=>wet.has(i)||line.includes(i)?[]:[i])
  // Lands come in the usual proportion 4:3:4:3:4, the remainder is drawn by lot.
  const count=map.length-wet.size-1,amounts=[4,3,4,3,4].map(n=>Math.floor(count*n/18))
  for(const type of shuffle([0,1,2,3,4]).slice(0,count-amounts.reduce((n,v)=>n+v,0)))amounts[type]++
  const lands=[...amounts,1],start=map.map(()=>WATER)
  line.forEach((i,k)=>{start[i]=[1,0,5][k];lands[start[i]]--})
  lands.flatMap((n,type)=>Array(n).fill(type)).forEach((type,k)=>start[free[k]]=type)
  const types=arrange(start,a=>{
    let n=0
    const done=new Set()
    rings.forEach((ring,i)=>{
      if(a[i]===WATER)return
      // A tile with its six neighbours still offers some choice.
      const seen=[0,0,0,0,0,0,-9]
      for(const k of [i,...ring])if(++seen[a[k]]>4)n++
      if(done.has(i))return
      const field=[i]
      done.add(i)
      for(const k of field)for(const next of rings[k])if(a[next]===a[i]&&!done.has(next)){done.add(next);field.push(next)}
      if(field.length>3)n+=field.length-3
    })
    return n
  },free)
  map.forEach((t,i)=>t.type=types[i])
  return map
}

// Fill in missing number tokens. Two red numbers (6 and 8) never touch. Equal numbers stay apart,
// one resource does not collect the same number twice, and none gets only rare or only frequent ones.
function number(map){
  if(map.every(t=>t.type>=5||t.number))return
  const tokens=[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12]
  const land=map.filter(t=>t.type<5),near=pairs(land),red=n=>n===6||n===8
  const groups=[0,1,2,3,4].map(type=>land.flatMap((t,i)=>t.type===type?[i]:[])).filter(g=>g.length)
  const pool=land.map((_,i)=>tokens[i%18]),average=pool.reduce((n,v)=>n+pips(v),0)/pool.length
  const numbers=arrange(pool,a=>{
    let n=0
    for(const [i,j] of near)n+=red(a[i])&&red(a[j])?100:a[i]===a[j]?10:0
    for(const g of groups){
      // On large maps a resource has more tiles than there are numbers.
      n+=3*Math.max(0,g.length-new Set(g.map(i=>a[i])).size-Math.max(0,g.length-9))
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
    title:shapes.land,description:''}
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
    // Nobody starts on the banks of the river.
    if(v===null)return kind==='vertex'&&vacant(index)&&!river(g)?.some(t=>vertices[index].tiles.includes(t))?{type:'house',cost:free}:null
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

// Bins 0..10 correspond to sums 2..12. Older saves have only a truncated log.
export function rollCounts(g){
  if(g.rollCounts)return g.rollCounts
  const counts=Array(11).fill(0)
  for(const entry of g.log){
    const match=entry.text.match(/ выбрасывает ([2-9]|1[012])$/)
    if(match&&entry.text===g.players[entry.id]?.name+match[0])counts[Number(match[1])-2]++
  }
  return counts
}

// Shared by the server and the personal forecast. Only public board data is needed.
export function harvest(g,sum){
  const yields=g.players.map(()=>[0,0,0,0,0]),finds=g.players.map(()=>0),shortage=[]
  const {vertices}=graph(g.map),wild=jungle(g)
  g.houses.forEach((h,v)=>{
    if(!h)return
    for(const tile of vertices[v].tiles){
      if(tile===g.robber)continue
      const t=g.map[tile],amount=h.city?2:1
      if(tile===wild?.tile&&wild.number===sum)finds[h.owner]+=amount
      if(t.type<5&&t.number===sum)yields[h.owner][t.type]+=amount
    }
  })
  names.forEach((_,i)=>{
    const claims=yields.filter(a=>a[i])
    if(claims.reduce((n,a)=>n+a[i],0)<=g.bank[i])return
    shortage.push(i)
    claims.forEach(a=>{a[i]=claims.length===1?g.bank[i]:0})
  })
  return {yields,finds,shortage}
}

export function myNumbers(g,id){
  const {vertices}=graph(g.map),wild=jungle(g),sources=new Map()
  g.houses.forEach((h,v)=>{
    if(h?.owner!==id)return
    for(const tile of vertices[v].tiles){
      const t=g.map[tile],sum=tile===wild?.tile?wild.number:t.type<5?t.number:null
      if(!sum)continue
      if(!sources.has(sum))sources.set(sum,new Set())
      if(tile!==g.robber)sources.get(sum).add(t.type)
    }
  })
  return [...sources].sort(([a],[b])=>a-b).map(([sum,types])=>{
    const {yields,finds,shortage}=harvest(g,sum)
    return {sum,blocked:!types.size,cards:yields[id],finds:finds[id],shortage:shortage.filter(i=>types.has(i))}
  })
}
