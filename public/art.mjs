import {graph,build} from './rules.mjs'

const ink='#263d3b', cream='#fff4d6'
const h=Math.sqrt(3)*27
const tile=`M0 -54L${h} -27V27L0 54L${-h} 27V-27Z`
const path=(d,fill='none',stroke='none',width=1,extra='')=>`<path d="${d}" fill="${fill}" stroke="${stroke}" stroke-width="${width}" ${extra}/>`
const ring=(r,c,st='none',sw=1,x=0,y=0)=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${c}" stroke="${st}" stroke-width="${sw}"/>`
const at=(x,y,s,art,r=0)=>`<g transform="translate(${x} ${y}) rotate(${r}) scale(${s})">${art}</g>`
const use=id=>`<use href="#atlas-${id}"/>`
const arr=(n,f)=>Array.from({length:n},(_,i)=>f(i)).join('')
const text=(y,size,value,c=ink)=>`<text x="0" y="${y}" text-anchor="middle" style="font:600 ${size}px Georgia,serif;letter-spacing:0;fill:${c}">${value}</text>`
const pine=path('M-10 1Q0 -3 17 0Q10 3 -10 1','#384b3040')+path('M0 0V-14','none',ink,2.1)+path('M-12 -4L-5 -14L-10 -12L-4 -22L-7 -21L0 -37L7 -22L4 -23L10 -13L6 -14L12 -5L5 -6L7 -3L0 -5L-7 -3L-5 -6Z','#377552','#223d37',1.2)+path('M0 -36L0 -6L-7 -4L-4 -8L-10 -5L-4 -15L-9 -13L-3 -24L-6 -22Z','#8fa957')+path('M1 -24L5 -20M1 -20L6 -16M-1 -16L9 -10M1 -12L10 -6M-2 -8L-8 -5M-1 -20L-6 -15','none','#193e34',1.2)
const peak=path('M-33 0L-24 -12L-18 -16L-13 -26L-9 -28L0 -45L6 -34L12 -31L23 -12L30 -8L35 -1L22 0L18 -4L16 -1L4 0L0 -3L-5 -1L-12 -2L-17 0Z','#fff0cf','#303c42',1.5)+path('M0 -43L5 -33L11 -30L23 -10L31 -4L32 -2L18 -6L16 -3L2 -2L-3 -7L-6 -4L-12 -3L-6 -14L-7 -17L0 -30L-4 -29Z','#65747a')+path('M-12 -25L-4 -31L-5 -26L1 -33L4 -26L6 -30L17 -21L10 -24L13 -15L7 -20L4 -17L0 -25L-8 -20L-5 -24Z','#fff7df')+path('M1 -26L9 -11L7 -12L12 -6M11 -19L18 -8M-2 -19L-7 -11L-6 -10L-12 -5M1 -16L4 -10M-1 -11L3 -5M-14 -19L-22 -9M-17 -13L-25 -5M-15 -13L-20 -7M-14 -9L-16 -6','none','#344851',1.25)
const mill=path('M-14 0L-9 -30H9L14 0Q3 5 -14 0Z','#fff0c7','#584031',1.5)+path('M3 1L3 -31H9L13 -1Z','#ba7652')+path('M-15 -28L-13 -34L0 -44L13 -34L15 -28Z','#ae4c2d','#523828',1.8)+path('M-7 0V-8Q-3 -12 0 -8V1M6 -15V-20M8 -14V-20','none','#53382b',2.5)+at(0,-29,1,arr(4,i=>at(0,0,1,path('M0 0V-26H6V-8H0','#fff1ba','#573924',1.6)+path('M1 -21H6M1 -16H6M1 -12H6','none','#976633'),i*90))+ring(3,'#95613d',ink,1.2),33)
const wheat=path('M0 2Q1 -14 -2 -23M0 -3Q-7 -5 -6 -10M1 -8Q6 -10 5 -15','none','#84552b',1.5)+arr(4,i=>at(-1-i*.24,-13-i*3,1,path('M0 0Q-5 -1 -4 -6Q-1 -5 0 0Q1 -5 4 -6Q5 -2 0 0','#ffdf73','#95632b',.85)))
const fields=path('M-39 1Q-18 -12 8 -6T40 -7V14Q17 1 3 10T-38 10Z','#d59a43')+path('M-39 1Q-18 -12 8 -6T40 -7M-38 8Q-24 -3 -12 -2M-31 10Q-16 0 -7 1M19 3L37 9M23 -1L39 4','none','#825c38',1.1)+path('M-36 19Q-9 -2 37 19M-30 21Q-8 5 30 22M-21 24Q-7 13 20 25M-14 28Q-3 21 11 29','none','#ac7736',1.7)
const terrainDefs=[pine,peak,mill,wheat,fields]
const waves=path('M-12 0Q-8 2 -4 0T4 0T12 0M-6 4Q-2 6 4 4','none','#588b99',1.1)
const compass=ring(34,'none','#456c73',1)+ring(28,'none','#456c73',.75)+arr(8,k=>at(0,0,k%2?.64:1,path('M0 -43L7 0H-7Z','#e6e4c8','#315557',1)+path('M0 -43L7 0H0Z','#315557'),45*k))+ring(5,cream,ink,1)+text(-48,14,'С')
const ship=path('M-26 2L30 0L20 12L-18 13Z','#a25735',ink,1.8)+path('M-24 6L23 5M-19 10L19 9M-6 4V-44M-18 -31L-26 5M-6 -38L23 3','none',ink,1.5)+path('M-7 -34Q-17 -20 -36 -1L-8 -4ZM-3 -36Q10 -27 22 -5L-3 -3Z',cream,ink,1.4)+path('M-3 -34Q4 -19 5 -4M-12 -27Q-18 -14 -27 -4','none','#af9670',1.4)+path('M-6 -44L-25 -41L-6 -37Z','#a53221',ink,1)+at(-14,15,1,waves)+at(12,16,1,waves)
const anchor=path('M0 -7V11M-8 -3H8M-12 2Q-10 10 0 11Q10 10 12 2M-13 7L-12 1L-7 5M7 5L12 1L13 7','none',ink,2.6)+ring(3,'none',ink,2,0,-10)
const defs=`<defs>${[...terrainDefs,waves,compass,ship,anchor].map((art,i)=>`<g id="atlas-${i}">${art}</g>`).join('')}
<pattern width="63" height="47" patternUnits="userSpaceOnUse" id="atlas-grain">${arr(76,k=>ring((k%4+1)*.21,k%3?'#62420e25':'#fffdd078','none',0,(k*k*11)%63,k*31%47))}</pattern>
<pattern width="13" height="13" patternUnits="userSpaceOnUse" id="atlas-grass">${path('M2 6L4 8L5 4','none','#506a4045',.9)}</pattern>
</defs>`
const sheep=path('M-10 6V14M8 6V14','none',ink,4)+ring(10,cream,ink,1.6,-6,0)+ring(11,cream,ink,1.6,5,0)+ring(8,cream,ink,0,0,1)+ring(7,ink,ink,1,12,-3)+ring(1.6,cream,'none',0,13,-5)
const brick=path('M-12 -5L1 -10L12 -6V4L-1 9L-12 4Z','#ae4d2c',ink,1.5)+path('M-12 -5L-1 0L12 -6L1 -10Z','#faab68',ink,1)+path('M-1 0V9','none',ink)
const clay=at(-10,5,1,brick)+at(10,5,1,brick)+at(0,-5,1,brick)
function land(type,index){
 if(type===3)return path(tile,'#e59567')+path(tile,'url(#atlas-grain)')+path('M-37 8L-22 -18L-10 -24L4 -6L19 -19L33 8Z','#bc603b','#81381f',1.5)+at(0,9,1.14,clay)
 if(type===4)return path(tile,'#c5d991')+path(tile,'url(#atlas-grass)')+at(-12,-10,.88,sheep)+at(11,10,1,sheep)

 const k=index*97%13
 const base=[['#a3bb73','#abc478','#93b46b'],['#c3c5b2','#b6c0ae','#d5cbb1'],['#efbf61','#edc76b','#e6b657']][type][k%3]
 const flip=k%2?1:-1
 const forest=[[-21,-2,.78],[4,-8,.78],[18,3,.92],[-4,9,1.2],[-22,18,.65],[16,20,.68],[-4,27,.66]]
 const scene=[
 forest.map(([x,y,s],i)=>at(x+Math.sin(k*i)*4,y+Math.cos(i*k)*4,s*(1+.1*Math.sin(i+k)),use(0))).join(''),
 at(-14,6,.66,use(1))+at(4-k/2,13,1.11,use(1))+at(17,20,.57,use(1))+at(-22,19,.42,use(0))+at(-12,22,.32,use(0)),
 use(4)+at(5-k*.5,11,.82,use(2))+at(-22,16,.93,use(3),-16)+at(-14,14,.72,use(3),-8)+at(23,16,.9,use(3),14)+at(17,19,.68,use(3))
 ][type]
 return path(tile,base)+path(tile,type===0?'url(#atlas-grass)':'url(#atlas-grain)')+`<g transform="scale(${flip} 1)">${scene}</g>`
}

const colors=['#c23422','#185bbe','#f49b08','#9045b3','#008970','#d52870']
const label=['Дерево','Камень','Зерно','Глина','Овцы','Любой ресурс']
function house(house){
 const c=colors[house.owner]
 return house.light?
 path('M-12 8L-7 -16H7L12 8L0 11Z',c,ink,2)+path('M-9 -6L8 -10L10 -4L-10 0Z',cream)+path('M-8 -16V-25H8V-16Z','#ffdc65',ink,2)+path('M-11 -25L0 -33L11 -25Z',c,ink,2)+path('M-11 -16H11M0 10V4','none',ink,3):
 path('M-12 -3V8H12V-3L0 -14Z',c,ink,2)+path('M-16 -2L0 -17L16 -2L12 0L0 -11L-12 0Z',cream,ink,2)+path('M-3 8V1H3V8',ink)
}
function interactive(key,title,active,art,radius=18){
 return `<g data-pick="${key}" class="map-pick" role="button" aria-label="${title}" tabindex="0"><title>${title}</title>${ring(radius,'transparent')}${ring(radius-2,'none',active?'#142831':'transparent',active?4:0)}${art}<circle class="pick-focus" r="${radius-2}" fill="none" stroke="${cream}" stroke-width="2" opacity="${active?1:0}"/></g>`
}
const plus=ring(10,cream,ink,2)+path('M-4 0H4M0 -4V4','none',ink,2.5)
function board(g,selected='',me=-1){
 const {vertices,edges,centers,coast}=graph(g.map)
 const shore='M'+coast.map(i=>{const v=vertices[edges[i].a];return `${v.x} ${v.y}`}).join('L')+'Z'
 const turn=g.phase==='play'&&g.turn===me&&g.actions>0&&!g.mustRoll
 const sea=arr(80,k=>at((k*1223)%723-362,(k*367)%691-345,.6+k%3*.19,use(5)))+at(-299,-266,1.12,use(6))+at(299,276,1.16,use(7))+at(294,-279,.69,use(7))
 const sailing=path(shore,'none','#72acb8',56)+path(shore,'none','#a9ced4',54)+path(shore,'none','#528d99',35)+path(shore,'none','#86babe',33)+path(shore,'none','#d6e7cd',20)+path(shore,'none','#426568',12)+path(shore,'none','#fff1cb',9)
 function numbered(t,i){
   const active=!g.mustRoll&&g.dice?.includes(t.number)
   const token=ring(13,active?'#9b2715':cream,ink,1.6)+text(6,18,t.number,active?'#fff':ink)
   return land(t.type,i)+(active?path(tile,'#fff08333','#a63417',5):'')+at(0,21,1,token)
 }
 const ground=g.map.map((t,i)=>at(centers[i].x,centers[i].y,1,numbered(t,i))).join('')
 let lines='',moves='',roads='',nodes='',sites='',ports=''
 edges.forEach(({a,b},i)=>{
  const p=vertices[a],q=vertices[b],x=(p.x+q.x)/2,y=(p.y+q.y)/2
  lines+=`M${p.x} ${p.y}L${q.x} ${q.y}`
  const road=g.roads?.[i]
  const angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI
  if(road!=null)roads+=at(x,y,1,path('M-22 0H22','none',ink,11)+path('M-22 0H22','none',colors[road],7)+path('M-21 -2H21','none','#ffffff88',1.4),angle)
  else if(turn){
   const plan=build(g,me,'edge',i),key='edge-'+i
   if(plan)moves+=at(x,y,1,interactive(key,plan.name,selected===key,at(0,0,1,path('M-14 0H14','none',ink,9)+path('M-14 0H14','none',cream,5),angle)+at(0,0,.85,plus),14))
  }
 })
 vertices.forEach(({x,y},i)=>{
  const h=g.houses?.[i],plan=turn&&build(g,me,'vertex',i),key='vertex-'+i
  if(!h)nodes+=at(x,y,1,ring(3.6,cream,'#6a6045',1.1))
  if(plan)sites+=at(x,y,1,interactive(key,plan.name,selected===key,h?house(h)+at(9,-9,.62,plus):g.setup?ring(7,selected===key?colors[me]:cream,ink,1.5):ring(13,colors[me],ink,1.6)+plus,20))
  else if(h)sites+=at(x,y,1,house(h))
 })
 for(const [i,{edge,give}] of (g.ports||[]).entries()){
  const {a,b}=edges[edge],p=vertices[a],q=vertices[b],x=(p.x+q.x)/2,y=(p.y+q.y)/2
  const ex=x+(q.y-p.y)*.91,ey=y+(p.x-q.x)*.91,key='port-'+i
  const rate=give===5?'3:1':'2:1'
  const badge=[at(0,3,.64,use(0)),at(0,2,.44,use(1)),at(0,3,.79,use(3)),at(0,-6,.58,clay),at(0,-6,.64,sheep),at(0,-6,.77,use(8))][give]
  const active=[a,b].some(v=>g.houses?.[v]?.owner===me)
  ports+=path(`M${p.x} ${p.y}L${ex} ${ey}L${q.x} ${q.y}`,'none','#345760',1.6,'stroke-dasharray="4 3"')
  const token=ring(23,active?'#ffdf8b':cream,ink,2)+ring(20,'none','#978767',.7)+badge+text(16,15,rate)
  ports+=at(ex,ey,1,g.phase==='play'?interactive(key,`${label[give]} ${rate}`,selected===key,token,27):token)
 }
 return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="-375 -363 750 726" aria-label="Морская карта" stroke-linejoin="round" stroke-linecap="round">
 <style>.map-pick{cursor:pointer;outline:none}.map-pick:focus-visible .pick-focus,.map-pick:hover .pick-focus{opacity:1;stroke:#152834;stroke-width:3}</style>
 ${defs}<g opacity=".72">${sea}</g>${sailing}${ground}${path(lines,'none','#706344',5.5)}${path(lines,'none','#fae4b4',4)}${path(lines,'none','#99784d',1,'stroke-dasharray="1 5"')}${ports}${roads}${nodes}${moves}${sites}</svg>`
}

export {board,colors}
