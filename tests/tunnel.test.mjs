import {test} from 'node:test'
import assert from 'node:assert/strict'
import {reachable} from '../tunnel.mjs'
import {run} from '../server.mjs'
import {mkdtempSync} from 'node:fs'
import {join} from 'node:path'
import {tmpdir} from 'node:os'

test('tunnel waits for DNS and exact guest instance',async()=>{
  let calls=0
  const ok=await reachable('https://test.invalid','game',new AbortController().signal,async url=>{
    assert.equal(url,'https://test.invalid/ready')
    if(++calls===1)throw Error('ENOTFOUND')
    return new Response(null,{status:204,headers:{'x-game-instance':calls===2?'other':'game'}})
  },1)
  assert.ok(ok)
  assert.equal(calls,3)
})
test('cancelled tunnel cannot publish',async()=>{
  assert.equal(await reachable('https://test.invalid','game',AbortSignal.abort()),false)
})
test('only the guest listener serves the probe',async t=>{
  const dir=mkdtempSync(join(tmpdir(),'kal-ready-'))
  const app=await run({port:0,dir,testing:true})
  t.after(()=>app.close())
  assert.equal((await fetch(app.hostURL+'/ready')).status,404)
  const r=await fetch(app.guestURL+'/ready')
  assert.equal(r.status,204)
  assert.ok(r.headers.get('x-game-instance'))
})

test('a slow public DNS record can recover past the old cutoff without a new tunnel',async()=>{
  let attempts=0,notices=0
  const ready=await reachable('https://test.invalid','table',new AbortController().signal,async()=>{
    if(++attempts<=18)throw Error('ENOTFOUND')
    return new Response(null,{status:204,headers:{'x-game-instance':'table'}})
  },1,()=>notices++)
  assert.equal(ready,true)
  assert.equal(notices,1)
  assert.equal(attempts,19)
})
