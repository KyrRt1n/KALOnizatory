import {install} from './tools/install.mjs'
import {reachable} from './tunnel.mjs'
import http from 'node:http'
import fs from 'node:fs'
import path from 'node:path'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import {act,room,join,view,expire} from './game.mjs'
import {blocked,rollCounts} from './public/rules.mjs'
import {writeMap} from './public/geo.mjs'
import {botStep,botPending} from './bots.mjs'
import {check,token,log,RuleError} from './util.mjs'

const base=fileURLToPath(new URL('.',import.meta.url))
const loop='127.0.0.1'
const types={'.html':'text/html','.mjs':'text/javascript','.css':'text/css','.svg':'image/svg+xml'}
const files=new Map(fs.readdirSync(path.join(base,'public')).filter(f=>types[path.extname(f)]).map(f=>['/'+(f==='index.html'?'':f),f]))
const local=path.join(base,'bin',process.platform==='win32'?'cloudflared.exe':'cloudflared')
const HOLD=10000,OFFLINE=22000

// Antivirus and backup tools briefly lock files on Windows, so file operations get a few more chances.
function patiently(work){
  for(let left=8;;left--){
    try{return work()}
    catch(e){
      if(!left||!['EPERM','EBUSY','EACCES'].includes(e.code))throw e
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,40)
    }
  }
}
function load(file){
  if(!fs.existsSync(file))return null
  const text=patiently(()=>fs.readFileSync(file,'utf8'))
  try{
    const g=JSON.parse(text)
    if(Array.isArray(g.players)&&Array.isArray(g.map)&&g.settings&&['lobby','play','end'].includes(g.phase))return g
  }catch{}
  const aside=file+'.'+Date.now()+'.broken'
  patiently(()=>fs.renameSync(file,aside))
  console.error('Сохранение повреждено и отложено в '+aside)
  return null
}

// The host plays through a listener bound to this PC. Guests get a second listener, the only one the tunnel can reach.
export async function run({dir=path.join(base,'saves'),port=Number(process.env.PORT)||43130,maps=path.join(base,'maps'),testing=false,second=1000}={}){
  fs.mkdirSync(maps,{recursive:true})
  fs.mkdirSync(dir,{recursive:true})
  const file=path.join(dir,'table-v5.json')
  let g=load(file)
  function writeJSON(target,data){
    patiently(()=>fs.writeFileSync(target+'.tmp',JSON.stringify(data),{flush:true}))
    patiently(()=>fs.renameSync(target+'.tmp',target))
  }
  function archive(game){
    if(!game||game.phase==='lobby')return
    const folder=path.join(dir,'dice')
    fs.mkdirSync(folder,{recursive:true})
    check(/^\d+-[a-f0-9]{8}$/.test(game.matchId))
    const rolls=game.rollHistory||[]
    writeJSON(path.join(folder,game.matchId+'.json'),{
      players:game.players.map(p=>p.name),total:game.rollId,
      complete:rolls.length===game.rollId,
      sums:Object.fromEntries(rollCounts(game).map((n,i)=>[i+2,n])),rolls
    })
  }
  // Repair the separate archive from the last committed turn after an interruption.
  if(g&&g.phase!=='lobby'){
    if(!g.matchId){
      g.matchId=Date.now()+'-'+token().slice(0,8)
      g.rollCounts=rollCounts(g)
      writeJSON(file,g)
    }
    archive(g)
  }
  const boot=token().slice(0,8)
  const online=new Map(),waiting=new Set()
  let seq=0,tunnel=null,link='',status='',timer,alarm,clock=null

  function changed(){
    seq++
    for(const wake of [...waiting])wake()
  }
  // Polls are held open until something happens. Quick tunnels do not carry server-sent events.
  const nextChange=res=>new Promise(resolve=>{
    const wake=()=>{waiting.delete(wake);clearTimeout(limit);res.off('close',wake);resolve()}
    const limit=setTimeout(wake,testing?50:HOLD)
    waiting.add(wake)
    res.once('close',wake)
  })
  const paused=()=>typeof g?.paused==='number'
  function automate(){
    clearTimeout(timer)
    if(!g||g.phase!=='play'||paused()||!botPending(g))return
    const rolls=g.rollId
    timer=setTimeout(()=>{
      try{commit(botStep)}catch(e){console.error('Бот не смог сходить, пробуем ещё раз:',e);timer=setTimeout(automate,1000)}
    },testing?5:automate.rolls===rolls?1000:2600)
    automate.rolls=rolls
  }
  // Turn clock. The roll has 5 seconds of its own, the turn is counted from the roll.
  // Discards after a seven get their own short clock while the turn waits.
  function wind(){
    clearTimeout(alarm)
    const now=Date.now(),rolling=!!g&&g.phase==='play'&&!g.setup&&g.mustRoll&&!blocked(g)
    const limit=rolling&&g.settings.timer?5*second:g?.settings.timer*second
    if(paused()&&g.phase==='play'){
      if(clock)clock.left??=Math.max(0,clock.until-now)
      return
    }
    if(clock?.left!==undefined){
      clock.until=now+Math.max(3*second,clock.left)
      delete clock.left
    }
    const human=i=>!g.players[i].bot&&!g.players[i].auto
    const discard=!!g?.discards.some(Boolean)
    if(!limit||g.phase!=='play'||!(discard?g.discards.some((n,i)=>n&&human(i)):human(g.turn))){clock=null;return}
    const turn=[g.serial,g.setup?.step,g.setup?.site,rolling?'roll':g.mustRoll].join()
    if(clock?.turn!==turn||clock.discard!==discard){
      const same=clock?.turn===turn
      if(discard)clock={turn,discard,until:now+Math.min(limit,30*second),rest:same?clock.until-now:limit}
      else clock={turn,discard,until:now+(same?Math.max(15*second,clock.rest):limit)}
    }
    alarm=setTimeout(()=>{
      clock.until=Date.now()+15*second
      try{commit(d=>{expire(d)})}catch(e){console.error('Таймер хода:',e);wind()}
    },Math.max(0,clock.until-now))
  }
  const mapList=()=>fs.readdirSync(maps).filter(f=>f.toLowerCase().endsWith('.kal')).sort((a,b)=>a.localeCompare(b,'ru',{numeric:true}))
  function commit(fn){
    const draft=structuredClone(g)
    const result=fn(draft)
    if(result!==false)store(draft)
    return result
  }
  function store(next){
    const update=next.matchId!==g?.matchId||next.rollId!==g?.rollId
    if(g?.matchId&&next.matchId!==g.matchId)archive(g)
    writeJSON(file,next)
    g=next
    if(update){
      try{archive(g)}catch(e){console.error('Архив кубиков будет восстановлен из сохранения:',e)}
    }
    wind()
    changed()
    automate()
  }
  const alive=p=>p.bot||Date.now()-(online.get(p.key)||0)<OFFLINE

  let leaving=null,probe=null,download=null
  function disconnect(message='',delay=0){
    download?.abort()
    download=null
    probe?.abort()
    probe=null
    const child=tunnel
    tunnel=null;link='';status=message
    // Guests still need the last answer through the tunnel when the room closes.
    if(child&&delay){leaving=child;setTimeout(()=>child.kill(),delay).unref()}
    else child?.kill()
    changed()
  }
  function connect(){
    check(!testing&&!tunnel&&!download)
    if(process.platform!=='win32'||fs.existsSync(local))return launch()
    const job=download=new AbortController()
    status='Загружаем клиент Cloudflare и проверяем файл…'
    changed()
    install(local,job.signal).then(()=>{
      if(download!==job)return
      download=null
      launch()
    },error=>{
      if(download!==job)return
      console.error(error)
      disconnect('Не удалось загрузить или проверить cloudflared. Проверь доступ к GitHub и попробуй снова.')
    })
  }
  function launch(){
    status='Подключаем Cloudflare…'
    let child
    try{child=tunnel=spawn(fs.existsSync(local)?local:'cloudflared',['tunnel','--no-autoupdate','--url',guestURL],{windowsHide:true,stdio:['ignore','pipe','pipe']})}
    catch(e){
      console.error(e)
      return disconnect('Не удалось запустить cloudflared. Проверь разрешения на запуск в папке bin.')
    }
    let buffer='',address=''
    const read=chunk=>{
      if(tunnel!==child)return
      // A quick tunnel forgotten by Cloudflare (the PC slept) never recovers on its own.
      if(link){
        if(/Tunnel not found/i.test(chunk))disconnect('Cloudflare закрыл старую ссылку. Включи онлайн снова и отправь новую.')
        return
      }
      buffer=(buffer+chunk).slice(-8192)
      address||=buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0]||''
      if(address&&!probe&&buffer.includes('Registered tunnel connection')){
        probe=new AbortController()
        status='Проверяем вход по ссылке…'
        changed()
        reachable(address,boot,probe.signal,fetch,1500,()=>{
          if(tunnel!==child)return
          status='Cloudflare подключён. Ждём доступности адреса, повторно нажимать не нужно.'
          changed()
        }).then(ok=>{
          if(tunnel!==child)return
          if(!ok)return fail('Не удалось проверить вход через Cloudflare за несколько минут. Включи онлайн снова для новой ссылки.')
          link=address;status='';changed()
        })
      }
    }
    child.stderr.on('data',read)
    child.stdout.on('data',read)
    const fail=message=>{if(tunnel===child)disconnect(message)}
    child.once('error',e=>fail(e.code==='ENOENT'?'Клиент cloudflared не найден. Проверь установку и повтори подключение.':'Cloudflare не запустился: '+e.message))
    child.once('exit',()=>fail(link?'Соединение с Cloudflare оборвалось. Включи онлайн снова и отправь новую ссылку.':/429|Too Many Requests/i.test(buffer)?'Cloudflare просит подождать: слишком много новых ссылок подряд. Попробуй через несколько минут.':'Cloudflare не дал ссылку. Проверь интернет и попробуй снова.'))
    setTimeout(()=>{if(!probe&&!link)fail('Cloudflare не отвечает. Проверь интернет и попробуй снова.')},45000).unref()
    changed()
  }

  function api(host,b){
    const {op}=b
    let key=typeof b.key==='string'?b.key:''
    if(!host)check(g&&b.invite===g.invite,'Приглашение устарело. Попроси у ведущего новую ссылку.')
    if(op==='create'){
      check(host&&!g,'Партия уже создана')
      const fresh=room(b.name)
      if(b.solo)for(const step of ['bot','bot','start'])act(fresh,0,{op:step})
      store(fresh)
    }
    if(op==='join'){
      check(!host&&!g.players.some(p=>p.key===key))
      key=commit(d=>join(d,b.name))
    }
    // A new tunnel means a new address, so browsers lose their key. A guest may take back a seat that is offline.
    if(op==='claim'){
      const p=g?.players[b.id]
      check(!host&&Number.isInteger(b.id)&&b.id>0&&p&&!p.bot&&!alive(p),'Это место сейчас занято')
      key=token()
      commit(d=>{d.players[b.id].key=key;log(d,b.id,p.name+' снова за столом')})
    }
    const id=host?(g?0:-1):g.players.findIndex((p,i)=>i>0&&!p.bot&&p.key===key)
    if(id>=0){
      const p=g.players[id],back=!alive(p)
      online.set(p.key,Date.now())
      if(p.auto)commit(d=>{d.players[id].auto=false;log(d,id,p.name+' возвращается в игру')})
      else if(back)changed()
    }
    if(['poll','create','join','claim'].includes(op))return snapshot(host,id,key)
    check(id>=0,'Сначала займи место за столом')
    if(['online','offline','reset','auto','open','save'].includes(op)){
      check(host,'Это может сделать только ведущий')
      if(op==='online')connect()
      if(op==='offline')disconnect()
      if(op==='reset'){
        archive(g)
        patiently(()=>fs.rmSync(file,{force:true}))
        clearTimeout(timer)
        g=null
        wind()
        online.clear()
        disconnect('',1500)
        return snapshot(true,-1)
      }
      if(op==='open'){
        check(mapList().includes(b.file),'Такой карты в папке maps уже нет')
        const text=fs.readFileSync(path.join(maps,b.file),'utf8')
        commit(d=>{act(d,0,{op:'load',text})})
      }
      if(op==='save'){
        check(g.phase==='lobby')
        let n=1
        while(fs.existsSync(path.join(maps,`Карта ${n}.kal`)))n++
        const text=writeMap({...g,title:'Карта '+n})
        fs.writeFileSync(path.join(maps,`Карта ${n}.kal`),text,{flag:'wx'})
        commit(d=>{act(d,0,{op:'load',text})})
      }
      if(op==='auto'){
        const p=g.players[b.id]
        check(g.phase==='play'&&p&&b.id>0&&!alive(p),'Игрок уже вернулся')
        commit(d=>{d.players[b.id].auto=true;log(d,b.id,'За '+p.name+' временно играет бот')})
      }
    }else commit(d=>{act(d,id,b)})
    return snapshot(host,id,key)
  }
  function snapshot(host,id,key){
    const out={host,id,boot,seq}
    if(host)Object.assign(out,{status,active:!!(tunnel||download),url:link&&g?link+'/#'+g.invite:'',...(g?.phase==='lobby'?{maps:mapList()}:{})})
    else if(key&&id>=0)out.key=key
    if(clock)out.left=clock.left??Math.max(0,clock.until-Date.now())
    if(!g)return out
    if(id<0)return {...out,phase:g.phase,seats:g.players.map((p,i)=>({id:i,name:p.name,free:i>0&&!alive(p)}))}
    out.game=view(g,id)
    out.game.players.forEach((p,i)=>{p.online=alive(g.players[i])})
    return out
  }

  function server(host){
    return http.createServer({requestTimeout:15000,headersTimeout:12000,keepAliveTimeout:95000},async(req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Content-Type-Options','nosniff')
      const send=(code,msg)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(msg))}
      try{
        // Other sites open in the host's browser must not be able to drive the game (DNS rebinding, CSRF).
        if(host&&!hostNames.includes(req.headers.host))return send(403,{})
        // Messengers like to append ?fbclid=… to links.
        const page=req.url.split('?')[0].replace(/^\/index\.html$/,'/')
        if(!host&&req.method==='GET'&&page==='/ready'){
          res.writeHead(204,{'X-Game-Instance':boot})
          return res.end()
        }
        if(req.method==='GET'&&files.has(page)){
          const f=files.get(page)
          res.setHeader('Content-Type',types[path.extname(f)]+'; charset=utf-8')
          return res.end(fs.readFileSync(path.join(base,'public',f)))
        }
        if(req.url!=='/api'||req.method!=='POST')return send(404,{})
        if(req.headers['content-type']!=='application/json'||(host&&!hostNames.includes(req.headers.origin?.replace('http://',''))))return send(403,{})
        let s=''
        req.setEncoding('utf8')
        for await(const chunk of req){s+=chunk;if(s.length>(host?16000:2048))return send(413,{error:'Слишком большой запрос'})}
        let data
        try{data=JSON.parse(s)}catch{check(false,'Ошибка запроса')}
        check(data&&typeof data.op==='string','Ошибка запроса')
        let answer=api(host,data)
        if(data.op==='poll'&&data.boot===boot&&data.seq===seq){
          await nextChange(res)
          if(res.destroyed)return
          answer=api(host,data)
        }
        send(200,answer)
      }catch(e){
        if(res.headersSent||res.destroyed)return
        if(!(e instanceof RuleError))console.error(e)
        send(400,{error:e instanceof RuleError?e.message:'Сервер споткнулся на этом действии. Подробности в окне сервера.'})
      }
    })
  }
  const listen=(s,p)=>new Promise((resolve,reject)=>{
    s.once('error',reject)
    s.listen(p,loop,()=>resolve('http://'+loop+':'+s.address().port))
  })
  const hosts=server(true),guests=server(false)
  const hostURL=await listen(hosts,port),guestURL=await listen(guests,0)
  const hostNames=[loop,'localhost'].map(n=>n+':'+new URL(hostURL).port)
  wind()
  automate()
  return {hostURL,guestURL,file,close(){
    download?.abort()
    download=null
    probe?.abort()
    clearTimeout(timer)
    clearTimeout(alarm)
    tunnel?.kill()
    leaving?.kill()
    tunnel=null
    for(const s of [hosts,guests]){s.close();s.closeAllConnections()}
  }}
}

if(process.argv[1]&&fs.realpathSync(process.argv[1])===fs.realpathSync(fileURLToPath(import.meta.url))){
  const app=await run().catch(e=>{
    console.error(e.code==='EADDRINUSE'?'Порт занят. Если игра уже запущена, открой http://127.0.0.1:43130':e)
    process.exit(1)
  })
  console.log('\n  КАЛОНИЗАТОРЫ   '+app.hostURL+'\n\n  Не закрывай это окно, пока идёт партия.\n  Остановить: Ctrl+C. Игра сохраняется после каждого хода.\n')
  for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>{app.close();process.exit()})
  if(process.argv.includes('--open'))spawn('explorer.exe',[app.hostURL],{windowsHide:true}).on('error',()=>console.log('Открой адрес вручную.'))
}
