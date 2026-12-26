import {randomInt} from 'node:crypto'
import {graph,names,rollCounts,discardCount,rate,bankDeal,blocked,jungle,robberTiles} from './public/rules.mjs'
import {check,log,pay,total,empty,covers,isCards,token} from './util.mjs'

// {0:2} is two cards of resource 0. The client draws it as an icon.
const list=cards=>cards.map((n,i)=>n?`{${i}:${n}}`:'').filter(Boolean).join(' ')

// Tests may pass the dice. Network input never reaches this argument.
export function roll(g,dice=[randomInt(1,7),randomInt(1,7)]){
  check(g.mustRoll&&!blocked(g),'Сейчас нельзя бросить кубики')
  const sum=total(dice)
  g.mustRoll=false
  g.dice=dice
  g.rollCounts=rollCounts(g)
  g.rollCounts[sum-2]++
  g.rollId++
  ;(g.rollHistory??=[]).push({number:g.rollId,round:g.round,player:g.turn,dice:[...dice],sum})
  g.yields=g.players.map(empty)
  g.shortage=[]
  log(g,g.turn,g.players[g.turn].name+' выбрасывает '+sum)
  if(sum===7){
    g.discards=g.players.map(p=>discardCount(total(p.bag),g.settings.hand))
    g.moveRobber=!g.discards.some(Boolean)
    return
  }
  const {vertices}=graph(g.map),wild=jungle(g),finds=g.players.map(()=>0)
  g.houses.forEach((h,v)=>{
    if(h)for(const tile of vertices[v].tiles){
      const t=g.map[tile]
      if(tile===wild?.tile&&tile!==g.robber&&wild.number===sum)finds[h.owner]+=h.city?2:1
      if(tile!==g.robber&&t.type<5&&t.number===sum)g.yields[h.owner][t.type]+=h.city?2:1
    }
  })
  names.forEach((_,i)=>{
    const claims=g.yields.filter(a=>a[i])
    if(total(claims.map(a=>a[i]))<=g.bank[i])return
    // The bank is short: a single claimant takes what is left, several claimants get nothing.
    g.shortage.push(i)
    claims.forEach(a=>{a[i]=claims.length===1?g.bank[i]:0})
  })
  g.yields.forEach((cards,i)=>{
    pay(g.bank,g.players[i].bag,cards)
    if(total(cards))log(g,i,g.players[i].name+' получает '+list(cards))
  })
  finds.forEach((n,i)=>{
    if(!n)return
    g.players[i].finds+=n
    log(g,i,g.players[i].name+' находит в джунглях: '+n)
  })
  if(g.shortage.length)log(g,-1,'В банке не хватило: '+g.shortage.map(i=>names[i].toLowerCase()).join(', '))
}

function steal(g,id,victimId){
  const thief=g.players[id],victim=g.players[victimId]
  let n=randomInt(total(victim.bag))
  const type=victim.bag.findIndex(c=>(n-=c)<0)
  victim.bag[type]--
  thief.bag[type]++
  g.victims=[]
  g.stolen={n:(g.stolen?.n||0)+1,by:id,from:victimId,type}
  log(g,id,thief.name+' крадёт {'+type+':1} у игрока '+victim.name)
}

export function robberAction(g,id,b){
  const p=g.players[id]
  if(g.discards?.some(Boolean)){
    check(b.op==='discard'&&g.discards[id],'Ждём, пока все сбросят карты')
    check(isCards(b.cards)&&total(b.cards)===g.discards[id]&&covers(p.bag,b.cards),'Нужно сбросить карт: '+g.discards[id])
    pay(p.bag,g.bank,b.cards)
    log(g,id,p.name+' сбрасывает '+list(b.cards))
    g.discards[id]=0
    g.moveRobber=!g.discards.some(Boolean)
    return
  }
  check(id===g.turn,'Сейчас ход другого игрока')
  if(g.moveRobber){
    check(b.op==='robber','Сначала перемести грабителя')
    check(Number.isInteger(b.tile)&&g.map[b.tile]&&g.map[b.tile].type!==6&&g.robber!==b.tile,'Выбери другой участок')
    check(robberTiles(g).includes(b.tile),'Добрый грабитель не трогает тех, у кого всего 2 очка')
    g.robber=b.tile
    g.moveRobber=false
    log(g,id,p.name+' перемещает грабителя')
    const {vertices}=graph(g.map)
    g.victims=g.players.flatMap((other,i)=>i!==id&&total(other.bag)&&g.houses.some((h,v)=>h?.owner===i&&vertices[v].tiles.includes(b.tile))?[i]:[])
    if(g.victims.length===1)steal(g,id,g.victims[0])
    return
  }
  check(b.op==='steal'&&g.victims.includes(b.id),'Выбери, у кого украсть карту')
  steal(g,id,b.id)
}

export function trade(g,id,b){
  const p=g.players[id],active=id===g.turn
  check(!g.mustRoll,'Торговать можно после броска кубиков')
  if(b.op==='market'||b.op==='offer'){
    const {give,want}=b
    check(isCards(give)&&isCards(want)&&total(give)&&total(want),'Выбери карты с обеих сторон')
    check(give.every((n,i)=>!n||!want[i]),'Нельзя менять ресурс на такой же')
    check(covers(p.bag,give),'Не хватает карт')
    if(b.op==='market'){
      check(active,'С банком меняются в свой ход')
      check(bankDeal(g,id,give,want),'Курс банка: '+names.map((n,i)=>give[i]?n.toLowerCase()+' '+rate(g,id,i)+':1':'').filter(Boolean).join(', '))
      check(covers(g.bank,want),'В банке нет столько карт')
      pay(p.bag,g.bank,give)
      pay(g.bank,p.bag,want)
      log(g,id,p.name+' меняет в банке '+list(give)+' на '+list(want))
      return
    }
    check(g.players.length>1)
    g.offers=g.offers.filter(o=>o.from!==id)
    g.offers.push({code:token().slice(0,12),from:id,give:[...give],want:[...want],yes:[],no:[]})
    log(g,id,p.name+' предлагает '+list(give)+' за '+list(want))
    return
  }
  const o=g.offers.find(o=>o.code===b.code)
  check(o,'Это предложение уже закрыто')
  if(b.op==='cancel'){
    check(o.from===id,'Это чужое предложение')
    g.offers=g.offers.filter(x=>x!==o)
    return
  }
  // Others answer the active player, who then picks a partner. Counteroffers go straight to the active player.
  if(b.op==='reply'){
    check(o.from!==id&&(active||o.from===g.turn),'Меняться можно только с тем, чей сейчас ход')
    if(b.yes)check(covers(p.bag,o.want),'Не хватает карт')
    o.yes=o.yes.filter(i=>i!==id)
    o.no=o.no.filter(i=>i!==id)
    ;(b.yes?o.yes:o.no).push(id)
    if(active&&b.yes)return deal(g,o,id)
    if(active)g.offers=g.offers.filter(x=>x!==o)
    return
  }
  check(b.op==='deal'&&active&&o.from===id&&o.yes.includes(b.id),'Этот игрок ещё не согласился')
  deal(g,o,b.id)
}
function deal(g,o,partner){
  const a=g.players[o.from],b=g.players[partner]
  check(covers(a.bag,o.give)&&covers(b.bag,o.want),'Карт для этой сделки уже нет')
  pay(a.bag,b.bag,o.give)
  pay(b.bag,a.bag,o.want)
  g.offers=[]
  log(g,o.from,a.name+' отдаёт '+list(o.give)+' игроку '+b.name+' за '+list(o.want))
}
// Hands change all the time, so drop promises nobody can keep any more.
export function pruneOffers(g){
  g.offers=g.offers.filter(o=>covers(g.players[o.from].bag,o.give))
  for(const o of g.offers)o.yes=o.yes.filter(i=>covers(g.players[i].bag,o.want))
}
