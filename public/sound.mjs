// Every sound is synthesised, so there are no audio files to load.
let ctx=null,out=null,noise=null,muted=false

export function setup(context){
  ctx=context
  out=ctx.createGain()
  out.gain.value=muted?0:.6
  const limiter=ctx.createDynamicsCompressor()
  out.connect(limiter)
  limiter.connect(ctx.destination)
  noise=ctx.createBuffer(1,ctx.sampleRate,ctx.sampleRate)
  const data=noise.getChannelData(0)
  for(let i=0;i<data.length;i++)data[i]=Math.random()*2-1
}
// Browsers allow sound only after the first click or key press.
export function unlock(){
  if(!ctx&&window.AudioContext)setup(new AudioContext())
  if(ctx?.state==='suspended')ctx.resume()
}
export function mute(value){
  muted=value
  if(out)out.gain.value=muted?0:.6
}

function envelope(at,length,volume,attack=.003){
  const g=ctx.createGain()
  g.gain.setValueAtTime(0,at)
  g.gain.linearRampToValueAtTime(volume,at+attack)
  g.gain.exponentialRampToValueAtTime(.0001,at+length)
  g.connect(out)
  return g
}
function tone(delay,from,length,volume,{to=from,type='sine',attack}={}){
  const at=ctx.currentTime+delay,o=ctx.createOscillator()
  o.type=type
  o.frequency.setValueAtTime(from,at)
  if(to!==from)o.frequency.exponentialRampToValueAtTime(to,at+length)
  o.connect(envelope(at,length,volume,attack))
  o.start(at)
  o.stop(at+length+.02)
}
function hiss(delay,length,volume,frequency,q=1,type='bandpass'){
  const at=ctx.currentTime+delay,src=ctx.createBufferSource(),f=ctx.createBiquadFilter()
  src.buffer=noise
  f.type=type
  f.frequency.value=frequency
  f.Q.value=q
  src.connect(f)
  f.connect(envelope(at,length,volume))
  src.start(at,Math.random()*.5)
  src.stop(at+length+.02)
}
const knock=(delay,pitch,volume=.8)=>{tone(delay,pitch,.13,volume,{to:pitch*.55,type:'triangle'});hiss(delay,.05,volume*.7,pitch*7,1.5)}
const bell=(delay,pitch,length=.9,volume=.35)=>{tone(delay,pitch,length,volume);tone(delay,pitch*2.76,length*.5,volume*.3);tone(delay,pitch*2,length*.7,volume*.25)}

export const sounds={
  // Two dice bounce ever faster and settle.
  dice(){[0,.13,.24,.33,.46,.54,.6,.72,.8,.86,.9].forEach((t,i)=>knock(t+Math.random()*.02,520+Math.random()*420,.75-i*.05))},
  road(){knock(0,190,.9);hiss(.02,.18,.25,900,.8);knock(.14,240,.6)},
  house(){knock(0,330,.8);knock(.16,350,.8);knock(.32,430,.95)},
  city(){[0,.13,.26,.39].forEach((t,i)=>knock(t,260+i*50,.8));[523,659,784].forEach((p,i)=>bell(.55+i*.09,p,1.1,.3))},
  gain(){[659,880].forEach((p,i)=>tone(i*.07,p,.22,.32,{type:'triangle'}))},
  card(){hiss(0,.22,.5,2600,.7);[587,740,988].forEach((p,i)=>tone(.12+i*.06,p,.18,.22,{type:'triangle'}))},
  coins(){[1870,2350,2093].forEach((p,i)=>bell(i*.08,p,.3,.2))},
  offer(){tone(0,494,.14,.35,{type:'triangle'});tone(.13,740,.22,.35,{type:'triangle'})},
  robber(){tone(0,150,.7,.8,{to:46,type:'sawtooth',attack:.02});hiss(0,.5,.4,300,.7);knock(.45,85,1)},
  turn(){bell(0,659,.7,.4);bell(.17,988,1.1,.4)},
  tick(){tone(0,1500,.035,.5,{type:'square'});hiss(0,.03,.5,4200,2)},
  tock(){tone(0,1050,.04,.5,{type:'square'});hiss(0,.03,.5,3000,2)},
  late(){tone(0,196,.5,.5,{type:'square',to:147});tone(0,98,.5,.4,{type:'sawtooth'})},
  win(){[523,659,784,1047].forEach((p,i)=>{tone(i*.14,p,.3,.35,{type:'square'});bell(i*.14,p,.6,.25)});[523,659,784,1047].forEach(p=>bell(.62,p,2,.25))}
}
export function play(name){
  if(!ctx||muted||ctx.state!=='running'||document.hidden&&!['turn','offer','tick','tock','win'].includes(name))return
  sounds[name]()
}
