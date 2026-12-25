import {act} from './game.mjs'
import {refresh} from './cards.mjs'
import {graph,costs,points,pips,rate,spots,piecesLeft,jungle,river,robberTiles} from './public/rules.mjs'
import {RuleError,total,empty,covers} from './util.mjs'

// Bots see what a person at the table sees: their own cards, the board and how many cards others hold.
const weight=[1,1.1,1.15,1,.9]
const isBot=p=>!!(p&&(p.bot||p.auto))
const shown=(g,id)=>points(g,id)-g.players[id].vp
const sum=(a,b)=>a.map((n,i)=>n+b[i])
const times=(a,k)=>a.map(n=>n*k)
const lacking=(bag,cost)=>cost.map((n,i)=>Math.max(0,n-bag[i]))
const best=(list,score)=>list.reduce((top,x)=>{const s=score(x);return !top||s>top.s?{x,s}:top},null)?.x

// Who has to act now, and which offer needs an answer. Null when it is up to people.
function waiting(g){
  if(g.phase!=='play')return null
  const mine=isBot(g.players[g.turn])?{id:g.turn}:null
  if(g.setup)return mine
  if(g.discards.some(Boolean)){
    const id=g.discards.findIndex((n,i)=>n&&isBot(g.players[i]))
    return id<0?null:{id}
  }
  if(!g.moveRobber&&!g.victims.length&&!g.freeRoads)for(const offer of g.offers){
    if(offer.from!==g.turn){
      if(mine)return {id:g.turn,offer}
      continue
    }
    const id=g.players.findIndex((p,i)=>i!==g.turn&&isBot(p)&&!offer.yes.includes(i)&&!offer.no.includes(i))
    if(id>=0)return {id,offer}
  }
  return mine
}

// The same board as if it were this player's free turn, so the shared build rules can be used for planning.
const planning=(g,id)=>({...g,turn:id,phase:'play',setup:null,mustRoll:false,moveRobber:false,discards:[],victims:[],freeRoads:0})
const vacant=(g,v)=>{
  const {vertices,edges}=graph(g.map)
  return !g.houses[v]&&vertices[v].edges.every(e=>!g.houses[edges[e].a]&&!g.houses[edges[e].b])
}
function yieldAt(g,v){
  const got=empty()
  for(const i of graph(g.map).vertices[v].tiles)if(g.map[i].type<5)got[g.map[i].type]+=pips(g.map[i].number)
  return got
}
const income=(g,id)=>g.houses.reduce((all,h,v)=>h?.owner===id?sum(all,times(yieldAt(g,v),h.city?2:1)):all,empty())

// Worth of a settlement: production, resources not produced yet, ports.
function site(g,v,inc){
  const {vertices,edges}=graph(g.map),got=yieldAt(g,v)
  let score=got.reduce((n,k,i)=>n+(k?k*weight[i]+(inc[i]?0:2.5):0),0)
  for(const {edge,give} of g.ports)if(edges[edge].a===v||edges[edge].b===v)score+=(give===5?1.5:.5+.25*(inc[give]+got[give]))+(g.settings.harbor?1:0)
  const {tiles}=vertices[v],wild=jungle(g)
  if(wild&&tiles.includes(wild.tile))score+=pips(wild.number)*.4
  if(tiles.includes(river(g)?.[2]))score+=9
  return score
}

// Free sites up to three roads away, with the first road of the shortest way there.
function targets(g,id){
  const {vertices,edges}=graph(g.map),reach=Math.min(3,piecesLeft(g,id).road)
  const seen=new Map()
  vertices.forEach((p,v)=>{
    const h=g.houses[v]
    if(h?h.owner===id:p.edges.some(e=>g.roads[e]===id))seen.set(v,{v,n:0})
  })
  for(const at of seen.values()){
    if(at.n===reach||(g.houses[at.v]&&g.houses[at.v].owner!==id))continue
    for(const e of vertices[at.v].edges){
      const v=edges[e].a===at.v?edges[e].b:edges[e].a
      if(g.roads[e]===null&&!seen.has(v))seen.set(v,{v,n:at.n+1,first:at.first??e})
    }
  }
  return [...seen.values()].filter(t=>t.n&&vacant(g,t.v))
}

// The road that brings the longest road title closer, if it is at most three roads away.
function longest(g,id){
  if(g.longest===id)return null
  const now=g.players[id].length
  const n=Math.max(4,...g.players.map((p,i)=>i===id?0:p.length))+1-now
  if(n>Math.min(3,piecesLeft(g,id).road))return null
  const after=e=>{
    const trial={...g,roads:g.roads.with(e,id),log:[],players:g.players.map(p=>({...p}))}
    refresh(trial)
    return trial.players[id].length
  }
  const edge=best(spots(g,id,'road'),after)
  return edge!==undefined&&after(edge)>now?{n,edge}:null
}

// Everything worth saving for, best first. step is the price of the next piece, cost is the price of the whole plan.
function plans(real,id){
  const g=planning(real,id),{bag}=g.players[id],inc=income(g,id),list=[]
  const rates=empty().map((_,i)=>rate(g,id,i))
  const speed=inc.map((n,i)=>n+inc.reduce((s,k,j)=>s+(j===i?0:k/rates[j]),0))
  // Finds pay for whatever a gambling card still lacks.
  const use=lacking(bag,costs.card).flatMap((n,i)=>n?[i]:[]).slice(0,g.players[id].finds||0)
  const add=(kind,index,value,step,cost=step,n=1)=>{
    const wait=exchange(g,id,cost)?.3:lacking(bag,cost).reduce((s,d,i)=>s+(d?d*36/g.players.length/Math.max(speed[i],.5):0),0)
    const op=kind==='card'?{op:'buy',use}:{op:'build',kind:kind==='road'?'edge':'vertex',index}
    list.push({kind,op,n,step,cost,score:value/(1+wait)})
  }
  for(const v of spots(g,id,'city'))add('city',v,1.3+total(yieldAt(g,v))/12,costs.city)
  for(const v of spots(g,id,'house'))add('house',v,1.1+site(g,v,inc)/15,costs.house)
  if(piecesLeft(g,id).house)for(const t of targets(g,id))add('road',t.first,1+site(g,t.v,inc)/15,costs.road,sum(costs.house,times(costs.road,t.n)),t.n)
  const long=longest(g,id)
  if(long)add('road',long.edge,2,costs.road,times(costs.road,long.n),long.n)
  if(g.deck.length)add('card',null,1.2,costs.card.map((n,i)=>use.includes(i)?0:n))
  return list.sort((a,b)=>b.score-a.score)
}

// One bank deal that brings everything missing for this price without touching the cards it needs.
function exchange(g,id,cost){
  const {bag}=g.players[id],want=lacking(bag,cost),give=empty()
  let need=total(want)
  if(!need||!covers(g.bank,want))return null
  const piles=bag.map((n,i)=>({i,price:rate(g,id,i),spare:n-cost[i]})).sort((a,b)=>a.price-b.price||b.spare-a.spare)
  for(const {i,price,spare} of piles){
    const k=Math.min(need,Math.max(0,Math.floor(spare/price)))
    give[i]=k*price
    need-=k
  }
  return need?null:{op:'market',give,want}
}

function settle(g,id){
  const {vertices,edges}=graph(g.map),inc=income(g,id)
  if(g.setup.site===null)return {op:'build',kind:'vertex',index:best(spots(g,id,'house'),v=>site(g,v,inc))}
  // Point the road at the best site that will still be legal, two steps away.
  const from=g.setup.site,ends=(e,v)=>edges[e].a===v?edges[e].b:edges[e].a
  return {op:'build',kind:'edge',index:best(spots(g,id,'road'),e=>{
    const mid=ends(e,from)
    return Math.max(0,...vertices[mid].edges.map(x=>ends(x,mid)).filter(v=>v!==from&&vacant(g,v)).map(v=>site(g,v,inc)))
  })}
}
function discard(g,id){
  const left=[...g.players[id].bag],cards=empty(),need=plans(g,id)[0]?.cost||empty()
  for(let n=g.discards[id];n>0;n--){
    const i=best([0,1,2,3,4].filter(i=>left[i]),i=>left[i]-need[i]-weight[i]/10)
    left[i]--
    cards[i]++
  }
  return {op:'discard',cards}
}
const threat=(g,i,top)=>(shown(g,i)===top?3:1)+shown(g,i)/5
function moveRobber(g,id){
  const {vertices}=graph(g.map),top=Math.max(...g.players.map((_,i)=>i===id?0:shown(g,i)))
  const score=g.map.map(t=>t.type<5?.01*pips(t.number):0)
  g.houses.forEach((h,v)=>{
    if(h)for(const i of vertices[v].tiles)if(h.owner===id)score[i]-=1000
    else if(g.map[i].type<5)score[i]+=(pips(g.map[i].number)*(h.city?2:1)+(total(g.players[h.owner].bag)?1:0))*threat(g,h.owner,top)
  })
  return {op:'robber',tile:best(robberTiles(g),i=>score[i])}
}
function answer(g,id,o){
  // The next goal still missing something: what is already in hand needs no help.
  const {bag}=g.players[id],plan=plans(g,id).find(x=>!covers(bag,x.cost))
  if(!plan||!covers(bag,o.want)||shown(g,o.from)>=g.settings.goal-2)return false
  const after=bag.map((n,i)=>n-o.want[i]+o.give[i])
  const missing=total(lacking(after,plan.cost)),price=total(o.want)-total(o.give)
  return missing<total(lacking(bag,plan.cost))
    &&o.want.every((n,i)=>!n||after[i]>=plan.cost[i])
    &&(price<=0||(price===1&&!missing))
}

function playCard(g,id,list){
  const p=g.players[id],plan=list[0],inc=income(g,id)
  const has=type=>!g.played&&p.dev.some(c=>c.type===type&&c.bought<g.serial)
  const lack=lacking(p.bag,plan?.cost||empty()),short=total(lack)
  if(has('plenty')&&short&&short<3){
    const resources=lack.flatMap((n,i)=>Array(n).fill(i)),spare=i=>g.bank[i]-(resources.includes(i)?1:0)
    if(resources.length<2)resources.push(best([0,1,2,3,4].filter(i=>spare(i)>0),i=>-inc[i]-p.bag[i]))
    if(resources.every(i=>g.bank[i]>=resources.filter(x=>x===i).length))return {op:'card',card:'plenty',resources}
  }
  if(has('monopoly')){
    // A guess from hand sizes and visible production.
    const guess=empty()
    g.players.forEach((other,i)=>{
      const made=i===id?empty():income(g,i)
      if(total(made))made.forEach((n,k)=>{guess[k]+=total(other.bag)*n/total(made)})
    })
    const resource=best([0,1,2,3,4],i=>guess[i]+(lack[i]?1.5:0))
    if(guess[resource]>=4||(short&&guess[resource]>=short&&lack[resource]===short))return {op:'card',card:'monopoly',resource}
  }
  if(has('roads')&&list.some(x=>x.kind==='road'&&x.n>1||x===plan&&x.kind==='road'))return {op:'card',card:'roads'}
  return has('knight')?{op:'card',card:'knight'}:null
}

function turn(g,id){
  const p=g.players[id],{vertices}=graph(g.map)
  if(g.mustRoll){
    const robbed=g.map[g.robber].number&&g.houses.some((h,v)=>h?.owner===id&&vertices[v].tiles.includes(g.robber))
    return robbed&&!g.played&&p.dev.some(c=>c.type==='knight'&&c.bought<g.serial)?{op:'card',card:'knight'}:{op:'roll'}
  }
  const list=plans(g,id),plan=list[0]
  if(plan&&covers(p.bag,plan.step))return plan.op
  const card=playCard(g,id,list)
  if(card||!plan)return card||{op:'end'}
  const crowded=total(p.bag)>g.settings.hand
  const deal=exchange(g,id,plan.step)
  if(deal)return deal
  // Something smaller is fine when it does not delay the plan, or when a seven would take half the hand.
  const lack=total(lacking(p.bag,plan.cost))
  for(const x of list.slice(1)){
    if(covers(p.bag,x.step)){
      if(crowded||total(lacking(p.bag.map((n,i)=>n-x.step[i]),plan.cost))===lack)return x.op
    }else if(crowded){
      const other=exchange(g,id,x.step)
      if(other)return other
    }
  }
  return {op:'end'}
}

function choose(g,{id,offer}){
  if(offer)return {op:'reply',code:offer.code,yes:answer(g,id,offer)}
  if(g.setup)return settle(g,id)
  if(g.discards.some(Boolean))return discard(g,id)
  if(g.moveRobber)return moveRobber(g,id)
  if(g.victims.length)return {op:'steal',id:best(g.victims,i=>shown(g,i)*3+total(g.players[i].bag))}
  if(g.freeRoads)return plans(g,id).find(x=>x.kind==='road')?.op||{op:'build',kind:'edge',index:spots(g,id,'road')[0]}
  return turn(g,id)
}
// The decision alone, as {id,op}. Null when no bot has anything to do.
export function botMove(g){
  const who=waiting(g)
  return who&&{id:who.id,op:choose(g,who)}
}
export const botPending=g=>!!waiting(g)

// The dullest legal move, so a bot whose idea was refused still never holds up the table.
function plain(g,{id,offer}){
  if(offer)return {op:'reply',code:offer.code,yes:false}
  if(g.setup)return {op:'build',...(g.setup.site===null?{kind:'vertex',index:spots(g,id,'house')[0]}:{kind:'edge',index:spots(g,id,'road')[0]})}
  if(g.discards.some(Boolean)){
    let n=g.discards[id]
    return {op:'discard',cards:g.players[id].bag.map(have=>{const k=Math.min(have,n);n-=k;return k})}
  }
  if(g.moveRobber)return {op:'robber',tile:robberTiles(g)[0]}
  if(g.victims.length)return {op:'steal',id:g.victims[0]}
  if(g.freeRoads)return {op:'build',kind:'edge',index:spots(g,id,'road')[0]}
  return {op:g.mustRoll?'roll':'end'}
}
export function botStep(g){
  const who=waiting(g)
  if(who)for(const pick of [choose,plain]){
    try{act(g,who.id,pick(g,who));return true}
    catch(e){if(!(e instanceof RuleError))console.error('Ошибка в решении бота:',e)}
  }
  return false
}
