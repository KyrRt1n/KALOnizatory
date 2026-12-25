import http from 'node:http'
import fs from 'node:fs'
import {spawn} from 'node:child_process'
import {fileURLToPath} from 'node:url'
import path from 'node:path'
import {act,botStep,room,join,token,check} from './game.mjs'
const base=fileURLToPath(new URL('.',import.meta.url))
const files=new Map(['index.html','app.mjs','rules.mjs','geo.mjs','art.mjs','style.css'].map(f=>['/'+(f==='index.html'?'':f),f]))
const loop='127.0.0.1'
export async function run({dir=path.join(base,'saves'),port=43130,testing=false}={}){
  fs.mkdirSync(dir,{recursive:true})
  const file=path.join(dir,'table-v4.json')
  let g=fs.existsSync(file)?JSON.parse(fs.readFileSync(file,'utf8')):null
  let version=token(),online=new Map(),tunnel=null,link='',status='',timer
  function automate(){
    clearTimeout(timer)
    if(g?.phase==='play' && g.players[g.turn].bot)timer=setTimeout(()=>commit(botStep),testing?25:1050)
  }
  function commit(fn){
    let draft=structuredClone(g)
    const replace=v=>draft=v
    const result=fn(draft,replace)
    fs.writeFileSync(file+'.tmp',JSON.stringify(draft),{flush:true})
    fs.renameSync(file+'.tmp',file)
    g=draft;version=token();automate()
    return result
  }
  const alive=p=>p.bot||Date.now()-(online.get(p.key)||0)<16000
  function stop(){
    const child=tunnel;tunnel=null;link='';status=''
    child?.kill()
  }
  function connect(){
    check(!testing && !tunnel)
    status='Подключаем Cloudflare…'
    const child=spawn(path.join(base,'bin','cloudflared.exe'),['tunnel','--no-autoupdate','--url',guestURL],{windowsHide:true,stdio:['ignore','pipe','pipe']})
    tunnel=child
    let buffer='',address='',ready=false
    function read(chunk){
      if(tunnel!==child)return
      buffer=(buffer+chunk).slice(-8192)
      address=address||buffer.match(/https:\/\/[a-z0-9-]+\.trycloudflare\.com\b/i)?.[0]
      ready ||= buffer.includes('Registered tunnel connection')
      if(ready && address && !link){link=address;status=''}
    }
    child.stderr.on('data',read);child.stdout.on('data',read)
    function fail(){
      if(tunnel===child){stop();status='Нет соединения с Cloudflare. Проверь интернет и попробуй снова.'}
    }
    child.once('error',fail);child.once('exit',fail)
    const limit=setTimeout(()=>{if(!link)fail()},45000)
    limit.unref()
  }
  function api(host,b){
    const {op}=b
    let key=b.key
    if(op==='create'){
      check(host && !g && b.version===version)
      commit((_,replace)=>{
        const fresh=room(b.name)
        if(b.solo){act(fresh,0,{op:'bot'});act(fresh,0,{op:'bot'});act(fresh,0,{op:'start'})}
        replace(fresh)
      })
    }
    if(!host)check(g && b.invite===g.invite,'Приглашение устарело. Попроси у ведущего новую ссылку.')
    if(op==='join'){
      check(!host && !g.players.some(p=>p.key===key))
      key=commit(d=>join(d,b.name))
    }
    let id=host?0:g.players.findIndex((p,i)=>i>0 && !p.bot && p.key===key)
    if(g && id>=0)online.set(g.players[id].key,Date.now())
    if(!['poll','create','join'].includes(op)){
      check(g && id>=0)
      if(op==='online' || op==='offline'){
        check(host)
        if(op==='online')connect()
        else stop()
      }else{
        check(version===b.version,'Партия уже изменилась. Повтори действие.')
        if(op==='reset'){
          check(host)
          commit((_,replace)=>replace(null));stop();online.clear()
        }else if(op==='skip'){
          check(host && g.phase==='play' && !alive(g.players[g.turn]),'Игрок уже вернулся')
          commit(d=>(d.setup||d.mustRoll)?botStep(d):act(d,d.turn,{op:'end'}))
        }else commit(d=>act(d,id,b))
      }
    }
    const out={host,id,version}
    if(host)Object.assign(out,{status,active:!!tunnel,url:link?link+'/#'+g.invite:''})
    if(!g)return out
    if(id<0)return {...out,phase:g.phase,count:g.players.length}
    if(!host)out.key=key
    out.game={...g,invite:undefined,players:g.players.map((p,i)=>({
      name:p.name,bot:p.bot,online:alive(p),bag:i===id?p.bag:undefined,
      restore:host && link && i && !p.bot ? out.url+'.'+p.key:undefined
    }))}
    return out
  }
  function server(host){
    return http.createServer({requestTimeout:15000,headersTimeout:12000},async(req,res)=>{
      res.setHeader('Cache-Control','no-store')
      res.setHeader('Content-Security-Policy',"default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; frame-ancestors 'none'; base-uri 'none'; form-action 'none'")
      res.setHeader('Referrer-Policy','no-referrer')
      res.setHeader('X-Content-Type-Options','nosniff')
      const send=(code,msg)=>{res.writeHead(code,{'Content-Type':'application/json; charset=utf-8'});res.end(JSON.stringify(msg))}
      if(host && req.headers.host!==new URL(hostURL).host)return send(403,{})
      if(req.method==='GET' && req.url==='/example.txt'){
        res.setHeader('Content-Type','text/plain; charset=utf-8')
        return res.end(fs.readFileSync(path.join(base,'Карта.txt')))
      }
      if(req.method==='GET' && files.has(req.url)){
        const f=files.get(req.url),type=f.endsWith('.mjs')?'text/javascript':f.endsWith('.css')?'text/css':'text/html'
        res.setHeader('Content-Type',type+'; charset=utf-8')
        return res.end(fs.readFileSync(path.join(base,'public',f)))
      }
      if(req.url!=='/api'||req.method!=='POST')return send(404,{})
      if(req.headers['content-type']!=='application/json'||(host && req.headers.origin!==hostURL))return send(403,{})
      try{
        let s='';req.setEncoding('utf8')
        for await(const chunk of req){s+=chunk;if(s.length>(host?16000:2048))return send(413,{})}
        const data=JSON.parse(s)
        check(data && typeof data.op==='string')
        send(200,api(host,data))
      }catch(e){
        if(e.code)console.error(e)
        send(400,{error:e.code?'Ошибка сохранения на ПК ведущего':/^[А-ЯЁ]/.test(e.message)?e.message:'Ошибка запроса'})
      }
    })
  }
  const listen=(s,p)=>new Promise((resolve,reject)=>{
    s.once('error',reject);s.listen(p,loop,()=>resolve('http://'+loop+':'+s.address().port))
  })
  const local=server(true),guest=server(false)
  const hostURL=await listen(local,port),guestURL=await listen(guest,0)
  automate()
  return {hostURL,guestURL,close(){clearTimeout(timer);stop();local.close();guest.close();local.closeAllConnections();guest.closeAllConnections()}}
}
if(process.argv[1]===fileURLToPath(import.meta.url)){
  const app=await run().catch(e=>{
    console.error(e.code==='EADDRINUSE'?'Порт занят. Если игра уже открыта, перейди на http://127.0.0.1:43130':e)
    process.exit(1)
  })
  console.log('\n  МАЯКИ   •   '+app.hostURL+'\n\n  Оставь это окно открытым на время партии.\n  Для остановки нажми Ctrl+C. Игра сохраняется автоматически.\n')
  for(const s of ['SIGINT','SIGTERM','SIGHUP'])process.once(s,()=>{app.close();process.exit()})
  if(process.argv.includes('--open'))spawn('explorer.exe',[app.hostURL],{windowsHide:true}).on('error',()=>console.log('Открой адрес вручную.'))
}
