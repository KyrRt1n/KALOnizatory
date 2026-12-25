import {test} from 'node:test'
import assert from 'node:assert/strict'
import {install} from '../tools/install.mjs'
import {existsSync,mkdtempSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'

test('never install a damaged download',async()=>{
  const target=join(mkdtempSync(join(tmpdir(),'kal-bin-')),'cloudflared.exe')
  await assert.rejects(install(target,new AbortController().signal,async()=>new Response('bad')),/Checksum/)
  assert.equal(existsSync(target),false)
})
test('abort the download when the host cancels',async()=>{
  const ctrl=new AbortController()
  await assert.rejects(install('unused',ctrl.signal,async(url,{signal})=>{
    ctrl.abort()
    signal.throwIfAborted()
  }),{name:'AbortError'})
})
