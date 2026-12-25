import {randomBytes,randomInt} from 'node:crypto'
import {parseMap} from './public/geo.mjs'
import {graph,rate,defaultBoard,build,points,afford,goal,names} from './public/rules.mjs'
export const token=()=>randomBytes(18).toString('hex')
export function check(ok,message='Недоступное действие'){if(!ok)throw new Error(message)}
function player(name,bot=false){
  check(typeof name==='string' && name.trim().length>0 && name.trim().length<=16 && !/[\x00-\x1F\u202A-\u202E]/.test(name),'Нужно имя от 1 до 16 знаков')
  return {name:name.trim(),bot,key:token(),bag:[0,0,0,0,0]}
}
export function room(name){
  return {invite:token(),phase:'lobby',players:[player(name)],...defaultBoard(),log:[],turn:0,round:1,actions:0,offer:null,mustRoll:false,dice:[],yields:[],income:names.map(()=>0)}
}
function log(g,text){g.log.unshift(text);g.log.length=Math.min(g.log.length,35)}
export function join(g,name,bot=false){
  check(g.phase==='lobby' && g.players.length<6,'Приём игроков закрыт')
  let p=player(name,bot)
  check(!g.players.some(a=>a.name.toLowerCase()===p.name.toLowerCase()),'Имя занято')
  g.players.push(p)
  return p.key
}
function beginTurn(g){
  g.mustRoll=true
  g.actions=0
  g.income=names.map(()=>0)
}
function roll(g){
  const {vertices}=graph(g.map)
  g.dice=[randomInt(1,7),randomInt(1,7)]
  g.yields=g.players.map(()=>names.map(()=>0))
  g.houses.forEach((house,v)=>{
    if(!house)return
    for(const i of vertices[v].tiles){
      const tile=g.map[i]
      for(const face of g.dice){
        if(face===tile.number)g.yields[house.owner][tile.type]+=house.light?2:1
      }
    }
  })
  g.yields.forEach((bag,id)=>bag.forEach((n,i)=>g.players[id].bag[i]+=n))
  g.income=g.yields[g.turn]
  g.mustRoll=false
  g.actions=2
  log(g,g.players[g.turn].name+' выбрасывает '+g.dice.join(' и '))
}
function start(g){
  check(g.players.length>=2,'Нужно два участника или больше')
  g.setup={step:0,site:null}
  g.yields=g.players.map(()=>names.map(()=>0))
  g.actions=1
  g.phase='play'
  log(g,'Выбор первого дома')
}
function place(g,id,b){
  const s=g.setup,n=g.players.length
  check(id===g.turn && b.op==='build' && build(g,id,b.kind,b.index),'Выбери доступное место')
  if(s.site===null){
    s.site=b.index
    g.houses[b.index]={owner:id,light:false}
    if(s.step>=n)for(const tile of graph(g.map).vertices[b.index].tiles)g.players[id].bag[g.map[tile].type]++
    log(g,g.players[id].name+' выбирает дорогу')
  }else{
    g.roads[b.index]=id
    s.site=null
    if(++s.step===2*n){
      g.setup=null;g.turn=0;beginTurn(g)
    }else{
      g.turn=s.step<n?s.step:2*n-1-s.step
      log(g,g.players[g.turn].name+' выбирает дом')
    }
  }
}
function next(g){
  g.offer=null
  g.turn=(g.turn+1)%g.players.length
  if(!g.turn)g.round++
  beginTurn(g)
}
export function act(g,id,b){
  const p=g.players[id]
  check(p)
  if(b.op==='again' && id===0 && g.phase==='end'){
    const players=g.players.map(p=>({...p,bag:[0,0,0,0,0]}))
    const {map,title,description,ports,invite}=g
    Object.assign(g,room(p.name),{players,invite,map,title,description,ports})
    return
  }
  if(g.phase==='lobby'){
    check(id===0)
    if(b.op==='random'){Object.assign(g,defaultBoard());return}
    if(b.op==='load'){
      check(typeof b.text==='string','Выбери текстовый файл карты')
      const board=parseMap(b.text)
      Object.assign(g,defaultBoard(board.map),board)
      return
    }
    if(b.op==='start')return start(g)
    if(b.op==='bot')return join(g,['Мира','Мартин','Ян','Лада','Феликс','Кай','Рей'].find(n=>!g.players.some(a=>a.name.toLowerCase()===n.toLowerCase())),true)
    if(b.op==='remove' && Number.isInteger(b.id) && b.id>0 && g.players[b.id]){g.players.splice(b.id,1);return}
    check(false)
  }
  check(g.phase==='play')
  if(g.setup)return place(g,id,b)
  if(g.mustRoll){
    check(id===g.turn,'Сейчас ход другого игрока')
    check(b.op==='roll','Сначала брось кубики')
    return roll(g)
  }
  check(b.op!=='roll','Кубики уже брошены')
  const a=g.players[g.turn]
  if(b.op==='accept'){
    const o=g.offer
    check(o && id!==g.turn && b.code===o.code,'Обмен уже закрыт')
    check(a.bag[o.give] && p.bag[o.want],'Не хватает ресурсов')
    a.bag[o.give]--;a.bag[o.want]++;p.bag[o.give]++;p.bag[o.want]--
    g.offer=null
    log(g,a.name+' и '+p.name+' обменялись грузами')
    return
  }
  check(id===g.turn,'Сейчас ход другого игрока')
  if(b.op==='end')return next(g)
  if(b.op==='cancel'){g.offer=null;return}
  if(['offer','market'].includes(b.op)){
    const {give,want}=b
    check([0,1,2,3,4].includes(give) && [0,1,2,3,4].includes(want) && give!==want,'Выбери разные ресурсы')
    const price=b.op==='offer'?1:rate(g,id,give)
    check(p.bag[give]>=price,'Не хватает ресурсов')
    if(b.op==='offer'){
      check(g.players.some((a,i)=>!a.bot && i!==id),'Боты торгуют только с рынком')
      g.offer={give,want,code:token()};return
    }
    g.offer=null
    p.bag[give]-=price;p.bag[want]++
    log(g,p.name+' • рынок, '+price+' → 1')
    return
  }
  check(b.op==='build' && g.actions>0,'Заверши ход')
  const {index,kind}=b
  const plan=build(g,id,kind,index)
  check(plan && afford(p,plan.cost),'Стройка недоступна')
  g.offer=null
  plan.cost.forEach((n,i)=>p.bag[i]-=n)
  g.actions--
  if(kind==='edge'){
    g.roads[index]=id
    log(g,p.name+' строит дорогу')
  }else{
    const light=!!g.houses[index]
    g.houses[index]={owner:id,light}
    log(g,p.name+(light?' зажигает маяк':' строит дом')+'  +2 ★')
  }
  if(points(g,id)>=goal)g.phase='end'
}

// One decision per timer tick, using the same prices and validation as humans.
export function botStep(g){
  if(g.mustRoll)return act(g,g.turn,{op:'roll'})
  if(!g.actions)return next(g)
  const id=g.turn,p=g.players[id],{vertices,edges}=graph(g.map)
  if(g.setup){
    const kind=g.setup.site===null?'vertex':'edge'
    const options=(kind==='vertex'?vertices:edges).map((v,index)=>({index,score:(v.tiles.length+Math.random())})).filter(o=>build(g,id,kind,o.index)).sort((a,b)=>b.score-a.score)
    return act(g,id,{op:'build',kind,index:options[0].index})
  }
  const prices=[0,1,2,3,4].map(i=>rate(g,id,i))
  const options=[]
  for(const kind of ['vertex','edge']){
    const list=kind==='vertex'?vertices:edges
    list.forEach((item,index)=>{
      const plan=build(g,id,kind,index)
      if(!plan)return
      if(kind==='edge' && g.houses[item.a] && g.houses[item.b])return
      const bag=[...p.bag],trades=[]
      for(let want=0;want<5;want++){
        while(bag[want]<plan.cost[want]){
          const give=bag.findIndex((n,i)=>n>=plan.cost[i]+prices[i])
          if(give<0)return
          trades.push({op:'market',give,want})
          bag[give]-=prices[give];bag[want]++
        }
      }
      const score=plan.gain*4+Number(kind==='vertex'&&!g.houses[index])*2-trades.length+Math.random()
      options.push({kind,index,trades,score})
    })
  }
  const choice=options.sort((a,b)=>b.score-a.score)[0]
  if(!choice)return next(g)
  for(const trade of choice.trades)act(g,id,trade)
  act(g,id,{op:'build',kind:choice.kind,index:choice.index})
}


