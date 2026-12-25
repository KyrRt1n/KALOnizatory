import {setTimeout as wait} from 'node:timers/promises'

// Probe only the guest endpoint. Neither the invite nor a player's key is needed.
export async function reachable(address,boot,signal,request=fetch,pause=1500){
  for(let attempt=0;attempt<15&&!signal.aborted;attempt++){
    try{
      const response=await request(address+'/ready',{
        redirect:'error',signal:AbortSignal.any([signal,AbortSignal.timeout(3500)])
      })
      await response.body?.cancel()
      if(response.status===204&&response.headers.get('x-game-instance')===boot)return true
    }catch{/* The public hostname and route can lag behind tunnel registration. */}
    if(!signal.aborted)await wait(pause,undefined,{signal}).catch(()=>{})
  }
  return false
}
