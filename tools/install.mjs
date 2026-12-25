import {createHash,randomUUID} from 'node:crypto'
import {mkdir,writeFile,rename,unlink} from 'node:fs/promises'
import {dirname} from 'node:path'

const url='https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe'
const checksum='6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264'

export async function install(target,signal,request=fetch){
  const response=await request(url,{signal:AbortSignal.any([signal,AbortSignal.timeout(120000)])})
  if(!response.ok)throw Error('HTTP '+response.status)
  const data=Buffer.from(await response.arrayBuffer())
  signal.throwIfAborted()
  if(createHash('sha256').update(data).digest('hex')!==checksum)throw Error('Checksum mismatch')
  await mkdir(dirname(target),{recursive:true})
  const temp=target+'.'+randomUUID()+'.part'
  try{
    await writeFile(temp,data,{flag:'wx',signal})
    signal.throwIfAborted()
    await rename(temp,target)
  }finally{await unlink(temp).catch(()=>{})}
}
