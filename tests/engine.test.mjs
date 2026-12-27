import {test,describe} from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import {room,join,act,view,expire} from '../game.mjs'
import {roll} from '../economy.mjs'
import {refresh} from '../cards.mjs'
import {RuleError,total} from '../util.mjs'
import {parseMap,writeMap,geo} from '../public/geo.mjs'
import {myNumbers,names,points,graph,defaultBoard,islands,spots,rate,costs,piecesLeft,defaults,ranges,jungle,river,riverPath,capacity} from '../public/rules.mjs'
import {botStep,botPending,botMove} from '../bots.mjs'

// Expected values come from the printed Catan rules. Resources are looked up by name, not by position.
const [W,O,G,B,S]=['Дерево','Камень','Зерно','Глина','Бараны'].map(n=>names.indexOf(n))
const cards=o=>{const a=[0,0,0,0,0];for(const [i,n] of Object.entries(o))a[i]=n;return a}
const ROAD=cards({[W]:1,[B]:1}),HOUSE=cards({[W]:1,[B]:1,[G]:1,[S]:1}),CITY=cards({[O]:3,[G]:2}),CARD=cards({[O]:1,[G]:1,[S]:1})
const text=`Проба
Карта для тестов
    F05 M02 M06
  F10 P09 S04 M03
F08 P11 D00 S10 S05
  P12 C04 P09 S11
    C03 C08 F06
S * * C F * P M *`
const desert=9

function conserved(g){
  const each=g.players.length>4?24:19
  for(let i=0;i<5;i++){
    assert.equal(g.bank[i]+g.players.reduce((n,p)=>n+p.bag[i],0),each,'сохранение: '+names[i])
    assert(g.bank[i]>=0&&g.players.every(p=>p.bag[i]>=0),'карт не бывает меньше нуля')
  }
}
function go(g,id,op){act(g,id,op);conserved(g)}
// A refused action must be a rule message, not a crash, and must leave the table as it was.
function refuse(g,id,op,pattern){
  const before=structuredClone(g)
  assert.throws(()=>act(g,id,op),e=>{
    assert(e instanceof RuleError,'ожидался отказ по правилам, а не '+e.stack)
    if(pattern)assert.match(e.message,pattern)
    return true
  })
  assert.deepEqual(g,before,'отказ не должен менять партию')
}
function started(n,map=text){
  const g=room('И0')
  for(let i=1;i<n;i++)join(g,'И'+i)
  if(map)act(g,0,{op:'load',text:map})
  act(g,0,{op:'start'})
  return g
}
// An empty island in the middle of player 0's turn.
function midgame(n=3,map=text){
  const g=started(n,map)
  Object.assign(g,{setup:null,turn:0,first:0,serial:5,mustRoll:false})
  return g
}
const give=(g,id,bag)=>bag.forEach((n,i)=>{g.bank[i]-=n;g.players[id].bag[i]+=n;assert(g.bank[i]>=0)})
const house=(g,id,v,city=false)=>{g.houses[v]={owner:id,city}}
const dev=(g,id,...types)=>types.forEach(type=>{
  g.players[id].dev.push({type,bought:0})
  if(type==='vp')g.players[id].vp++
})
const corners=(g,tile)=>graph(g.map).vertices.flatMap((p,v)=>p.tiles.includes(tile)?[v]:[])
const far=(g,e,v)=>{const {a,b}=graph(g.map).edges[e];return a===v?b:a}
const link=(g,a,b)=>graph(g.map).vertices[a].edges.find(e=>far(g,e,a)===b)
// Corners of a tile in walking order, the road between each pair, and the road leading away from each corner.
function ring(g,tile){
  const {vertices,edges}=graph(g.map),all=corners(g,tile),v=[all[0]]
  while(v.length<6)v.push(vertices[v.at(-1)].edges.filter(e=>edges[e].tiles.includes(tile)).map(e=>far(g,e,v.at(-1))).find(x=>!v.includes(x)))
  return {v,e:v.map((x,i)=>link(g,x,v[(i+1)%6])),out:v.map(x=>vertices[x].edges.find(e=>!edges[e].tiles.includes(tile)))}
}
const lay=(g,id,...edges)=>{for(const e of edges.flat()){assert(g.roads[e]===null);g.roads[e]=id}}
// Corners that keep the distance rule among themselves.
function apart(g,count,skip=()=>false){
  const picked=[],{vertices}=graph(g.map)
  vertices.forEach((p,v)=>{if(!skip(v)&&picked.length<count&&!picked.includes(v)&&p.edges.every(e=>!picked.includes(far(g,e,v))))picked.push(v)})
  assert.equal(picked.length,count)
  return picked
}
const inland=(g,v)=>!g.ports.some(({edge})=>{const {a,b}=graph(g.map).edges[edge];return a===v||b===v})

describe('карта',()=>{
  test('остров: 19 участков, 54 перекрёстка, 72 дороги, берег из 30',()=>{
    const {vertices,edges,coast}=geo(islands(2))
    assert.deepEqual([vertices.length,edges.length,coast.length],[54,72,30])
    assert(vertices.every(v=>v.edges.length>=2&&v.edges.length<=3&&v.tiles.length>=1&&v.tiles.length<=3))
    const big=geo(islands(3))
    assert.deepEqual([big.vertices.length,big.edges.length,big.coast.length],[96,132,42])
  })
  test('состав острова и жетонов как в коробке, 6 и 8 не соседствуют',()=>{
    const near=(a,b)=>[[1,0],[0,1],[1,-1],[-1,0],[0,-1],[-1,1]].some(([q,r])=>a.q+q===b.q&&a.r+r===b.r)
    for(const radius of [2,3])for(let k=0;k<200;k++){
      const {map,robber,ports}=defaultBoard(islands(radius)),land=map.filter(t=>t.type!==5)
      assert(land.every(t=>t.number>=2&&t.number<=12&&t.number!==7))
      assert.equal(map[robber].type,5)
      assert.equal(map[robber].number,null)
      const red=map.filter(t=>t.number===6||t.number===8)
      assert.equal(red.length,radius===2?4:8)
      for(const a of red)for(const b of red)assert(!near(a,b),'красные числа рядом, радиус '+radius)
      if(radius===2){
        const count=type=>map.filter(t=>t.type===type).length
        assert.deepEqual([W,O,G,B,S,5].map(count),[4,3,4,3,4,1])
        assert.deepEqual(land.map(t=>t.number).sort((a,b)=>a-b),[2,3,3,4,4,5,5,6,6,8,8,9,9,10,10,11,11,12])
        assert.deepEqual(ports.map(p=>p.give).sort(),[0,1,2,3,4,5,5,5,5])
      }
      const {edges}=graph(map),ends=ports.flatMap(p=>[edges[p.edge].a,edges[p.edge].b])
      assert.equal(new Set(ends).size,ends.length,'порты не делят перекрёсток')
    }
  })
  test('разбор файла карты',()=>{
    const board=parseMap(text)
    assert.deepEqual([board.title,board.description,board.map.length],['Проба','Карта для тестов',19])
    assert.deepEqual(board.map.slice(0,3).map(t=>[t.type,t.number]),[[W,5],[O,2],[O,6]])
    assert.deepEqual([board.map[desert].type,board.map[desert].number],[5,null])
    assert.deepEqual(board.ports.map(p=>p.give),[S,5,5,B,W,5,G,O,5])
    assert.deepEqual(parseMap('\uFEFF'+text.replaceAll('\n','\r\n')),board)
    assert.deepEqual(parseMap(text.replace('S * *','Порты: S * *')),board)
    assert.equal(parseMap(text.split('\n').slice(0,-1).join('\n')).ports.length,9)
    const rows=[4,5,6,7,6,5,4].map((n,i)=>Array(n).fill('F01').map((c,k)=>i===3&&k===3?'D00':c).join(' '))
    assert.equal(parseMap(['Большая','Карта',...rows].join('\n')).map.length,37)
  })
  test('карта без чисел получает их при загрузке',()=>{
    const g=room('Я')
    act(g,0,{op:'load',text:text.replace(/\d/g,'')})
    assert(g.map.every(t=>t.type===5?t.number===null:t.number>=2))
    assert.equal(g.robber,desert)
  })
  test('битая карта отклоняется понятным сообщением',()=>{
    const g=room('Я')
    const put=x=>text.replace('F05',x)
    for(const bad of [undefined,null,5,'','a\nb','я'.repeat(9000),put('X05'),put(''),put('F5'),put('F005'),put('F07'),put('F13'),put('F00'),put('F'),put('D00'),
      text.replace('D00','F04'),text.replace('S * * C','S * *'),text.replace('S * * C','B * * C'),text.replace('Проба','<b>')])refuse(g,0,{op:'load',text:bad})
  })
})

describe('файлы карт',()=>{
  test('запись и чтение возвращают ту же карту',()=>{
    const board=parseMap(text)
    assert.deepEqual(parseMap(writeMap(board)),board)
    for(const radius of [2,3])for(let k=0;k<30;k++){
      const {map,ports}=defaultBoard(islands(radius)),back=parseMap(writeMap({title:'Т',description:'',map,ports}))
      assert.deepEqual([back.map,back.ports],[map,ports])
    }
  })
  test('каждая карта из папки maps читается и играется',()=>{
    const dir=new URL('../maps/',import.meta.url),list=fs.readdirSync(dir).filter(f=>f.endsWith('.kal'))
    assert(list.length)
    for(const f of list){
      const source=fs.readFileSync(new URL(encodeURIComponent(f),dir),'utf8'),board=parseMap(source)
      assert.deepEqual(parseMap(writeMap(board)),board,f)
      const g=started(3,source)
      // A map without numbers gets new ones for every game.
      const numbered=board.map.some(t=>t.number)
      assert.deepEqual(g.map.map(t=>numbered?t:{...t,number:null}),board.map)
      assert(g.map.every(t=>t.type>=5?t.number===null:t.number>0))
      assert.equal(g.map[g.robber].type,5)
    }
  })
})

describe('лобби',()=>{
  test('места, имена и права ведущего',()=>{
    const g=room('Аня')
    refuse(g,0,{op:'start'})
    assert.throws(()=>join(g,'аня'),RuleError)
    for(const bad of ['',' ','x'.repeat(17),null,'a\nb'])assert.throws(()=>join(g,bad),RuleError)
    join(g,'Боря')
    refuse(g,1,{op:'start'})
    refuse(g,0,{op:'remove',id:0})
    for(let i=0;i<4;i++)act(g,0,{op:'bot'})
    assert.equal(g.map.length,37,'для пяти и шести игроков нужен большой остров')
    refuse(g,0,{op:'bot'})
    act(g,0,{op:'start'})
    assert.throws(()=>join(g,'Поздний'),RuleError)
  })
  test('настройки стола: только ведущий, до старта, в допустимых пределах',()=>{
    const g=room('Аня')
    join(g,'Боря')
    assert.deepEqual(g.settings,{...defaults,hand:7,goal:10,timer:90})
    const set=(name,value)=>({op:'settings',name,value})
    refuse(g,1,set('goal',8))
    for(const name of ['hand','goal'])for(const value of [ranges[name][0]-1,ranges[name][1]+1,7.5,'8',null,undefined])refuse(g,0,set(name,value))
    for(const value of [-30,1,31,301,'30'])refuse(g,0,set('timer',value))
    for(const name of ['bank','__proto__','constructor',undefined])refuse(g,0,set(name,10))
    for(const [name,value] of [['goal',12],['hand',9],...ranges.timer.map(n=>['timer',n])]){
      act(g,0,set(name,value))
      assert.equal(g.settings[name],value)
    }
    act(g,0,{op:'start'})
    assert.deepEqual(g.settings,{...defaults,hand:9,goal:12,timer:300})
    refuse(g,0,set('goal',5))
    assert.deepEqual(room('Другая').settings,defaults,'настройки одной комнаты не меняют другую')
  })
  test('новая партия начинается с чистого стола',()=>{
    const g=midgame(3)
    house(g,0,0)
    dev(g,0,'vp','vp','vp','vp','vp','vp','vp','vp','vp')
    act(g,0,{op:'end'})
    g.turn=0
    refresh(g)
    assert.equal(g.phase,'end')
    refuse(g,1,{op:'again'})
    act(g,0,{op:'again'})
    assert.equal(g.phase,'lobby')
    assert(g.houses.every(h=>!h)&&g.roads.every(r=>r===null)&&g.players.every(p=>!total(p.bag)&&!p.dev.length&&!p.vp))
    assert.equal(g.title,'Проба')
    act(g,0,{op:'start'})
    conserved(g)
  })
})

describe('расстановка',()=>{
  for(let n=2;n<=6;n++)test(n+' игроков: змейка, стартовые ресурсы за второе поселение',()=>{
    const g=started(n,null),first=g.first,round=Array.from({length:n},(_,i)=>(first+i)%n)
    conserved(g)
    assert(g.bank.every(c=>c===(n>4?24:19)))
    const order=[]
    for(let k=0;k<2*n;k++){
      const id=g.turn
      order.push(id)
      refuse(g,(id+1)%n,{op:'build',kind:'vertex',index:spots(g,id,'house')[0]})
      refuse(g,id,{op:'build',kind:'edge',index:0})
      refuse(g,id,{op:'roll'})
      const free=spots(g,id,'house'),v=free[(k*17)%free.length]
      go(g,id,{op:'build',kind:'vertex',index:v})
      const got=[0,0,0,0,0]
      if(k>=n)for(const t of graph(g.map).vertices[v].tiles)if(g.map[t].type<5)got[g.map[t].type]++
      assert.deepEqual(g.players[id].bag,got)
      const near=graph(g.map).vertices[v].edges
      for(const e of near)refuse(g,id,{op:'build',kind:'vertex',index:far(g,e,v)})
      refuse(g,id,{op:'build',kind:'edge',index:g.roads.findIndex((r,e)=>r===null&&!near.includes(e))})
      go(g,id,{op:'build',kind:'edge',index:near[0]})
    }
    assert.deepEqual(order,[...round,...round.toReversed()])
    assert.equal(g.turn,first)
    assert.equal(g.setup,null)
    assert(g.mustRoll)
    assert.equal(g.round,1)
    assert(g.players.every((_,i)=>points(g,i)===2))
  })
  test('рядом с чужим поселением нельзя',()=>{
    const g=started(2),id=g.turn
    act(g,id,{op:'build',kind:'vertex',index:0})
    act(g,id,{op:'build',kind:'edge',index:graph(g.map).vertices[0].edges[0]})
    refuse(g,g.turn,{op:'build',kind:'vertex',index:0})
    for(const e of graph(g.map).vertices[0].edges)refuse(g,g.turn,{op:'build',kind:'vertex',index:far(g,e,0)})
  })
})

describe('кубики',()=>{
  const eight=8,wood=7
  test('Мои числа объединяют участки, учитывают город и полную или частичную блокировку',()=>{
    const g=midgame(3)
    house(g,0,ring(g,wood).v[0],true)
    house(g,0,ring(g,wood).v[2])
    house(g,0,ring(g,17).v[0])
    house(g,1,ring(g,wood).v[4])
    const forecast=id=>myNumbers(view(g,id),id).filter(x=>x.sum===8)
    assert.deepEqual(forecast(0).map(x=>x.cards),[cards({[W]:3,[B]:1})])
    assert.deepEqual(forecast(2),[])
    g.robber=wood
    assert.equal(forecast(1)[0].blocked,true)
    assert.equal(forecast(0)[0].blocked,false)
    assert.deepEqual(forecast(0)[0].cards,cards({[B]:1}))
    g.robber=desert
    give(g,2,cards({[W]:18}))
    const prediction=forecast(0)[0]
    assert.deepEqual(prediction.shortage,[W])
    g.mustRoll=true
    roll(g,[4,4])
    assert.deepEqual(prediction.cards,g.yields[0])
  })
  test('поселение приносит одну карту, город две, грабитель не даёт ничего',()=>{
    const g=midgame(3)
    assert.deepEqual([g.map[wood].type,g.map[wood].number],[W,8])
    const [a,,b]=ring(g,wood).v,c=ring(g,17).v
    house(g,0,a)
    house(g,1,b,true)
    house(g,2,c.find(v=>graph(g.map).vertices[v].tiles.length===3))
    assert.deepEqual([g.map[17].type,g.map[17].number],[B,8])
    g.mustRoll=true
    roll(g,[2,6])
    conserved(g)
    assert.deepEqual(g.players.map(p=>[p.bag[W],p.bag[B]]),[[1,0],[2,0],[0,1]])
    assert.equal(g.players.reduce((n,p)=>n+total(p.bag),0),4)
    g.mustRoll=true
    g.robber=wood
    roll(g,[4,4])
    conserved(g)
    assert.deepEqual(g.players.map(p=>[p.bag[W],p.bag[B]]),[[1,0],[2,0],[0,2]])
    g.mustRoll=true
    roll(g,[1,1])
    assert.equal(g.players.reduce((n,p)=>n+total(p.bag),0),5,'на двойке у них ничего нет')
  })
  test('нехватка в банке: один получатель забирает остаток',()=>{
    const g=midgame(3)
    house(g,0,ring(g,wood).v[0],true)
    give(g,2,cards({[W]:18}))
    g.mustRoll=true
    roll(g,[3,5])
    conserved(g)
    assert.equal(g.players[0].bag[W],1)
    assert.equal(g.bank[W],0)
  })
  test('нехватка в банке: несколько получателей не получают ничего, другие ресурсы идут как обычно',()=>{
    const g=midgame(3),r=ring(g,wood).v
    house(g,0,r[0])
    house(g,1,r[2])
    house(g,1,ring(g,17).v.find(v=>graph(g.map).vertices[v].tiles.length===3))
    give(g,2,cards({[W]:18}))
    g.mustRoll=true
    roll(g,[3,5])
    conserved(g)
    assert.deepEqual(g.players.map(p=>p.bag[W]),[0,0,18])
    assert.equal(g.bank[W],1)
    assert.equal(g.players[1].bag[B],1)
  })
  test('хватает ровно на всех: раздаётся всё',()=>{
    const g=midgame(3),r=ring(g,wood).v
    house(g,0,r[0])
    house(g,1,r[2],true)
    give(g,2,cards({[W]:16}))
    g.mustRoll=true
    roll(g,[3,5])
    assert.deepEqual(g.players.map(p=>p.bag[W]),[1,2,16])
  })
  test('порядок хода: сначала бросок, один раз, только свой',()=>{
    const g=midgame(3)
    house(g,0,ring(g,wood).v[0])
    give(g,0,[4,4,4,4,4])
    g.mustRoll=true
    for(const op of [{op:'end'},{op:'buy'},{op:'build',kind:'vertex',index:ring(g,wood).v[0]},{op:'market',give:cards({[W]:4}),want:cards({[O]:1})},{op:'offer',give:cards({[W]:1}),want:cards({[O]:1})}])refuse(g,0,op)
    refuse(g,1,{op:'roll'})
    go(g,0,{op:'roll'})
    assert(g.dice.length===2&&g.dice.every(n=>n>=1&&n<=6))
    refuse(g,0,{op:'roll'})
    refuse(g,1,{op:'end'})
    for(const junk of [{},{op:'nope'},{op:'build'},{op:'build',kind:'vertex',index:-1},{op:'build',kind:'edge',index:9999},{op:'build',kind:'vertex',index:'0'},{op:'card'},{op:'card',card:'constructor'}])if(total(g.dice)!==7)refuse(g,0,junk)
  })
  test('ход переходит по кругу, круг считается от первого игрока',()=>{
    const g=midgame(3)
    for(const id of [1,2,0]){
      go(g,g.turn,{op:'end'})
      assert.equal(g.turn,id)
      assert(g.mustRoll)
      g.mustRoll=false
    }
    assert.equal(g.round,2)
  })
})

describe('семёрка и грабитель',()=>{
  function seven(){
    const g=midgame(4)
    give(g,0,[2,2,2,1,1])
    give(g,1,[3,3,3,0,0])
    give(g,2,[7,0,0,0,0])
    g.mustRoll=true
    roll(g,[3,4])
    return g
  }
  test('больше семи карт: сбросить половину вниз, ровно семь не трогают',()=>{
    const g=seven()
    assert.deepEqual(g.discards,[4,4,0,0])
    refuse(g,0,{op:'robber',tile:0})
    refuse(g,0,{op:'end'})
    refuse(g,2,{op:'discard',cards:[3,0,0,0,0]})
    for(const bad of [[3,0,0,0,0],[2,2,1,0,0],[4,0,0,0,0],[5,-1,0,0,0],[1.5,2.5,0,0,0],[4,0,0,0],null])refuse(g,0,{op:'discard',cards:bad})
    const before=[...g.bank]
    go(g,1,{op:'discard',cards:[2,1,1,0,0]})
    assert.deepEqual(g.bank,before.map((n,i)=>n+[2,1,1,0,0][i]))
    refuse(g,1,{op:'discard',cards:[1,1,2,0,0]})
    refuse(g,0,{op:'robber',tile:0},/сбросят/)
    go(g,0,{op:'discard',cards:[1,1,1,1,0]})
    assert(g.moveRobber)
    assert.deepEqual(g.players.map(p=>total(p.bag)),[4,5,7,0])
  })
  test('максимум карт в руке берётся из настроек',()=>{
    const g=midgame(3)
    g.settings.hand=9
    give(g,0,[9,0,0,0,0])
    give(g,1,[0,10,0,0,0])
    give(g,2,[0,0,11,0,0])
    g.mustRoll=true
    roll(g,[5,2])
    assert.deepEqual(g.discards,[0,5,5])
  })
  test('грабителя двигает активный игрок и обязательно на другой участок',()=>{
    const g=midgame(3)
    g.mustRoll=true
    roll(g,[1,6])
    assert(g.moveRobber,'без сброса сразу грабитель')
    refuse(g,1,{op:'robber',tile:0})
    refuse(g,0,{op:'robber',tile:g.robber})
    refuse(g,0,{op:'robber',tile:99})
    refuse(g,0,{op:'end'})
    go(g,0,{op:'robber',tile:0})
    assert.equal(g.robber,0)
    assert(!g.victims.length)
    go(g,0,{op:'end'})
  })
  test('кража: только у соседей участка с картами, по одной карте',()=>{
    const g=midgame(4),{v}=ring(g,7)
    house(g,1,v[0])
    house(g,2,v[2],true)
    house(g,3,v[4])
    house(g,0,ring(g,17).v[0])
    give(g,1,[1,0,0,0,0])
    give(g,2,[0,0,3,0,0])
    g.moveRobber=true
    go(g,0,{op:'robber',tile:7})
    assert.deepEqual(g.victims,[1,2],'у третьего красть нечего')
    refuse(g,0,{op:'steal',id:3})
    refuse(g,0,{op:'steal',id:0})
    refuse(g,1,{op:'steal',id:2})
    refuse(g,0,{op:'end'})
    go(g,0,{op:'steal',id:2})
    assert.deepEqual(g.players.map(p=>p.bag),[[0,0,1,0,0],[1,0,0,0,0],[0,0,2,0,0],[0,0,0,0,0]])
    refuse(g,0,{op:'steal',id:1})
  })
  test('единственная жертва не требует выбора, вернуть грабителя в пустыню можно',()=>{
    const g=midgame(3),{v}=ring(g,desert)
    g.robber=0
    house(g,1,v[0])
    give(g,1,[0,2,0,0,0])
    g.moveRobber=true
    go(g,0,{op:'robber',tile:desert})
    assert.deepEqual([g.players[0].bag[O],g.players[1].bag[O]],[1,1])
    assert(!g.moveRobber&&!g.victims.length)
  })
})

describe('строительство',()=>{
  test('цены из памятки, карты возвращаются в банк',()=>{
    assert.deepEqual([costs.road,costs.house,costs.city,costs.card],[ROAD,HOUSE,CITY,CARD])
    const g=midgame(3),{v,e}=ring(g,desert)
    house(g,0,v[0])
    for(const [cost,op] of [[ROAD,{op:'build',kind:'edge',index:e[0]}],[ROAD,{op:'build',kind:'edge',index:e[1]}],[HOUSE,{op:'build',kind:'vertex',index:v[2]}],[CITY,{op:'build',kind:'vertex',index:v[2]}],[CARD,{op:'buy'}]]){
      refuse(g,0,op,/ресурс|Нужны/)
      give(g,0,cost)
      const bank=[...g.bank]
      go(g,0,op)
      assert.deepEqual(g.players[0].bag,[0,0,0,0,0])
      assert.deepEqual(g.bank,bank.map((n,i)=>n+cost[i]))
    }
    assert.deepEqual(g.houses[v[2]],{owner:0,city:true})
    assert.equal(total(g.players[0].bag),0)
    assert.equal(points(g,0)-g.players[0].vp,3)
  })
  test('правило расстояния и связь со своей дорогой',()=>{
    const g=midgame(3),{v,e,out}=ring(g,desert)
    give(g,0,[5,5,5,5,5])
    house(g,0,v[0])
    lay(g,0,e[0],e[1],out[2])
    lay(g,1,e[3])
    refuse(g,0,{op:'build',kind:'vertex',index:v[1]})
    refuse(g,0,{op:'build',kind:'vertex',index:v[4]})
    house(g,1,far(g,out[2],v[2]))
    refuse(g,0,{op:'build',kind:'vertex',index:v[2]})
    refuse(g,0,{op:'build',kind:'vertex',index:far(g,out[2],v[2])})
    refuse(g,0,{op:'build',kind:'edge',index:e[0]})
    refuse(g,0,{op:'build',kind:'edge',index:link(g,...ring(g,0).v)})
    refuse(g,1,{op:'build',kind:'edge',index:e[2]})
  })
  test('чужая постройка перекрывает дорогу, но не чужая дорога',()=>{
    const g=midgame(3),{v,e,out}=ring(g,desert)
    give(g,0,[5,5,5,5,5])
    house(g,0,v[0])
    lay(g,0,e[0],e[1])
    lay(g,1,out[1])
    house(g,1,v[2])
    refuse(g,0,{op:'build',kind:'edge',index:e[2]})
    refuse(g,0,{op:'build',kind:'edge',index:out[2]})
    g.houses[v[2]]=null
    lay(g,1,out[2])
    go(g,0,{op:'build',kind:'edge',index:e[2]})
  })
  test('пятнадцать дорог, пять поселений, четыре города',()=>{
    const g=midgame(2),all=apart(g,10)
    give(g,0,[9,19,19,9,9])
    all.slice(0,5).forEach(v=>house(g,0,v))
    const at=all[9]
    lay(g,0,graph(g.map).vertices[at].edges[0])
    refuse(g,0,{op:'build',kind:'vertex',index:at})
    go(g,0,{op:'build',kind:'vertex',index:all[0]})
    go(g,0,{op:'build',kind:'vertex',index:at})
    refuse(g,0,{op:'build',kind:'vertex',index:all[0]})
    for(const v of all.slice(1,4))house(g,0,v,true)
    refuse(g,0,{op:'build',kind:'vertex',index:all[4]})
    assert.deepEqual(piecesLeft(g,0),{road:14,house:3,city:0})
    for(let n=1;n<15;n++)g.roads[g.roads.indexOf(null)]=0
    assert(g.roads.some(r=>r===null))
    g.roads.forEach((r,index)=>{if(r===null)refuse(g,0,{op:'build',kind:'edge',index})})
  })
})

describe('банк',()=>{
  const deal=(give,want)=>({op:'market',give:cards(give),want:cards(want)})
  test('курсы 4, 3 и 2',()=>{
    const g=midgame(3),{edges}=graph(g.map)
    give(g,0,[12,12,12,12,12])
    house(g,1,edges[g.ports.find(p=>p.give===W).edge].a)
    assert.equal(rate(g,0,W),4,'чужой порт не помогает')
    refuse(g,0,deal({[W]:3},{[O]:1}))
    go(g,0,deal({[W]:4},{[O]:1}))
    assert.deepEqual([g.players[0].bag[W],g.players[0].bag[O]],[8,13])
    house(g,0,edges[g.ports.find(p=>p.give===5).edge].b)
    refuse(g,0,deal({[W]:4},{[O]:1}))
    go(g,0,deal({[W]:3},{[O]:1}))
    house(g,0,edges[g.ports.find(p=>p.give===O).edge].a,true)
    assert.deepEqual([W,O,G,B,S].map(i=>rate(g,0,i)),[3,2,3,3,3])
    go(g,0,deal({[O]:2},{[W]:1}))
  })
  test('смешанный обмен',()=>{
    const g=midgame(3),{edges}=graph(g.map)
    give(g,0,[8,8,8,8,8])
    house(g,0,edges[g.ports.find(p=>p.give===W).edge].a)
    go(g,0,deal({[W]:2,[O]:4},{[G]:1,[S]:1}))
    assert.deepEqual([W,O,G,B,S].map(i=>g.players[0].bag[i]),[6,4,9,8,9])
    refuse(g,0,deal({[W]:2,[O]:4},{[G]:1}))
    refuse(g,0,deal({[W]:2,[O]:4},{[G]:3}))
    refuse(g,0,deal({[W]:3,[O]:3},{[G]:2}))
    refuse(g,0,deal({[W]:4},{[W]:2}))
    refuse(g,0,deal({[W]:4},{[W]:1,[G]:1}))
    refuse(g,0,deal({},{[G]:1}))
    refuse(g,0,deal({[W]:2},{}))
    refuse(g,0,{op:'market',give:[2,0,0,0,-1],want:cards({[G]:1})})
    refuse(g,0,{op:'market',give:'2',want:null})
    refuse(g,1,deal({[W]:4},{[G]:1}))
  })
  test('пустая стопка банка и нехватка своих карт',()=>{
    const g=midgame(3)
    give(g,1,cards({[O]:19}))
    give(g,0,cards({[W]:4}))
    refuse(g,0,deal({[W]:4},{[O]:1}))
    refuse(g,0,deal({[W]:8},{[G]:2}))
    go(g,0,deal({[W]:4},{[G]:1}))
  })
})

describe('обмен между игроками',()=>{
  const offer=(give,want)=>({op:'offer',give:cards(give),want:cards(want)})
  function market(){
    const g=midgame(4)
    give(g,0,cards({[W]:3,[B]:1}))
    give(g,1,cards({[O]:2}))
    give(g,2,cards({[O]:1,[S]:1}))
    return g
  }
  test('предложение, ответы и выбор партнёра',()=>{
    const g=market()
    go(g,0,offer({[W]:2},{[O]:1}))
    const {code}=g.offers[0]
    refuse(g,0,{op:'reply',code,yes:true})
    refuse(g,3,{op:'reply',code,yes:true},/карт/)
    refuse(g,0,{op:'deal',code,id:1})
    go(g,3,{op:'reply',code,yes:false})
    go(g,1,{op:'reply',code,yes:true})
    go(g,2,{op:'reply',code,yes:true})
    go(g,1,{op:'reply',code,yes:false})
    assert.deepEqual([g.offers[0].yes,g.offers[0].no.toSorted()],[[2],[1,3]])
    assert.equal(g.players[0].bag[W],3,'до выбора карты на месте')
    refuse(g,0,{op:'deal',code,id:1})
    refuse(g,1,{op:'deal',code,id:2})
    refuse(g,1,{op:'cancel',code})
    go(g,0,{op:'deal',code,id:2})
    assert.deepEqual([g.players[0].bag,g.players[2].bag],[cards({[W]:1,[B]:1,[O]:1}),cards({[W]:2,[S]:1})])
    assert(!g.offers.length)
    refuse(g,0,{op:'deal',code,id:2})
    refuse(g,1,{op:'reply',code,yes:true})
  })
  test('подарки, обмен на то же самое и чужие карты запрещены',()=>{
    const g=market()
    refuse(g,0,offer({[W]:1},{}))
    refuse(g,0,offer({},{[W]:1}))
    refuse(g,0,offer({[W]:2},{[W]:1}))
    refuse(g,0,offer({[W]:1,[B]:1},{[W]:1,[O]:1}))
    refuse(g,0,offer({[S]:1},{[W]:1}))
    refuse(g,0,{op:'offer',give:[1,0,0,0,0,0],want:[0,1,0,0,0]})
  })
  test('встречное предложение решает активный игрок, остальные между собой не меняются',()=>{
    const g=market()
    go(g,1,offer({[O]:1},{[W]:2}))
    const {code}=g.offers[0]
    refuse(g,2,{op:'reply',code,yes:true})
    refuse(g,2,{op:'reply',code,yes:false})
    go(g,2,offer({[S]:1},{[B]:1}))
    assert.equal(g.offers.length,2)
    go(g,0,{op:'reply',code:g.offers[1].code,yes:false})
    assert.deepEqual(g.offers.map(o=>o.from),[1],'отказ закрывает только это предложение')
    go(g,0,{op:'reply',code,yes:true})
    assert.deepEqual([g.players[0].bag,g.players[1].bag],[cards({[W]:1,[B]:1,[O]:1}),cards({[W]:2,[O]:1})])
    assert(!g.offers.length)
  })
  test('устаревшие предложения исчезают',()=>{
    const g=market(),{v,e}=ring(g,desert)
    house(g,0,v[0])
    go(g,0,offer({[W]:3},{[O]:1}))
    const old=g.offers[0].code
    go(g,0,offer({[W]:2,[B]:1},{[O]:1}))
    assert.equal(g.offers.length,1,'новое заменяет старое')
    refuse(g,1,{op:'reply',code:old,yes:true})
    go(g,1,{op:'reply',code:g.offers[0].code,yes:true})
    go(g,0,{op:'build',kind:'edge',index:e[0]})
    assert(!g.offers.length,'карты потрачены')
    go(g,0,offer({[W]:1},{[O]:2}))
    go(g,1,{op:'reply',code:g.offers[0].code,yes:true})
    dev(g,0,'knight')
    house(g,1,ring(g,0).v[0])
    go(g,0,{op:'card',card:'knight'})
    go(g,0,{op:'robber',tile:0})
    assert.deepEqual(g.offers[0]?.yes,[],'обещание без карт снимается')
    refuse(g,0,{op:'deal',code:g.offers[0].code,id:1})
    go(g,0,{op:'end'})
    assert(!g.offers.length,'с концом хода торговля закрыта')
  })
})

describe('карты развития',()=>{
  test('колода: 14 рыцарей, 5 очков, по 2 прогресса, на 5-6 игроков 34 карты',()=>{
    const count=g=>Object.fromEntries(['knight','vp','roads','plenty','monopoly'].map(t=>[t,g.deck.filter(x=>x===t).length]))
    assert.deepEqual(count(started(4)),{knight:14,vp:5,roads:2,plenty:2,monopoly:2})
    assert.deepEqual(count(started(5)),{knight:20,vp:5,roads:3,plenty:3,monopoly:3})
  })
  test('покупка: верхняя карта, не в ход покупки, пустая колода',()=>{
    const g=midgame(2)
    give(g,0,times(CARD,3))
    g.deck=['knight','knight']
    go(g,0,{op:'buy'})
    refuse(g,0,{op:'card',card:'knight'},/следующего/)
    go(g,0,{op:'buy'})
    refuse(g,0,{op:'buy'},/закончилась/)
    go(g,0,{op:'end'})
    g.mustRoll=false
    refuse(g,1,{op:'card',card:'knight'},/нет такой/)
    go(g,1,{op:'end'})
    go(g,0,{op:'card',card:'knight'})
    assert.equal(g.players[0].dev.length,1)
    go(g,0,{op:'robber',tile:0})
    refuse(g,0,{op:'card',card:'knight'},/одну карту/)
  })
  test('старую карту можно сыграть, даже если такая же куплена сейчас',()=>{
    const g=midgame(2)
    give(g,0,CARD)
    g.deck=['knight']
    dev(g,0,'knight')
    go(g,0,{op:'buy'})
    go(g,0,{op:'card',card:'knight'})
    assert.deepEqual(g.players[0].dev.map(c=>c.bought),[g.serial])
  })
  test('рыцарь до броска: грабитель, кража, без сброса, потом бросок',()=>{
    const g=midgame(3)
    dev(g,0,'knight')
    give(g,1,[9,0,0,0,0])
    house(g,1,ring(g,0).v[0])
    g.mustRoll=true
    refuse(g,1,{op:'card',card:'knight'})
    go(g,0,{op:'card',card:'knight'})
    assert(!g.discards.some(Boolean),'рыцарь не заставляет сбрасывать')
    refuse(g,0,{op:'roll'})
    go(g,0,{op:'robber',tile:0})
    assert.equal(g.players[0].bag[W],1)
    assert.equal(g.players[0].knights,1)
    assert(g.mustRoll)
    go(g,0,{op:'roll'})
  })
  test('монополия забирает всё у всех',()=>{
    const g=midgame(4)
    dev(g,0,'monopoly')
    give(g,0,cards({[S]:1}))
    give(g,1,cards({[S]:4,[W]:1}))
    give(g,2,cards({[S]:2}))
    give(g,3,cards({[O]:2}))
    for(const resource of [undefined,-1,5,'4'])refuse(g,0,{op:'card',card:'monopoly',resource})
    go(g,0,{op:'card',card:'monopoly',resource:S})
    assert.deepEqual(g.players.map(p=>p.bag[S]),[7,0,0,0])
    assert.deepEqual([g.players[1].bag[W],g.players[3].bag[O]],[1,2])
  })
  test('изобилие берёт две карты из банка, если они там есть',()=>{
    const g=midgame(3)
    dev(g,0,'plenty','plenty')
    give(g,1,cards({[O]:18}))
    for(const resources of [undefined,[W],[W,W,W],[W,5],[O,O]])refuse(g,0,{op:'card',card:'plenty',resources})
    go(g,0,{op:'card',card:'plenty',resources:[O,W]})
    assert.deepEqual(g.players[0].bag,cards({[O]:1,[W]:1}))
    g.played=false
    refuse(g,0,{op:'card',card:'plenty',resources:[W,O]})
    go(g,0,{op:'card',card:'plenty',resources:[W,W]})
  })
  test('строительство дорог: две бесплатные, до броска тоже, пока не построены, ход стоит',()=>{
    const g=midgame(3),{v,e}=ring(g,desert)
    house(g,0,v[0])
    dev(g,0,'roads')
    g.mustRoll=true
    go(g,0,{op:'card',card:'roads'})
    refuse(g,0,{op:'roll'})
    refuse(g,0,{op:'end'})
    refuse(g,1,{op:'build',kind:'edge',index:e[0]})
    refuse(g,0,{op:'build',kind:'edge',index:e[2]})
    go(g,0,{op:'build',kind:'edge',index:e[0]})
    go(g,0,{op:'build',kind:'edge',index:e[1]})
    refuse(g,0,{op:'build',kind:'edge',index:e[2]})
    assert.equal(g.roads.filter(r=>r===0).length,2)
    go(g,0,{op:'roll'})
  })
  test('строительство дорог с последней фишкой даёт одну дорогу',()=>{
    const g=midgame(2),{v,e}=ring(g,desert)
    house(g,0,v[0])
    dev(g,0,'roads')
    for(let i=0,n=0;n<14;i++)if(!graph(g.map).edges[i].tiles.includes(desert)){g.roads[i]=0;n++}
    const index=spots(g,0,'road').find(x=>x===e[0]||x===e[5])
    go(g,0,{op:'card',card:'roads'})
    go(g,0,{op:'build',kind:'edge',index})
    assert.equal(g.freeRoads,0)
    go(g,0,{op:'end'})
  })
  test('строительство дорог некуда применить: карта остаётся, ход продолжается',()=>{
    const g=midgame(2),{vertices}=graph(g.map)
    house(g,0,0)
    lay(g,1,vertices[0].edges)
    dev(g,0,'roads')
    refuse(g,0,{op:'card',card:'roads'})
    go(g,0,{op:'end'})
  })
  test('победное очко работает сразу, сыграть его нельзя',()=>{
    const g=midgame(2)
    give(g,0,CARD)
    g.deck=['vp']
    go(g,0,{op:'buy'})
    assert.equal(points(g,0),1)
    refuse(g,0,{op:'card',card:'vp'})
  })
})

describe('самая длинная дорога',()=>{
  const measure=(g,id=0)=>{refresh(g);return g.players[id].length}
  test('развилка: считается одна ветка, не сумма',()=>{
    const g=midgame(2),{v,e,out}=ring(g,desert)
    lay(g,0,e[0],e[1],e[2],out[1])
    assert.equal(measure(g),3)
    lay(g,0,out[3])
    assert.equal(measure(g),4)
    assert.equal(g.longest,null)
    lay(g,0,out[0])
    assert.equal(measure(g),5)
    assert.equal(g.longest,0)
    assert.equal(points(g,0),2)
    assert(v.length)
  })
  test('кольцо 6, кольцо с хвостом 7, два соседних кольца 11',()=>{
    const g=midgame(2),{e,out}=ring(g,desert)
    lay(g,0,e)
    assert.equal(measure(g),6)
    lay(g,0,out[0])
    assert.equal(measure(g),7)
    g.roads.fill(null)
    lay(g,0,[...new Set([...e,...ring(g,desert+1).e])])
    assert.equal(g.roads.filter(r=>r===0).length,11)
    assert.equal(measure(g),11)
  })
  test('своя постройка не рвёт дорогу, чужая рвёт, на конце не мешает',()=>{
    const g=midgame(2),{v,e}=ring(g,desert)
    lay(g,0,e.slice(0,5))
    house(g,0,v[2])
    assert.equal(measure(g),5)
    g.houses.fill(null)
    house(g,1,v[0])
    house(g,1,v[5])
    assert.equal(measure(g),5)
    g.houses.fill(null)
    house(g,1,v[2])
    assert.equal(measure(g),3)
  })
  test('титул переходит только при превышении',()=>{
    const g=midgame(2),a=ring(g,desert),b=ring(g,0)
    lay(g,0,a.e.slice(0,4))
    lay(g,1,b.e.slice(0,4))
    give(g,0,ROAD)
    give(g,1,times(ROAD,2))
    go(g,0,{op:'build',kind:'edge',index:a.e[4]})
    assert.equal(g.longest,0)
    go(g,0,{op:'end'})
    g.mustRoll=false
    go(g,1,{op:'build',kind:'edge',index:b.e[4]})
    assert.equal(g.longest,0,'при равенстве остаётся у владельца')
    go(g,1,{op:'build',kind:'edge',index:b.e[5]})
    assert.equal(g.longest,1)
    assert.deepEqual([points(g,0),points(g,1)],[0,2])
  })
  function cut(rivals){
    const g=midgame(4),{v,e,out}=ring(g,desert)
    lay(g,0,e.slice(0,5))
    refresh(g)
    assert.equal(g.longest,0)
    rivals.forEach((id,k)=>lay(g,id,ring(g,[0,18][k]).e.slice(0,5)))
    lay(g,1,out[2])
    give(g,1,HOUSE)
    g.turn=1
    go(g,1,{op:'build',kind:'vertex',index:v[2]})
    assert.equal(g.players[0].length,3)
    return g
  }
  test('чужое поселение разрывает дорогу: титул уходит следующему, никому или при ничьей в стопку',()=>{
    assert.equal(cut([]).longest,null)
    assert.equal(cut([2]).longest,2)
    assert.equal(cut([2,3]).longest,null)
  })
  test('после разрыва владелец сохраняет титул, если делит первое место',()=>{
    const g=midgame(3),{v,e,out}=ring(g,desert)
    lay(g,0,e,out[0])
    refresh(g)
    assert.equal(g.players[0].length,7)
    lay(g,2,ring(g,18).e.slice(0,5))
    // The cut ring is still one line of six, starting and ending at the rival settlement. The tail no longer fits.
    house(g,1,v[3])
    refresh(g)
    assert.equal(g.players[0].length,6)
    assert.equal(g.longest,0)
    lay(g,2,ring(g,18).e[5])
    refresh(g)
    assert.equal(g.players[2].length,6)
    assert.equal(g.longest,0)
  })
})

describe('армия и победа',()=>{
  test('самая большая армия: с трёх рыцарей, переходит при превышении',()=>{
    const g=midgame(2)
    const knight=id=>{
      dev(g,id,'knight')
      Object.assign(g,{turn:id,played:false})
      go(g,id,{op:'card',card:'knight'})
      go(g,id,{op:'robber',tile:g.robber?0:1})
      return g.army
    }
    assert.deepEqual([0,0,0,1,1,1,1].map(knight),[null,null,0,0,0,0,1])
    assert.deepEqual([points(g,0),points(g,1)],[0,2])
  })
  test('победа на десяти очках сразу в свой ход',()=>{
    const g=midgame(2)
    apart(g,4).forEach(v=>house(g,0,v,true))
    give(g,0,times(CARD,2))
    g.deck=['vp','vp']
    go(g,0,{op:'buy'})
    assert.equal(g.phase,'play')
    go(g,0,{op:'buy'})
    assert.deepEqual([g.phase,g.winner],['end',0])
    for(const op of ['roll','end','buy'])refuse(g,0,{op})
  })
  test('цель берётся из настроек',()=>{
    const g=midgame(2)
    g.settings.goal=12
    const v=apart(g,6)
    v.slice(0,4).forEach(x=>house(g,0,x,true))
    v.slice(4).forEach(x=>house(g,0,x))
    give(g,0,times(CARD,2))
    g.deck=['vp','vp']
    go(g,0,{op:'buy'})
    assert.deepEqual([points(g,0),g.phase],[11,'play'])
    go(g,0,{op:'buy'})
    assert.deepEqual([g.phase,g.winner],['end',0])
  })
  test('на чужом ходу победы нет, она наступает с началом своего',()=>{
    const g=midgame(3)
    apart(g,5).forEach(v=>house(g,1,v,true))
    give(g,0,cards({[W]:4}))
    go(g,0,{op:'market',give:cards({[W]:4}),want:cards({[O]:1})})
    assert.equal(points(g,1),10)
    assert.equal(g.phase,'play')
    go(g,0,{op:'end'})
    assert.deepEqual([g.phase,g.winner],['end',1])
  })
})

describe('время хода вышло',()=>{
  // Everything a turn can be waiting for.
  const stage=g=>JSON.stringify([g.phase,g.turn,g.serial,g.setup,g.mustRoll,g.discards,g.moveRobber,g.victims,g.freeRoads])
  const pieces=g=>JSON.stringify([g.houses,g.roads,g.deck.length])
  // Runs the clock out until the turn changes hands.
  function pass(g){
    const {serial}=g
    for(let i=0;g.phase==='play'&&g.serial===serial;i++){
      assert(i<5,'ход не заканчивается: '+stage(g))
      const before=stage(g),built=pieces(g),due=[...g.discards],hands=g.players.map(p=>total(p.bag)),{robber,turn}=g
      expire(g)
      conserved(g)
      assert.notEqual(stage(g),before,'нет продвижения')
      assert.equal(pieces(g),built,'таймер ничего не строит и не покупает')
      if(due.some(Boolean)){
        assert.deepEqual(g.players.map(p=>total(p.bag)),hands.map((n,k)=>n-due[k]))
        assert.deepEqual([g.moveRobber,g.robber,g.turn,g.serial],[true,robber,turn,serial],'только сброс')
      }
    }
  }
  function ready(){
    const g=midgame(4)
    apart(g,8).forEach((v,i)=>{house(g,i%4,v);lay(g,i%4,graph(g.map).vertices[v].edges[0])})
    g.players.forEach((_,i)=>give(g,i,[1,1,1,1,1]))
    refresh(g)
    return g
  }
  test('расстановка и сто ходов подряд на одном таймере',()=>{
    for(let n=2;n<=6;n++){
      const g=started(n,null)
      for(let k=0;k<4*n;k++){
        assert(g.setup)
        const before=stage(g)
        expire(g)
        conserved(g)
        assert.notEqual(stage(g),before)
      }
      assert.equal(g.setup,null)
      assert.equal(g.turn,g.first)
      for(let k=0;k<100;k++){
        const {turn}=g
        pass(g)
        assert.equal(g.turn,(turn+1)%n)
      }
    }
  })
  const states={
    'после броска':()=>{},
    'до броска':g=>{g.mustRoll=true},
    'сброс у нескольких':g=>{give(g,1,[2,2,2,2,2]);give(g,3,[0,4,0,0,0]);give(g,0,[4,0,0,0,0]);g.mustRoll=true;roll(g,[3,4])},
    'грабитель':g=>{g.mustRoll=true;roll(g,[3,4])},
    'рыцарь после броска':g=>{dev(g,0,'knight');go(g,0,{op:'card',card:'knight'})},
    'рыцарь до броска':g=>{dev(g,0,'knight');g.mustRoll=true;go(g,0,{op:'card',card:'knight'})},
    'выбор жертвы':g=>{g.victims=[1,2]},
    'выбор жертвы до броска':g=>{g.victims=[1,2];g.mustRoll=true},
    'бесплатные дороги':g=>{dev(g,0,'roads');go(g,0,{op:'card',card:'roads'})},
    'одна дорога из двух':g=>{dev(g,0,'roads');go(g,0,{op:'card',card:'roads'});go(g,0,{op:'build',kind:'edge',index:spots(g,0,'road')[0]})},
    'бесплатные дороги до броска':g=>{dev(g,0,'roads');g.mustRoll=true;go(g,0,{op:'card',card:'roads'})},
    'открытое предложение':g=>{go(g,0,{op:'offer',give:cards({[W]:1}),want:cards({[O]:1})});go(g,1,{op:'reply',code:g.offers[0].code,yes:true})}
  }
  for(const [name,prepare] of Object.entries(states))test(name,()=>{
    for(let k=0;k<40;k++){
      const g=ready()
      prepare(g)
      pass(g)
      assert.deepEqual([g.turn,g.mustRoll,g.freeRoads,g.offers],[1,true,0,[]])
    }
  })
  test('если следующему уже хватает очков, партия заканчивается',()=>{
    const g=midgame(2)
    apart(g,5).forEach(v=>house(g,1,v,true))
    pass(g)
    assert.deepEqual([g.phase,g.winner],['end',1])
  })
})

// Same table for an outsider: other hands, card types, hidden points and the deck order are replaced by equal amounts.
function disguise(g,id){
  const x=structuredClone(g)
  x.deck.sort().reverse()
  x.players.forEach((p,i)=>{
    if(i===id)return
    p.bag=[0,0,0,0,total(p.bag)]
    p.dev=p.dev.map(()=>({type:'plenty',bought:0}))
    p.vp=0
    p.key='другой'
  })
  x.invite='другое'
  return x
}
describe('что видно игроку',()=>{
  test('чужие карты, ключи, приглашение и колода не попадают в вид',()=>{
    const g=midgame(4)
    g.players.forEach((p,i)=>{give(g,i,[i,1,2,0,3]);dev(g,i,'knight','vp')})
    house(g,1,ring(g,0).v[0])
    g.moveRobber=true
    go(g,0,{op:'robber',tile:0})
    for(let id=-1;id<4;id++){
      const seen=view(g,id),raw=JSON.stringify(seen)
      for(const p of g.players)assert(!raw.includes(p.key))
      assert(!raw.includes(g.invite))
      assert.equal(seen.deck,g.deck.length)
      seen.players.forEach((p,i)=>{
        assert.equal(p.cards,total(g.players[i].bag))
        assert.equal(p.devs,2)
        assert.equal('key' in p,false)
        for(const secret of ['bag','dev','vp'])assert.equal(secret in p,i===id,secret)
      })
      assert.equal(seen.stolen.type,id===0||id===1?g.stolen.type:null)
      if(id!==0&&id!==1)assert.deepEqual(view(disguise(g,id),id),seen)
    }
    for(let i=0;i<4;i++)assert.equal(view(g,i).log[0].text,g.players[0].name+' крадёт {'+g.stolen.type+':1} у игрока '+g.players[1].name)
  })
  test('журнал не раскрывает купленную карту',()=>{
    const g=midgame(2)
    give(g,0,CARD)
    g.deck=['monopoly']
    go(g,0,{op:'buy'})
    assert.equal(g.log[0].text,g.players[0].name+' гэмблит')
    assert.doesNotMatch(JSON.stringify(view(g,1)),/monopoly|Монополия/)
  })
  test('в конце партии видны очки, но не карты в руках',()=>{
    const g=midgame(2)
    apart(g,5).forEach(v=>house(g,0,v,true))
    dev(g,1,'vp')
    refresh(g)
    const seen=view(g,0)
    assert.equal(seen.phase,'end')
    assert.equal(seen.players[1].vp,1)
    assert.equal('bag' in seen.players[1],false)
  })
})

describe('боты',()=>{
  // Player 0 is a person in the middle of a turn, the rest are bots with a settlement each.
  function table(bag){
    const g=midgame(3)
    g.players[1].bot=true
    apart(g,3,v=>graph(g.map).vertices[v].tiles.length<3||!inland(g,v)||graph(g.map).vertices[v].tiles.includes(desert)).forEach((v,i)=>{house(g,i,v);lay(g,i,graph(g.map).vertices[v].edges[0])})
    give(g,1,bag)
    give(g,0,[3,3,3,3,3])
    return g
  }
  const need=cards({[O]:2,[G]:2,[S]:3}),good={op:'offer',give:cards({[O]:1}),want:cards({[S]:1})}
  test('вне хода и без предложений боту делать нечего',()=>{
    const g=table(need)
    assert.equal(botPending(g),false)
    assert.equal(botStep(g),false)
    assert.equal(botPending(room('Я')),false)
    assert.equal(botStep(room('Я')),false)
    g.phase='end'
    assert.equal(botPending(g),false)
  })
  test('отвечает на предложение ровно один раз: на выгодное да, на вредное нет',()=>{
    for(const [offer,yes] of [[good,true],[{op:'offer',give:cards({[S]:1}),want:cards({[O]:1})},false],[{op:'offer',give:cards({[O]:1}),want:cards({[S]:3})},false],[{op:'offer',give:cards({[S]:1}),want:cards({[B]:1})},false]]){
      const g=table(need)
      go(g,0,offer)
      assert.equal(botPending(g),true)
      assert.equal(botStep(g),true)
      assert.deepEqual([g.offers[0].yes,g.offers[0].no],yes?[[1],[]]:[[],[1]])
      assert.equal(botPending(g),false)
      assert.equal(botStep(g),false)
      if(yes)go(g,0,{op:'deal',code:g.offers[0].code,id:1})
    }
  })
  test('не помогает тому, кому до победы осталось два видимых очка',()=>{
    for(const [goal,yes] of [[10,false],[11,true]]){
      const g=table(need)
      g.settings.goal=goal
      g.players[0].knights=3
      g.army=0
      apart(g,8,v=>g.houses[v]||graph(g.map).vertices[v].edges.some(e=>g.houses[far(g,e,v)])).slice(0,5).forEach(v=>house(g,0,v))
      assert.equal(points(g,0),8)
      go(g,0,good)
      botStep(g)
      assert.deepEqual([g.offers[0].yes,g.offers[0].no],yes?[[1],[]]:[[],[1]])
    }
  })
  test('в свой ход сначала отвечает на встречное предложение',()=>{
    for(const [op,done] of [[good,true],[{op:'offer',give:cards({[B]:1}),want:cards({[O]:2})},false]]){
      const g=table(need)
      g.turn=1
      go(g,0,op)
      const before=[...g.players[1].bag]
      assert.equal(botMove(g).op.op,'reply')
      botStep(g)
      assert.equal(g.offers.length,0)
      assert.equal(g.turn,1)
      assert.equal(!done,JSON.stringify(before)===JSON.stringify(g.players[1].bag))
      for(let i=0;g.turn===1;i++){assert(i<30&&botStep(g));conserved(g)}
      assert.equal(botPending(g),false,'дальше ход человека')
    }
  })
  test('сбрасывает за себя и ждёт человека',()=>{
    const g=table([2,2,2,2,1])
    g.mustRoll=true
    roll(g,[3,4])
    assert.deepEqual(g.discards,[7,4,0])
    assert(botStep(g))
    conserved(g)
    assert.deepEqual(g.discards,[7,0,0])
    assert.equal(botPending(g),false)
  })
  test('снимает грабителя рыцарем до броска и не ставит его к себе',()=>{
    const g=table([0,0,0,0,0])
    dev(g,1,'knight')
    Object.assign(g,{turn:1,mustRoll:true})
    g.robber=graph(g.map).vertices[g.houses.findIndex(h=>h?.owner===1)].tiles[0]
    assert.deepEqual(botMove(g),{id:1,op:{op:'card',card:'knight'}})
    botStep(g)
    botStep(g)
    assert(!corners(g,g.robber).some(v=>g.houses[v]?.owner===1))
    assert(corners(g,g.robber).some(v=>g.houses[v]))
  })
  test('отключившегося человека ведёт так же, а вернувшегося не трогает',()=>{
    const g=table(need)
    g.mustRoll=true
    assert.equal(botPending(g),false)
    g.players[0].auto=true
    assert.equal(botPending(g),true)
    botStep(g)
    assert.equal(g.mustRoll,false)
    g.players[0].auto=false
    if(!g.discards[1])assert.equal(botPending(g),false)
  })
})
function times(a,k){return a.map(n=>n*k)}

test('автоматическая большая карта уменьшается, когда за столом снова четверо, выбранная остаётся',()=>{
  for(const chosen of [false,true]){
    const g=room('Аня')
    for(let k=0;k<4;k++)act(g,0,{op:'bot'})
    assert.equal(g.map.length,37)
    if(chosen)act(g,0,{op:'random',shape:'land',size:4})
    act(g,0,{op:'remove',id:4})
    assert.equal(g.map.length,chosen?61:19)
  }
})

test('случайная карта: пары и редкие тройки одинаковых участков, без больших полей',()=>{
  const near=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r))===1
  const seen=new Set(),sizes=[0,0,0,0]
  for(const radius of [2,3])for(let k=0;k<60;k++){
    const {map}=defaultBoard(islands(radius)),done=new Set()
    seen.add(map.map(t=>t.type+':'+t.number).join())
    map.forEach((a,i)=>map.slice(i+1).forEach(b=>{
      if(!near(a,b))return
      assert(![a,b].every(t=>t.number===6||t.number===8))
      assert.notEqual(a.number,b.number)
    }))
    for(const t of map){
      if(done.has(t))continue
      const field=[t]
      done.add(t)
      for(const a of field)for(const b of map)if(b.type===t.type&&near(a,b)&&!done.has(b)){done.add(b);field.push(b)}
      assert(field.length<=3,'поле из '+field.length)
      sizes[field.length]++
    }
    for(let type=0;type<5;type++){const n=map.filter(t=>t.type===type).map(t=>t.number);assert.equal(n.length,new Set(n).size)}
  }
  assert.equal(seen.size,120)
  assert(sizes[2]>150&&sizes[3]>30,'карты слишком ровные: '+sizes)
})

/* Expansions */
const ready=(settings,n=3)=>{
  const g=room('Аня')
  for(let i=1;i<n;i++)join(g,'Игрок '+i)
  for(const [name,value] of Object.entries(settings))act(g,0,{op:'settings',name,value})
  act(g,0,{op:'start'})
  return g
}
test('Рандомный спавн оставляет выбор дорог и второго поселения игроку',()=>{
  let g=ready({randomSpawn:1,river:1})
  const order=[]
  for(let i=0;i<3;i++){
    const {site}=g.setup
    order.push(g.turn)
    assert.equal(g.houses[site].owner,g.turn)
    assert.equal(g.houses.filter(Boolean).length,i+1)
    assert(!graph(g.map).vertices[site].tiles.some(t=>river(g).includes(t)))
    assert.equal(total(g.players[g.turn].bag),0)
    g=JSON.parse(JSON.stringify(g))
    go(g,g.turn,{op:'build',kind:'edge',index:spots(g,g.turn,'road')[0]})
  }
  for(const id of order.reverse()){
    assert.equal(g.turn,id)
    assert.equal(g.setup.site,null)
    const index=spots(g,id,'house')[0]
    go(g,id,{op:'build',kind:'vertex',index})
    assert.equal(total(g.players[id].bag),graph(g.map).vertices[index].tiles.filter(t=>g.map[t].type<5).length)
    go(g,id,{op:'build',kind:'edge',index:spots(g,id,'road')[0]})
  }
  assert.equal(g.setup,null)
  assert.equal(g.turn,g.first)
})
const settled=g=>{while(g.setup)act(g,g.turn,{op:'build',kind:g.setup.site===null?'vertex':'edge',index:spots(g,g.turn,g.setup.site===null?'house':'road')[0]})}
test('джунгли: находки по числу, грабитель их закрывает, ими платят за гэмблу',()=>{
  const g=ready({jungle:1}),{tile,number}=jungle(g),{vertices}=graph(g.map)
  assert.equal(g.map[tile].type,5)
  assert(number!==7&&!g.map.some((t,i)=>i!==tile&&t.number===number&&graph(g.map).edges.some(e=>e.tiles.includes(i)&&e.tiles.includes(tile))))
  settled(g)
  g.houses.fill(null)
  const [a,b]=vertices.flatMap((v,i)=>v.tiles.includes(tile)?[i]:[]).filter((_,i)=>i===0||i===2)
  g.houses[a]={owner:0,city:false};g.houses[b]={owner:1,city:true}
  const dice=[Math.max(1,number-6),number-Math.max(1,number-6)]
  g.robber=tile
  assert.equal(myNumbers(g,1).find(x=>x.sum===number).finds,0)
  roll(g,dice)
  assert.deepEqual(g.players.map(p=>p.finds),[0,0,0])
  g.robber=(tile+1)%19;g.mustRoll=true;roll(g,dice)
  assert.deepEqual(g.players.map(p=>p.finds),[1,2,0])
  g.turn=1;g.players[1].bag=[0,1,0,0,0]
  refuse(g,1,{op:'buy'})
  refuse(g,1,{op:'buy',use:[2]})
  refuse(g,1,{op:'buy',use:[2,2]})
  refuse(g,1,{op:'buy',use:[0,2]})
  refuse(g,1,{op:'buy',use:[1,2,4]})
  act(g,1,{op:'buy',use:[2,4]})
  assert.equal(g.players[1].finds,0)
  assert.deepEqual(g.players[1].bag,[0,0,0,0,0])
  assert.equal(g.players[1].dev.length,1)
})
test('большая река: русло есть, берега закрыты на старте, прииск даёт очко',()=>{
  for(let k=0;k<20;k++){
    const g=ready({river:1},k%2?5:3),path=river(g),{vertices}=graph(g.map)
    assert.deepEqual(path.map(i=>g.map[i].type),[1,0,5])
    assert(spots(g,g.turn,'house').every(v=>!vertices[v].tiles.some(t=>path.includes(t))))
    settled(g)
    const before=points(g,0),v=vertices.findIndex((p,i)=>p.tiles.includes(path[2])&&!g.houses[i])
    g.houses[v]={owner:0,city:false}
    assert.equal(points(g,0),before+2)
  }
  const g=room('Аня')
  act(g,0,{op:'settings',name:'jungle',value:1})
  act(g,0,{op:'settings',name:'river',value:1})
  assert.equal(g.settings.jungle,0)
  act(g,0,{op:'settings',name:'jungle',value:1})
  assert.equal(g.settings.river,0)
  act(g,0,{op:'settings',name:'river',value:1})
  let flat=islands(2)
  while(riverPath(flat))flat=islands(2)
  const board=defaultBoard(flat)
  act(g,0,{op:'load',text:writeMap({title:'Т',description:'о',map:board.map,ports:board.ports})})
  assert.equal(g.settings.river,0)
  refuse(g,0,{op:'settings',name:'river',value:1})
})
test('хозяин гавани: три очка портов, титул переходит только при превышении',()=>{
  const g=ready({harbor:1}),{edges}=graph(g.map)
  settled(g)
  g.houses.fill(null)
  const at=g.ports.map(p=>edges[p.edge].a)
  g.houses[at[0]]={owner:0,city:true};refresh(g)
  assert.equal(g.harbor,null)
  g.houses[at[1]]={owner:0,city:false};refresh(g)
  assert.equal(g.harbor,0)
  assert.equal(points(g,0),5)
  g.houses[at[2]]={owner:1,city:true};g.houses[at[3]]={owner:1,city:false};refresh(g)
  assert.equal(g.harbor,0)
  g.houses[at[3]].city=true;refresh(g)
  assert.equal(g.harbor,1)
  assert.equal(points(g,0),3)
})
test('добрый грабитель не встаёт к тем, у кого два открытых очка',()=>{
  const g=ready({friendly:1}),{vertices}=graph(g.map)
  settled(g)
  g.houses.fill(null)
  g.houses[0]={owner:1,city:false}
  Object.assign(g,{turn:0,mustRoll:false,moveRobber:true})
  g.players[1].vp=3
  const tile=vertices[0].tiles[0]
  g.robber=g.map.findIndex((_,i)=>i!==tile)
  refuse(g,0,{op:'robber',tile})
  g.houses[10]={owner:1,city:true}
  act(g,0,{op:'robber',tile})
  assert.equal(g.robber,tile)
})

test('вода: ни ресурса, ни грабителя, строить только на берегу, порты у моря',()=>{
  const text='Т\nо\nF09 S04 P10\nC05 M08 F03 S11\nP06 M02 W00 C09 P04\nS10 W F06 M05\nC08 P03 D00'
  const board=parseMap(text),{vertices,edges,coast,coasts}=geo(board.map)
  assert.equal(board.map.filter(t=>t.type===6&&t.number===null).length,2)
  assert.equal(coasts.length,2)
  assert(vertices.every(v=>v.tiles.length)&&edges.every(e=>e.tiles.length))
  assert.equal(coast.length,30)
  assert(board.ports.every(p=>edges[p.edge].sea))
  assert.deepEqual(parseMap(writeMap(board)),board)
  const g=ready({})
  settled(g)
  const wet=board.map.findIndex(t=>t.type===6)
  Object.assign(g,{map:board.map,robber:board.map.findIndex(t=>t.type===5),turn:0,mustRoll:false,moveRobber:true})
  refuse(g,0,{op:'robber',tile:wet})
  assert.throws(()=>parseMap('Т\nо\nF W W\nW W W W\nW W D W W\nW W W W\nW W W'),/воды/)
  const bare=defaultBoard(parseMap('Т\nо\nF S P\nC M F S\nP M W C P\nS W F M\nC P D').map)
  assert(bare.map.every(t=>t.type>=5?t.number===null:t.number>1))
})

test('пауза: ставит и снимает любой, остальное ждёт',()=>{
  const g=ready({})
  settled(g)
  const id=g.turn,other=(id+1)%3
  act(g,other,{op:'pause',on:true})
  assert.equal(g.paused,other)
  refuse(g,id,{op:'roll'})
  refuse(g,id,{op:'end'})
  act(g,(id+2)%3,{op:'pause',on:false})
  assert.equal(g.paused,null)
  act(g,id,{op:'roll'})
  act(g,other,{op:'pause',on:true})
  act(g,0,{op:'again'})
  assert.equal(g.paused,null)
})
test('не бросил вовремя: кубики бросаются сами, ход остаётся за игроком',()=>{
  const g=ready({})
  settled(g)
  const {turn,serial}=g
  expire(g)
  assert.equal(g.mustRoll,false)
  assert.deepEqual([g.turn,g.serial],[turn,serial])
})

test('порты не накладываются друг на друга ни на одной карте',()=>{
  const maps=fs.readdirSync('maps').filter(f=>f.endsWith('.kal')).map(f=>parseMap(fs.readFileSync('maps/'+f,'utf8')))
  for(const {map,ports} of [...maps,...[2,3,4,5].flatMap(n=>['land','lake','isles'].map(shape=>defaultBoard(islands(n,n%2>0,shape))))]){
    const {edges,vertices}=geo(map),at=ports.map(({edge})=>{const p=vertices[edges[edge].a],q=vertices[edges[edge].b];return [(p.x+q.x)/2+(q.y-p.y)*.78,(p.y+q.y)/2+(p.x-q.x)*.78]})
    at.forEach(([x,y],i)=>at.slice(0,i).forEach(([u,v])=>assert(Math.hypot(x-u,y-v)>=44)))
  }
})

test('острова, озёра и архипелаги всех размеров',()=>{
  const near=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r))===1
  for(const radius of [2,3,4,5])for(const shape of ['land','lake','isles'])for(let k=0;k<6;k++){
    const board=defaultBoard(islands(radius,k%2>0,shape)),{map}=board,where=shape+' '+radius
    const dry=map.filter(t=>t.type!==6),done=new Set()
    assert.equal(map.length,3*radius*(radius+1)+1)
    assert.equal(map.filter(t=>t.type===5).length,1)
    if(k%2)assert(riverPath(map),where)
    let parts=0
    for(const same of [()=>true,(a,b)=>a.type===b.type]){
      done.clear()
      for(const t of dry){
        if(done.has(t))continue
        const field=[t]
        done.add(t)
        for(const a of field)for(const b of dry)if(same(a,b)&&near(a,b)&&!done.has(b)){done.add(b);field.push(b)}
        if(same.length)assert(field.length<=3,where+': поле из '+field.length)
        else parts++
      }
    }
    assert.equal(parts,shape==='isles'?radius:1,where)
    assert.equal(geo(map).coasts.length,shape==='land'?1:shape==='lake'?2:radius,where)
    for(const a of dry)for(const b of dry)if(near(a,b))assert(![a,b].every(t=>t.number===6||t.number===8),where)
    assert.deepEqual(parseMap(writeMap({title:'Т',description:'о',map,ports:board.ports})).map,map)
  }
})
test('выбор карты: тип отдельно от размера, без выбора размер подходит всем',()=>{
  const g=room('Аня'),pick=b=>act(g,0,{op:'random',...b}),size=()=>g.map.length
  pick({shape:'isles'})
  assert.deepEqual([g.shape,size(),g.custom],['isles',37,false])
  pick({shape:'isles',size:5})
  assert.deepEqual([size(),g.custom],[91,'size'])
  pick({shape:'lake'})
  assert.deepEqual([g.shape,size()],['lake',91])
  pick({shape:'lake',size:2})
  assert.deepEqual([size(),g.custom],[19,false])
  for(const b of [{},{shape:'moon'},{shape:'toString'},{shape:'land',size:6},{shape:'land',size:'3'}])refuse(g,0,{op:'random',...b})
  pick({shape:'isles'})
  for(let k=0;k<5;k++){act(g,0,{op:'bot'});assert(capacity(g)>=g.players.length)}
  act(g,0,{op:'load',text:'Т\nо\nW W W\nW F S W\nW C D P W\nW M F W\nW W W'})
  assert.equal(capacity(g),3)
  refuse(g,0,{op:'start'})
  pick({shape:'isles',size:4})
  act(g,0,{op:'start'})
})

test('Статистика сумм переживает очистку журнала и сбрасывается в лобби',()=>{
  const g=midgame(2)
  for(let i=0;i<90;i++){
    g.mustRoll=true
    roll(g,[1,1])
  }
  g.mustRoll=true
  roll(g,[6,6])
  g.mustRoll=true
  roll(g,[3,4])
  assert.deepEqual(view(g,1).rollCounts,[90,0,0,0,0,1,0,0,0,0,1])
  g.phase='end'
  act(g,0,{op:'again'})
  assert.deepEqual(g.rollCounts,Array(11).fill(0))
})

test('В старой партии учитываются известные броски и каждый новый ровно один раз',()=>{
  const g=midgame(2)
  delete g.rollCounts
  g.rollId=67
  g.log=[{id:0,text:'И0 выбрасывает 10'},{id:1,text:'И1 выбрасывает 7'}]
  g.mustRoll=true
  roll(g,[4,6])
  assert.deepEqual(g.rollCounts,[0,0,0,0,0,1,0,0,2,0,0])
  assert.equal(g.rollId,68)
})
