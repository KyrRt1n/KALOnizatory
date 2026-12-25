import {randomBytes,randomInt} from 'node:crypto'
import {graph,names,rate} from './public/rules.mjs'

const total=a=>a.reduce((n,v)=>n+v,0)
const empty=()=>[0,0,0,0,0]
const covers=(bag,cost)=>bag.every((n,i)=>n>=cost[i])
const valid=a=>Array.isArray(a)&&a.length===5&&names.every((_,i)=>Number.isInteger(a[i])&&a[i]>=0&&a[i]<=19)
const type=i=>Number.isInteger(i)&&i>=0&&i<5
const blocked=g=>g.discards?.some(Boolean)||g.moveRobber||g.victims?.length||g.freeRoads
function check(ok,msg='Действие недоступно'){if(!ok)throw Error(msg)}
function log(g,s){g.log.unshift(s);if(g.log.length>60)g.log.length=60}
function pay(from,to,cards){
  cards.forEach((n,i)=>{from[i]-=n;to[i]+=n})
}

// Dice are supplied explicitly only by deterministic tests. Network input never selects the dice.
export function roll(g,dice=[randomInt(1,7),randomInt(1,7)]){
  check(g.phase==='play'&&!g.setup&&g.mustRoll&&!blocked(g),'Сейчас бросок недоступен')
  check(Array.isArray(dice)&&dice.length===2&&[0,1].every(i=>Number.isInteger(dice[i])&&dice[i]>=1&&dice[i]<=6))
  const sum=total(dice)
  g.mustRoll=false
  g.dice=[...dice]
  g.yields=g.players.map(empty)
  g.income=g.yields[g.turn]
  g.shortage=[]
  g.offer=null
  g.victims=[]
  g.discards=g.players.map(()=>0)
  g.moveRobber=false
  if(sum===7){
    g.discards=g.players.map(p=>total(p.bag)>7?Math.floor(total(p.bag)/2):0)
    g.moveRobber=!g.discards.some(Boolean)
  }else{
    const {vertices}=graph(g.map)
    for(const [v,h] of g.houses.entries()){
      if(!h)continue
      for(const tile of vertices[v].tiles){
        const t=g.map[tile]
        if(tile!==g.robber&&type(t.type)&&t.number===sum)g.yields[h.owner][t.type]+=h.light?2:1
      }
    }
    // Resolve each resource as one batch so turn order cannot affect production.
    names.forEach((_,i)=>{
      if(total(g.yields.map(a=>a[i]))>g.bank[i]){
        g.shortage.push(i)
        g.yields.forEach(a=>{a[i]=0})
      }
    })
    g.yields.forEach((cards,i)=>pay(g.bank,g.players[i].bag,cards))
  }
  const lack=g.shortage.length?'. В банке не хватает карт: '+g.shortage.map(i=>names[i]).join(', '):''
  log(g,g.players[g.turn].name+' бросает кубики: '+dice.join(' + ')+' = '+sum+lack)
}

export function economy(g,id,b){
  const p=g.players[id],active=id===g.turn
  check(g.phase==='play'&&!g.setup&&Number.isInteger(id)&&p)
  if(g.discards?.some(Boolean)){
    check(b.op==='discard'&&g.discards[id]>0,'Сначала нужно завершить сброс')
    check(valid(b.cards)&&total(b.cards)===g.discards[id]&&covers(p.bag,b.cards),'Проверь количество карт для сброса')
    pay(p.bag,g.bank,b.cards)
    log(g,p.name+' сбрасывает карт: '+g.discards[id])
    g.discards[id]=0
    g.moveRobber=!g.discards.some(Boolean)
    return
  }
  if(g.moveRobber){
    check(active&&b.op==='robber','Нужно переместить разбойника')
    check(Number.isInteger(b.tile)&&g.map[b.tile]&&g.robber!==b.tile,'Выбери другой участок')
    g.robber=b.tile
    g.moveRobber=false
    const {vertices}=graph(g.map)
    g.victims=g.players.flatMap((other,i)=>i!==id&&total(other.bag)>0&&g.houses.some((h,v)=>h?.owner===i&&vertices[v].tiles.includes(b.tile))?[i]:[])
    log(g,p.name+' перемещает разбойника')
    return
  }
  if(g.victims?.length){
    check(active&&b.op==='steal'&&g.victims.includes(b.id),'Выбери соседнего соперника')
    const victim=g.players[b.id]
    check(total(victim.bag)>0,'У соперника нет сырья')
    let target=randomInt(total(victim.bag))
    const i=victim.bag.findIndex(n=>(target-=n)<0)
    victim.bag[i]--;p.bag[i]++
    g.victims=[]
    log(g,p.name+' забирает случайную карту у игрока '+victim.name)
    return
  }
  check(!g.mustRoll&&!g.freeRoads,'Торговля сейчас недоступна')
  const {give,want}=b
  if(b.op==='market'){
    check(active&&type(give)&&type(want)&&give!==want,'Выбери разные виды сырья в свой ход')
    const price=rate(g,id,give)
    check(p.bag[give]>=price,'Не хватает ресурсов для обмена')
    check(g.bank[want]>0,'В банке нет нужного сырья')
    p.bag[give]-=price;g.bank[give]+=price
    g.bank[want]--;p.bag[want]++
    log(g,p.name+' меняет с банком '+price+' ('+names[give]+') на 1 ('+names[want]+')')
    g.offer=null
    return
  }
  if(b.op==='offer'){
    check(valid(give)&&valid(want)&&total(give)&&total(want),'Укажи карты с обеих сторон')
    check(give.every((v,i)=>!v||!want[i]),'Одно сырьё нельзя отдавать и получать одновременно')
    check(covers(p.bag,give),'Не хватает карт для предложения')
    g.offer={from:id,give:[...give],want:[...want],code:randomBytes(12).toString('hex')}
    log(g,p.name+' предлагает обмен')
    return
  }
  const o=g.offer
  check(o,'Обмен закрыт')
  if(b.op==='cancel'){
    check(active||o.from===id)
    g.offer=null
    return
  }
  check(b.op==='accept'&&b.code===o.code,'Предложение изменилось')
  check(o.from!==id&&(active||o.from===g.turn),'В сделке должен участвовать активный игрок')
  const from=g.players[o.from]
  check(covers(from.bag,o.give)&&covers(p.bag,o.want),'Не хватает ресурсов для сделки')
  pay(from.bag,p.bag,o.give)
  pay(p.bag,from.bag,o.want)
  g.offer=null
  log(g,from.name+' и '+p.name+' обменялись сырьём')
}
