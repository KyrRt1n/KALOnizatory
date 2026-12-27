import {test} from 'node:test'
import assert from 'node:assert/strict'
import {room,act} from '../game.mjs'
import {total} from '../util.mjs'
import {points,graph,piecesLeft,supply,spots} from '../public/rules.mjs'
import {botStep,botPending,botMove} from '../bots.mjs'

function botGame(n,settings={}){
  const g=room('Я')
  g.players[0].auto=true
  for(let i=1;i<n;i++)act(g,0,{op:'bot'})
  for(const [name,value] of Object.entries(settings))act(g,0,{op:'settings',name,value})
  act(g,0,{op:'start'})
  return g
}
function conserved(g){
  for(let i=0;i<5;i++){
    assert(g.bank[i]>=0&&g.players.every(p=>p.bag[i]>=0))
    assert.equal(g.bank[i]+g.players.reduce((n,p)=>n+p.bag[i],0),supply(g.players.length))
  }
}
function finished(g){
  const {vertices,edges}=graph(g.map)
  assert.equal(g.phase,'end')
  assert.equal(g.winner,g.turn)
  assert(points(g,g.winner)>=g.settings.goal)
  assert.equal(botPending(g),false)
  assert(g.players.every((_,id)=>Object.values(piecesLeft(g,id)).every(left=>left>=0)))
  for(const {a,b} of edges)assert(!g.houses[a]||!g.houses[b],'правило расстояния')
  assert.equal(vertices.length,g.houses.length)
}
// No gambling cards, no sites and no cities left for anyone: nobody can score any more, whoever plays.
function exhausted(g){
  const free={mustRoll:false,discards:[],moveRobber:false,victims:[],freeRoads:0}
  return !g.deck.length&&g.players.every((_,turn)=>['house','city'].every(type=>!spots({...g,...free,turn},turn,type).length))
}
// Half of the games go through the bare decision, so a refused idea fails here instead of being papered over.
function play(g,bare){
  const limit=300*g.players.length+1000
  let steps=0
  for(;g.phase==='play';steps++){
    if(steps>=limit){
      assert(g.settings.goal>10&&exhausted(g),'партия затянулась')
      return steps
    }
    assert(botPending(g))
    if(bare){const move=botMove(g);act(g,move.id,move.op)}
    else assert.equal(botStep(g),true)
    conserved(g)
  }
  finished(g)
  return steps
}

for(let n=2;n<=6;n++)test(n+' ботов: 40 партий до победы',t=>{
  const rounds=[],steps=[]
  for(let k=0;k<40;k++){
    const g=botGame(n)
    steps.push(play(g,k%2))
    rounds.push(g.round)
  }
  const mean=a=>(total(a)/a.length).toFixed(1)
  t.diagnostic(`${n} игроков: кругов ${mean(rounds)} (${Math.min(...rounds)}-${Math.max(...rounds)}), шагов ${mean(steps)} (макс ${Math.max(...steps)})`)
})
// With a high goal a full table can run out of sites and cards before anyone wins. Only that excuses an unfinished game.
test('другие настройки: короткая и длинная партия, маленькая и большая рука',()=>{
  for(const settings of [{goal:5,hand:5},{goal:12,hand:5},{goal:12,hand:20}])for(let k=0;k<4;k++)play(botGame(4,settings),k%2)
})

// The same table to someone else: other hands, card types, hidden points and the deck order are replaced by equal amounts.
function disguise(g,id){
  const x=structuredClone(g)
  x.deck.sort().reverse()
  x.players.forEach((p,i)=>{
    if(i===id)return
    p.bag=[0,0,0,0,total(p.bag)]
    p.dev=p.dev.map(()=>({type:'plenty',bought:0}))
    p.vp=0
  })
  return x
}
test('решения не зависят от того, чего бот не видит',()=>{
  for(let k=0;k<3;k++){
    const g=botGame(4)
    while(g.phase==='play'){
      const move=botMove(g)
      assert.deepEqual(botMove(disguise(g,move.id)),move)
      act(g,move.id,move.op)
    }
  }
})
test('партия переживает сохранение после каждого шага',()=>{
  let g=botGame(3)
  while(g.phase==='play'){
    g=JSON.parse(JSON.stringify(g))
    assert(botStep(g))
    conserved(g)
  }
  finished(g)
})

for(const settings of [{randomSpawn:1,river:1},{jungle:1,harbor:1},{river:1,friendly:1},{river:1,harbor:1,friendly:1},{jungle:1,friendly:1}])test('дополнения '+Object.keys(settings).join(', ')+': партии доигрываются',()=>{
  for(let k=0;k<12;k++)play(botGame(2+k%5,settings),k%2)
})

for(const shape of ['lake','isles','land'])test('карта '+shape+' разных размеров: партии доигрываются',()=>{
  for(const [n,size] of [[2],[4],[6],[3,4],[6,5]])for(let k=0;k<2;k++){
    const g=room('Я')
    g.players[0].auto=true
    for(let i=1;i<n;i++)act(g,0,{op:'bot'})
    act(g,0,{op:'random',shape,size})
    act(g,0,{op:'start'})
    play(g,k%2)
  }
})
