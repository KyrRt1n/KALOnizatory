// Every sound is synthesised, so there are no audio files to load.
let ctx=null,out=null,noise=null,muted=false

export function setup(context){
  ctx=context
  out=ctx.createGain()
  out.gain.value=muted?0:.42
  const limiter=ctx.createDynamicsCompressor(),warm=ctx.createBiquadFilter()
  warm.type='lowpass'
  warm.frequency.value=3800
  out.connect(warm)
  warm.connect(limiter)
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
  if(out)out.gain.value=muted?0:.42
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
const knock=(delay,pitch,volume=.6)=>{tone(delay,pitch,.14,volume,{to:pitch*.7,attack:.004});hiss(delay,.035,volume*.25,pitch*4,.8)}
const bell=(delay,pitch,length=.9,volume=.25)=>{tone(delay,pitch,length,volume,{attack:.008});tone(delay,pitch*2,length*.5,volume*.16,{attack:.008})}
// A wooden bar: short, round, without a sharp edge.
const bar=(delay,pitch,volume=.3,length=.3)=>{tone(delay,pitch,length,volume,{attack:.006});tone(delay,pitch*3,length*.25,volume*.12,{attack:.006})}

export const sounds={
  // Two dice bounce ever faster and settle.
  dice(){[0,.14,.26,.36,.49,.58,.65,.77,.85].forEach((t,i)=>knock(t+Math.random()*.02,300+Math.random()*180,.5-i*.035))},
  road(){knock(0,170,.6);knock(.14,205,.45)},
  house(){knock(0,250,.5);knock(.16,265,.5);knock(.32,320,.55)},
  city(){[0,.14,.28].forEach((t,i)=>knock(t,230+i*35,.5));[392,494,587].forEach((p,i)=>bell(.48+i*.1,p,1.1,.2))},
  gain(){[523,659].forEach((p,i)=>bar(i*.08,p,.22))},
  card(){hiss(0,.16,.16,1500,.6);[440,554,659].forEach((p,i)=>bar(.1+i*.07,p,.18))},
  coins(){[880,1047].forEach((p,i)=>bell(i*.09,p,.35,.14))},
  offer(){bar(0,440,.25);bar(.14,587,.25)},
  robber(){tone(0,120,.6,.42,{to:78,type:'triangle',attack:.04});knock(.38,95,.5)},
  turn(){bell(0,523,.8,.24);bell(.18,784,1,.22)},
  tick(){bar(0,620,.13,.09)},
  tock(){bar(0,520,.13,.09)},
  late(){bar(0,440,.26,.4);bar(.18,349,.26,.55)},
  win(){[392,494,587,784].forEach((p,i)=>bar(i*.15,p,.28,.45));[392,494,587,784].forEach(p=>bell(.66,p,2,.16))}
}
export function play(name){
  if(!ctx||muted||ctx.state!=='running'||document.hidden&&!['turn','offer','tick','tock','win'].includes(name))return
  sounds[name]()
}
