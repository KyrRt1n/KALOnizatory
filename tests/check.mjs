import assert from 'node:assert/strict'
import {room,act,botStep} from '../game.mjs'
import {points,goal,build,rate} from '../public/rules.mjs'
import {run} from '../server.mjs'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {parseMap,geo} from '../public/geo.mjs'

const text=fs.readFileSync(new URL('../Карта.txt',import.meta.url),'utf8')
const board=parseMap(text)
const {vertices,edges,coast}=geo(board.map)
assert.deepEqual([vertices.length,edges.length,coast.length],[96,132,42])
assert.equal(new Set(coast).size,42)
assert(coast.every((e,i)=>edges[e].b===edges[coast[(i+1)%42]].a))
assert.equal(new Set(board.ports.map(p=>p.edge)).size,12)
assert(board.ports.every(p=>coast.includes(p.edge)))
assert.deepEqual(parseMap('\uFEFF'+text.split('Порты:')[0]).ports,board.ports)
for(const bad of [null,'',text.replace('W','Ж'),text.replace('W',''),text+'W'])assert.throws(()=>parseMap(bad))

const trio=room('Я')
for(let n=0;n<2;n++)act(trio,0,{op:'bot'})
act(trio,0,{op:'start'})
for(const id of [0,1,2,2,1,0]){
 assert.equal(trio.turn,id)
 botStep(trio)
 const site=trio.setup.site
 const expected=[0,0,0,0,0]
 if(trio.setup.step>=3)for(const i of vertices[site].tiles)expected[trio.map[i].type]++
 assert.deepEqual(trio.players[id].bag,expected)
 botStep(trio)
 assert(vertices[site].edges.some(i=>trio.roads[i]===id))
}
assert.equal(trio.turn,0)
const sample=room('Я')
act(sample,0,{op:'load',text})
act(sample,0,{op:'bot'})
act(sample,0,{op:'start'})
let turns=[]
while(sample.setup){
 if(sample.setup.site===null)turns.push(sample.turn)
 botStep(sample)
}
assert.deepEqual(turns,[0,1,1,0])
assert.equal(sample.houses.filter(Boolean).length,4)
assert.equal(sample.roads.filter(x=>x!==null).length,4)
assert.throws(()=>act(sample,0,{op:'end'}))
assert.throws(()=>act(sample,1,{op:'roll'}))
const previous=sample.players.map(p=>p.bag.slice())
act(sample,0,{op:'roll'})
assert.throws(()=>act(sample,0,{op:'roll'}))
sample.houses.forEach((h,v)=>{
 if(h)for(const i of vertices[v].tiles){
   const t=sample.map[i]
   previous[h.owner][t.type]+=sample.dice.filter(n=>n===t.number).length
 }
})
assert.deepEqual(previous,sample.players.map(p=>p.bag))
sample.players[0].bag=[10,10,10,10,10]
for(const {edge,give} of sample.ports){
  const g=structuredClone(sample)
  g.houses.fill(null)
  assert.equal(rate(g,0,0),4)
  g.houses[edges[edge].a]={owner:0,light:false}
  const resource=give===5?0:give
  const price=give===5?3:2
  assert.equal(rate(g,0,resource),price)
  assert.equal(rate(g,1,resource),4)
  const before=g.players[0].bag[resource]
  act(g,0,{op:'market',give:resource,want:(resource+1)%5})
  assert.equal(g.players[0].bag[resource],before-price)
}
console.log('Карта, дороги, дома, обменники, завершение хода — OK')
for(let n=2;n<=6;n++){
 for(let attempt=0;attempt<50;attempt++){
  const g=room('Я')
  for(let i=1;i<n;i++)act(g,0,{op:'bot'})
  act(g,0,{op:'start'})
  assert.throws(()=>act(g,1,{op:'end'}))
  for(let i=0;i<500 && g.phase==='play';i++){
    botStep(g)
    assert(g.players.every(p=>p.bag.every(q=>q>=0)))
  }
  assert.equal(g.phase,'end')
  assert(points(g,g.turn)>=goal)
 }
}
console.log('250 партий до победы')
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'mayaki-'))
let app=await run({dir,port:0,testing:true})
try{
 const post=async(host,op,params={},expected=200)=>{
   const origin=host?app.hostURL:app.guestURL
   const r=await fetch(origin+'/api',{method:'POST',headers:{'content-type':'application/json',origin},body:JSON.stringify({op,...params})})
   const d=await r.json()
   assert.equal(r.status,expected,op+' '+d.error)
   return d
 }
 let s=await post(true,'poll')
 s=await post(true,'create',{name:'Ведущий',version:s.version})
 assert.equal(await (await fetch(app.hostURL+'/example.txt')).text(),text)
 await post(true,'load',{text:'bad',version:s.version},400)
 s=await post(true,'load',{text,version:s.version})
 assert.deepEqual(s.game.map,board.map)
 assert.equal(s.game.description,board.description)
 const invite=JSON.parse(fs.readFileSync(path.join(dir,'table-v4.json'))).invite
 await post(false,'join',{name:'Чужой',invite:'abc'},400)
 const a=await post(false,'join',{name:'Гость',invite})
 const key=a.key
 assert(!a.game.players[0].key && !a.game.players[0].bag && !a.game.invite)
 await post(false,'load',{text,invite,key,version:a.version},400)
 await post(false,'start',{invite,key,version:a.version},400)
 await post(false,'reset',{invite,key,version:a.version},400)
 s=await post(true,'start',{version:a.version})
 await post(false,'end',{invite,key,version:s.version},400)
 const order=[]
 while(s.game.setup){
   const g=s.game,id=g.turn,kind=g.setup.site===null?'vertex':'edge'
   if(kind==='vertex')order.push(id)
   const index=(kind==='vertex'?vertices:edges).findIndex((_,i)=>build(g,id,kind,i))
   s=await post(!id,'build',{kind,index,version:s.version,...(id?{invite,key}:{})})
 }
 assert.deepEqual(order,[0,1,1,0])
 s=await post(true,"roll",{version:s.version})
 const give=s.game.players[0].bag.findIndex(x=>x>0)
 const guest=await post(false,'poll',{invite,key})
 const want=guest.game.players[1].bag.findIndex((x,i)=>x>0&&i!==give)
 if(want>=0){
 s=await post(true,'offer',{give,want,version:s.version})
 s=await post(false,'accept',{version:s.version,invite,key,code:s.game.offer.code})
 }
 s=await post(true,'end',{version:s.version})
 const z=await post(false,'poll',{invite,key})
 assert.equal((await fetch(app.guestURL+'/saves/table-v4.json')).status,404)
 app.close()
 app=await run({dir,port:0,testing:true})
 const back=await post(false,'poll',{invite,key})
 z.game.players[0].online=false
 assert.deepEqual(back.game,z.game)
 console.log('Гости, права ведущего, обмен, сохранение и возврат — OK')
}finally{
 app.close()
 const saved=path.join(dir,'table-v4.json')
 if(fs.existsSync(saved)) fs.unlinkSync(saved)
 fs.rmdirSync(dir)
}
