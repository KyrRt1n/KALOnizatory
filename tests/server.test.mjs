import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import {run} from '../server.mjs'
import {spots} from '../public/rules.mjs'

async function table(t,options={}){
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kalo-'))
  const box={app:await run({dir,maps:path.join(dir,'maps'),port:0,testing:true,...options}),dir}
  t.after(()=>{box.app.close();fs.rmSync(dir,{recursive:true,force:true})})
  box.post=async(host,body,status=200,headers={})=>{
    const origin=host?box.app.hostURL:box.app.guestURL
    const r=await fetch(origin+'/api',{method:'POST',headers:{'content-type':'application/json',origin,...headers},body:typeof body==='string'?body:JSON.stringify(body)})
    const data=await r.json()
    assert.equal(r.status,status,JSON.stringify(body)+' → '+data.error)
    return data
  }
  box.invite=()=>JSON.parse(fs.readFileSync(box.app.file,'utf8')).invite
  return box
}

test('host and guests play the setup, a restart keeps the table',async t=>{
  const box=await table(t),{post}=box
  await post(true,{op:'create',name:'Ведущий'})
  const invite=box.invite()
  const a=await post(false,{op:'join',name:'Гость',invite}),b=await post(false,{op:'join',name:'Второй',invite})
  assert.deepEqual([a.id,b.id],[1,2])
  assert.notEqual(a.key,b.key)
  let s=await post(true,{op:'start'})
  const as=[{host:true},{host:false,key:a.key},{host:false,key:b.key}]
  while(s.game.setup){
    const g=s.game,kind=g.setup.site===null?'vertex':'edge',who=as[g.turn]
    s=await post(who.host,{op:'build',kind,index:spots(g,g.turn,kind==='edge'?'road':'house')[0],invite,key:who.key})
  }
  assert.equal(s.game.houses.filter(Boolean).length,6)
  const active=as[s.game.turn],idle=as[(s.game.turn+1)%3]
  await post(idle.host,{op:'roll',invite,key:idle.key},400)
  s=await post(active.host,{op:'roll',invite,key:active.key})
  assert.equal(s.game.dice.length,2)
  const before=await post(false,{op:'poll',invite,key:a.key})
  box.app.close()
  box.app=await run({dir:box.dir,port:0,testing:true})
  const after=await post(false,{op:'poll',invite,key:a.key})
  for(const g of [before.game,after.game])g.players.forEach(p=>delete p.online)
  assert.deepEqual(after.game,before.game)
  assert(!('rollHistory' in after.game))
  await post(true,{op:'again'})
  const folder=path.join(box.dir,'dice')
  const [file]=fs.readdirSync(folder)
  const archive=JSON.parse(fs.readFileSync(path.join(folder,file),'utf8'))
  assert.equal(archive.complete,true)
  assert.equal(archive.total,1)
  assert.equal(archive.rolls[0].player,s.game.turn)
  assert.deepEqual(archive.rolls[0].dice,s.game.dice)
  assert.equal(archive.sums[s.game.dice[0]+s.game.dice[1]],1)
  await post(true,{op:'start'})
  assert.equal(fs.readdirSync(folder).length,2)
})

test('guests never receive secrets and cannot use host actions',async t=>{
  const {post,invite,app}=await table(t)
  await post(true,{op:'create',name:'Ведущий'})
  const code=invite(),a=await post(false,{op:'join',name:'Гость',invite:code})
  for(const op of ['start','bot','online','reset','random','auto','open','save','settings'])await post(false,{op,id:1,invite:code,key:a.key},400)
  await post(false,{op:'create',name:'Я',invite:code,key:a.key},400)
  await post(false,{op:'poll',invite:'wrong'},400)
  await post(false,{op:'poll'},400)
  await post(false,{op:'roll',invite:code,key:'wrong'},400)
  await post(true,{op:'start'})
  const text=JSON.stringify(await post(false,{op:'poll',invite:code,key:a.key}))
  const save=JSON.parse(fs.readFileSync(app.file,'utf8'))
  assert(!text.includes(code)&&!text.includes(save.players[0].key))
  const outsider=await post(false,{op:'poll',invite:code})
  assert.equal(outsider.game,undefined)
  assert.equal((await fetch(app.guestURL+'/saves/table-v5.json')).status,404)
  assert.equal((await fetch(app.guestURL+'/../server.mjs')).status,404)
})

test('a seat can be reclaimed only while its owner is away',async t=>{
  const box=await table(t),{post}=box
  await post(true,{op:'create',name:'Ведущий'})
  const invite=box.invite(),a=await post(false,{op:'join',name:'Гость',invite})
  await post(true,{op:'start'})
  await post(false,{op:'claim',id:1,invite},400)
  await post(false,{op:'claim',id:0,invite},400)
  box.app.close()
  box.app=await run({dir:box.dir,port:0,testing:true})
  await post(true,{op:'auto',id:1})
  const back=await post(false,{op:'claim',id:1,invite})
  assert.equal(back.id,1)
  assert.equal(back.game.players[1].auto,false)
  const old=await post(false,{op:'poll',invite,key:a.key})
  assert.equal(old.id,-1)
})

test('bad requests are refused and do not break the server',async t=>{
  const {post,app}=await table(t)
  await post(true,'{oops',400)
  await post(true,'null',400)
  await post(true,{op:'create',name:'x'.repeat(17)},400)
  await post(true,{op:'create',name:{}},400)
  await post(true,{op:'poll'},403,{origin:'http://evil.example'})
  await post(true,{op:'create',name:'Ведущий'})
  await post(true,{op:'create',name:'Снова'},400)
  for(const body of [{op:'remove',id:0},{op:'remove',id:'__proto__'},{op:'load'},{op:'load',text:'bad'},{op:'nothing'},{op:'auto',id:5}])await post(true,body,400)
  assert.equal((await post(true,{op:'poll'})).game.players.length,1)
  const local=await fetch(app.hostURL.replace('127.0.0.1','localhost')).catch(()=>null)
  if(local)assert.equal(local.status,200)
})

test('a poll waits for news and returns at once when something changes',async t=>{
  const {post}=await table(t)
  const s=await post(true,{op:'create',name:'Ведущий'})
  const waiting=post(true,{op:'poll',boot:s.boot,seq:s.seq})
  await post(true,{op:'bot'})
  const news=await waiting
  assert(news.seq>s.seq)
  assert.equal(news.game.players.length,2)
})

test('a locked save delays the bot instead of freezing the game',async t=>{
  const {post,app}=await table(t)
  await post(true,{op:'create',name:'Ведущий',solo:true})
  const rename=fs.renameSync
  let broken=0
  fs.renameSync=(...a)=>{if(broken<20){broken++;throw Object.assign(new Error('locked'),{code:'EPERM'})}return rename(...a)}
  t.after(()=>{fs.renameSync=rename})
  t.mock.method(console,'error',()=>{})
  let s
  for(let i=0;i<60;i++){
    s=await post(true,{op:'poll'})
    if(s.game.turn===0&&s.game.setup)await post(true,{op:'build',kind:s.game.setup.site===null?'vertex':'edge',index:spots(s.game,0,s.game.setup.site===null?'house':'road')[0]}).catch(()=>{})
    if(broken>=20&&!s.game.setup)break
    await new Promise(r=>setTimeout(r,60))
  }
  assert.equal(s.game.setup,null)
  assert(JSON.parse(fs.readFileSync(app.file,'utf8')).players.length===3)
})

test('damaged saves are set aside, links with tracking tails still open',async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),'kalo-'))
  t.mock.method(console,'error',()=>{})
  for(const text of ['{oops','{}','5','null'])  {
    fs.writeFileSync(path.join(dir,'table-v5.json'),text)
    const app=await run({dir,port:0,testing:true})
    assert.equal(fs.existsSync(app.file),false)
    assert.equal((await fetch(app.guestURL+'/?fbclid=abc')).status,200)
    app.close()
  }
  fs.rmSync(dir,{recursive:true})
})

test('settings are checked and visible to guests, maps are saved and opened from the folder',async t=>{
  const {post,invite,dir}=await table(t)
  await post(true,{op:'create',name:'Ведущий'})
  await post(false,{op:'join',name:'Гость',invite:invite()})
  for(const [name,value] of [['goal',12],['hand',9],['timer',60]])await post(true,{op:'settings',name,value})
  for(const [name,value] of [['goal',99],['hand','9'],['timer',61],['__proto__',7],['constructor',7]])await post(true,{op:'settings',name,value},400)
  let s=await post(true,{op:'save'})
  assert.deepEqual(s.maps,['Карта 1.kal'])
  assert.deepEqual(s.game.settings,{hand:9,goal:12,timer:60,jungle:0,river:0,harbor:0,friendly:0,randomSpawn:0})
  const map=s.game.map
  await post(true,{op:'random',shape:'isles',size:4})
  s=await post(true,{op:'open',file:'Карта 1.kal'})
  assert.deepEqual(s.game.map,map)
  fs.writeFileSync(path.join(dir,'secret.kal'),'x')
  for(const file of ['../secret.kal','нет.kal',null,{}])await post(true,{op:'open',file},400)
})

test('the turn clock moves an idle table along and pauses for discards',async t=>{
  // One "second" lasts 4 ms here, so a 30 s turn is 120 ms.
  const {post,invite}=await table(t,{second:4})
  await post(true,{op:'create',name:'Ведущий'})
  const code=invite(),a=await post(false,{op:'join',name:'Гость',invite:code})
  await post(true,{op:'settings',name:'timer',value:30})
  let s=await post(true,{op:'start'})
  assert(s.left>0&&s.left<=120)
  for(const end=Date.now()+15000;s.game.round<4&&Date.now()<end;)s=await post(true,{op:'poll',boot:s.boot,seq:s.seq})
  assert(s.game.round>=4,'раунд '+s.game.round)
  assert.equal((await post(false,{op:'poll',invite:code,key:a.key})).id,1)
})

test('the host can stop a game and bring everyone back to the lobby',async t=>{
  const {post,invite}=await table(t)
  await post(true,{op:'create',name:'Ведущий'})
  const code=invite(),a=await post(false,{op:'join',name:'Гость',invite:code})
  await post(true,{op:'settings',name:'goal',value:8})
  const map=(await post(true,{op:'start'})).game.map
  await post(false,{op:'again',invite:code,key:a.key},400)
  const s=await post(true,{op:'again'})
  assert.equal(s.game.phase,'lobby')
  assert.equal(s.game.settings.goal,8)
  assert.deepEqual(s.game.map,map)
  assert.equal((await post(false,{op:'poll',invite:code,key:a.key})).id,1)
  assert.equal((await post(true,{op:'start'})).game.phase,'play')
})

test('five seconds for the roll, then the turn clock, and a pause stops both',async t=>{
  const {post,invite}=await table(t,{second:40})
  await post(true,{op:'create',name:'Ведущий'})
  const code=invite(),a=await post(false,{op:'join',name:'Гость',invite:code}),guest={invite:code,key:a.key}
  await post(true,{op:'settings',name:'timer',value:30})
  let s=await post(true,{op:'start'})
  const until=async(ok,label,timeout=4000)=>{
    const deadline=Date.now()+timeout
    do{
      s=await post(true,{op:'poll'})
      if(ok(s))return
      await new Promise(r=>setTimeout(r,20))
    }while(Date.now()<deadline)
    assert.fail(label)
  }
  // Two rounds per player, with independent clocks for each house and road.
  await until(s=>!s.game.setup,'setup runs out by itself',2*2*2*30*40+4000)
  await until(s=>s.game.mustRoll&&!s.game.moveRobber,'a roll is due')
  assert(s.left<=200,'only five seconds to roll: '+s.left)
  const {serial,rollId}=s.game
  await post(false,{op:'pause',on:true,...guest})
  await new Promise(r=>setTimeout(r,500))
  s=await post(true,{op:'poll'})
  assert.equal(s.game.paused,1)
  assert.equal(s.game.rollId,rollId)
  await post(true,{op:'roll'},400)
  await post(true,{op:'pause',on:false})
  await until(s=>s.game.rollId>rollId,'the dice roll by themselves')
  assert.equal(s.game.serial,serial)
})

test('В лобби каждый меняет только свой ник, после старта смена закрыта',async t=>{
  const box=await table(t),{post}=box
  await post(true,{op:'create',name:'Ведущий'})
  const invite=box.invite()
  const {key}=await post(false,{op:'join',name:'Гость',invite})
  const rename=name=>({op:'rename',name,invite,key,id:0})
  for(const name of ['   ',' ведущИЙ ','12345678901234567',null])await post(false,rename(name),400)
  const guest=await post(false,rename('  Друг  '))
  assert.deepEqual(guest.game.players.map(p=>p.name),['Ведущий','Друг'])
  await post(true,{op:'rename',name:'ведущий'})
  const started=await post(true,{op:'start'})
  assert.deepEqual(started.game.players.map(p=>p.name),['ведущий','Друг'])
  await post(false,rename('Новый'),400)
  await post(true,{op:'rename',name:'Новый'},400)
  await post(true,{op:'again'})
  assert.equal((await post(false,rename('Новый'))).game.players[1].name,'Новый')
})
