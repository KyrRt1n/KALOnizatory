import {graph,names,pips,spots,jungle,river,robberTiles} from './rules.mjs'

export const colors=['#d92b3a','#2352e0','#e06a00','#8a35cf','#00907f','#e0378c']
export const resourceColors=['#1c8248','#6f7f99','#eba914','#cf5229','#7fb52c']
const ink='#14213d',sand='#f8e2ab',sea='#2a9bd0'
const w=Math.sqrt(3)*27
const hex=`M0-54L${w}-27V27L0 54L${-w} 27V-27Z`
const f=(d,fill,extra='')=>`<path d="${d}" fill="${fill}" ${extra}/>`
const s=(d,color,width,extra='')=>`<path d="${d}" fill="none" stroke="${color}" stroke-width="${width}" ${extra}/>`
const c=(x,y,r,fill,extra='')=>`<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" ${extra}/>`
const at=(x,y,art,k=1,extra='')=>`<g transform="translate(${x} ${y})${k===1?'':` scale(${k})`}" ${extra}>${art}</g>`

// Icons are drawn in a 24x24 box with currentColor so they work on any background.
const icons={
  r0:f('M12 .8L18 8.5h-3.2L20 15h-3.5L21.5 20.5H2.5L7.5 15H4l5.2-6.5H6z','currentColor')+f('M10.3 20h3.4v3.6h-3.4z','currentColor'),
  r1:f('M2 18l4-9 5-4 5 2 6 11-4 2H5z','currentColor')+f('M11 5l5 2-3 5zM6 9l4 5-3 6H5l-3-2zM13 12l9 6-4 2h-7z','#0003'),
  r2:s('M12 22V8','currentColor',1.8,'stroke-linecap="round"')+[0,1,2].map(i=>f(`M12 ${19-i*4.6}q-6-.4-6-6 5.6 0 6 6zM12 ${19-i*4.6}q6-.4 6-6-5.6 0-6 6z`,'currentColor')).join('')+f('M12 9q-3-3 0-7.5 3 4.5 0 7.5z','currentColor'),
  r3:f('M7.2 4.5h9.6v6H7.2zM2 12h9.3v6.5H2zM12.7 12H22v6.5h-9.3z','currentColor')+f('M7.2 8.7h9.6v1.8H7.2zM2 16.6h9.3v1.9H2zM12.7 16.6H22v1.9h-9.3z','#0003'),
  r4:c(8,11.5,4.5,'currentColor')+c(12.5,9.5,4.6,'currentColor')+c(16,12.5,4.2,'currentColor')+c(11.5,13.5,4.6,'currentColor')+s('M9 16v5M14.5 16v5','currentColor',2,'stroke-linecap="round"')+f('M16.5 8q5-1.5 5.5 2t-3.5 3.5q-2.5-2-2-5.5z',ink),
  road:s('M4 20L20 4','currentColor',5.5,'stroke-linecap="round"'),
  house:f('M12 3l9 8h-2.5v9.5h-13V11H3z','currentColor')+f('M10 14h4v6.5h-4z','#0004'),
  city:f('M2.5 21V11.5L7 7l3.5 3.5V3L15 1l4.5 2v7.5h2V21z','currentColor')+f('M5.5 14h3v3h-3zM13.5 6h3v3h-3zM13 14h4v7h-4z','#0004'),
  card:f('M6 1.5h12q2 0 2 2v17q0 2-2 2H6q-2 0-2-2v-17q0-2 2-2z','currentColor')+'<text x="12" y="17.5" text-anchor="middle" style="font:900 15px Rubik,sans-serif" fill="#0007">?</text>',
  hand:f('M3.5 7.5l8-3 6 14.5-8 3z','currentColor','opacity=".55"')+f('M10 3h9.5q1 0 1 1v14.5q0 1-1 1H10q-1 0-1-1V4q0-1 1-1z','currentColor'),
  knight:f('M12 1.5q7 0 7 8v4h-3.5v-2.5h-7V13.5H5v-4q0-8 7-8z','currentColor')+f('M5 14.5h4V17h6v-2.5h4V18q-3 4.5-7 4.5T5 18z','currentColor')+f('M11.2 3h1.6v7h-1.6z','#0005'),
  length:s('M3 19l5-6 6 2 7-10','currentColor',4,'stroke-linecap="round" stroke-linejoin="round"'),
  swap:s('M4 8h14M14 3.5L18.5 8 14 12.5M20 16H6M10 11.5L5.5 16l4.5 4.5','currentColor',2.6,'stroke-linecap="round" stroke-linejoin="round"'),
  any:c(6,6,3.5,'currentColor')+c(18,6,3.5,'currentColor')+c(12,12,3.5,'currentColor')+c(6,18,3.5,'currentColor')+c(18,18,3.5,'currentColor'),
  roads:s('M2.5 15L10 4.5M13 20.5L21.5 9','currentColor',5,'stroke-linecap="round"')+s('M15 3.5h6M18 .8v5.4','currentColor',2,'stroke-linecap="round"'),
  plenty:f('M3.5 6h8q1.5 0 1.5 1.5v11q0 1.5-1.5 1.5h-8Q2 20 2 18.5v-11Q2 6 3.5 6z','currentColor','opacity=".6"')+f('M9.5 3.5h8Q19 3.5 19 5v11q0 1.5-1.5 1.5h-8Q8 17.5 8 16V5q0-1.5 1.5-1.5z','currentColor')+s('M13.5 7.5v6M10.5 10.5h6','#0008',2,'stroke-linecap="round"'),
  monopoly:f('M9 8h6v8H9z','currentColor')+s('M12 .8v4M12 23.2v-4M.8 12h4.5M23.2 12h-4.5','currentColor',2,'stroke-linecap="round"')+f('M9 3.5h6L12 7zM9 20.5h6L12 17zM3.8 9v6L7.5 12zM20.2 9v6L16.5 12z','currentColor'),
  find:s('M12 2.6a9.4 9.4 0 1 0 .01 0z','currentColor',2.6)+f('M16.8 7.2l-3 6.6-6.6 3 3-6.6z','currentColor')+c(12,12,1.5,'#0006'),
  anchor:c(12,4.6,2.6,'none','stroke="currentColor" stroke-width="2.4"')+s('M12 7.5V21M7 11h10M3.5 14q1 7 8.5 7t8.5-7','currentColor',2.6,'stroke-linecap="round"'),
  vp:f('M12 2l3 6.6 7.2.8-5.4 4.8 1.6 7.1L12 17.6l-6.4 3.7 1.6-7.1L1.8 9.4 9 8.6z','currentColor')
}
export const sprite=`<svg width="0" height="0" style="position:absolute" aria-hidden="true">${Object.entries(icons).map(([id,art])=>`<symbol id="i-${id}" viewBox="0 0 24 24">${art}</symbol>`).join('')}</svg>`
export const icon=(id,size=20)=>`<svg class="icon" width="${size}" height="${size}" aria-hidden="true"><use href="#i-${id}"/></svg>`
const mark=(id,x,y,size,color)=>`<svg x="${x-size/2}" y="${y-size/2}" width="${size}" height="${size}" viewBox="0 0 24 24" color="${color}">${icons[id]}</svg>`

// Terrain. The lower middle stays clear for the number token.
const pine=(x,y,k)=>at(x,y,f('M-2-3h4v6h-4z','#5b3a1e')+f('M0-31L10-14H5L13-2H-13L-5-14H-10Z','#0f6636')+f('M0-31L10-14H5L13-2H0Z','#0b532b'),k)
const peak=(x,y,k)=>at(x,y,f('M-26 0L-4-38 4-34 26 0Z','#6a7992')+f('M-4-38L4-34 26 0H4L-1-16Z','#54627b')+f('M-4-38L4-34 11-23 5-25 1-19-4-25-11-26Z','#fff'),k)
const ear=(x,y,k)=>at(x,y,s('M0 4V-12','#b97a0a',2)+[0,1,2].map(i=>f(`M0 ${-4-i*6}q-7-1-7-7 6 0 7 7q1-7 7-7 0 6-7 7z`,'#ffe07a')).join('')+f('M0-20q-4-4 0-10 4 6 0 10z','#ffe07a'),k)
const bricks=(x,y,k)=>at(x,y,[[-8,-14],[-17,-6],[1,-6]].map(([a,b])=>f(`M${a} ${b}h16v7h-16z`,'#f39a6d')+f(`M${a} ${b+5}h16v2h-16z`,'#a63b18')).join(''),k)
const sheep=(x,y,k)=>at(x,y,s('M-6 4v8M6 4v8',ink,3)+c(-7,0,7,'#fff')+c(0,-4,8,'#fff')+c(7,0,7,'#fff')+c(0,3,7,'#fff')+f('M9-8q8-2 9 3t-6 5q-4-3-3-8z',ink)+c(14,-4,1.2,'#fff'),k)
const tuft=(x,y)=>s(`M${x-4} ${y-5}L${x} ${y}L${x+4} ${y-5}M${x} ${y-7}V${y}`,'#74a827',2)
const scenes=[
  ['#26964f',f('M-47-27L0-54 47-27V-14Q0-34-47-10Z','#2fa65b')+pine(-29,-12,.72)+pine(27,-14,.72)+pine(-10,-20,.78)+pine(11,-14,.92)+pine(-36,16,.8)+pine(36,18,.8)+pine(-20,38,.55)+pine(21,40,.55)],
  ['#a3b0c3',f('M-47 27V8Q-20-8 0 4T47 2V27L0 54Z','#8e9cb2')+peak(-19,-8,.72)+peak(23,-6,.66)+peak(3,-3,.96)+f('M-40 22l6-9 7 3 4 8-8 5zM30 27l4-8 8 1 2 6-8 5z','#6a7992')],
  ['#f6be35',[-34,-17,0,17,34,51].map(y=>s(`M-50 ${y}Q-10 ${y-18} 50 ${y-4}`,'#e5a218',5)).join('')+ear(-26,-10,.85)+ear(-9,-18,.95)+ear(9,-18,.95)+ear(26,-10,.85)+ear(-37,20,.75)+ear(37,20,.75)],
  ['#de6237',f('M-47-10Q-24-36 0-14 22-42 47-14V27L0 54-47 27Z','#c94f26')+f('M-47 10Q-20-6 0 12T47 8V27L0 54-47 27Z','#b9441d')+bricks(-15,-14,.86)+bricks(18,-10,.86)+bricks(1,-30,.7)],
  ['#a9d84e',f('M-47 27V6Q-14-10 12 4T47-2V27L0 54Z','#97c93d')+sheep(-17,-20,.95)+sheep(20,-13,.8)+tuft(2,-34)+tuft(-36,2)+tuft(38,8)+tuft(-26,31)+tuft(24,33)],
  ['#f0d79c',f('M-47-6Q-20-24 4-8T47-12V27L0 54-47 27Z','#e6c684')+f('M-47 16Q-16 0 8 14T47 10V27L0 54-47 27Z','#dab56c')+s('M-20-8V-34M-20-18h-8v-8M-20-14h8v-10','#3f9154',5,'stroke-linecap="round" stroke-linejoin="round"')+f('M12-12l7-9 9 3 4 7z','#c79f57')]
]
const palm=(x,y,k)=>at(x,y,s('M0 0Q-4-14 2-26','#7a5230',4,'stroke-linecap="round"')+[[-17,-24],[-13,-37],[4,-42],[18,-34],[18,-21]].map(([a,b])=>f(`M2-27Q${a/2-2} ${b-6} ${a} ${b}Q${a/2+3} ${b+7} 2-27Z`,'#1f8f5b')).join('')+c(1,-25,2.4,'#7a5230'),k)
const wild=['#0f7a63',f('M-47-14Q-22-32 0-16T47-18V27L0 54-47 27Z','#0c6a56')+f('M-47 14Q-18-2 6 12T47 8V27L0 54-47 27Z','#095a49')+palm(-24,4,.86)+palm(23,2,.92)+f('M-9-14h18v5H-9zM-13-9h26v5h-26zM-6-20H6v6H-6z','#c9b98a')+f('M-2.5-9h5v5h-5z','#5b5133')]
const nugget=(x,y,k)=>at(x,y,f('M-8 4L-5-5 3-7 9-1 7 6-3 8Z','#ffd84a')+f('M-5-5L3-7 9-1 1 0Z','#fff0a3'),k)
const gold=['#c99643',f('M-47-10Q-20-28 0-12T47-16V27L0 54-47 27Z','#b98434')+f('M-47 14Q-16-4 8 12T47 8V27L0 54-47 27Z','#a67329')+nugget(-22,-14,1.1)+nugget(20,-20,1.2)+nugget(0,-30,.9)+nugget(-30,14,.8)+nugget(31,12,.9)+nugget(-2,24,1)]
const waves=[[-22,-20],[4,-4],[-24,12],[2,28]].map(([x,y])=>s(`M${x-10} ${y}q5-6 10 0t10 0 10 0`,'#a5dcf3',3,'stroke-linecap="round" opacity=".8"')).join('')
const token=n=>{
  const red=n===6||n===8,color=red?'#d3202f':ink,k=pips(n)
  return c(0,14,17,'#fff')+`<text x="0" y="19" text-anchor="middle" class="token" fill="${color}">${n}</text>`+Array.from({length:k},(_,i)=>c((i-(k-1)/2)*4.2,25,1.5,color)).join('')
}

export function bounds(map){
  // Open sea around the land does not make the land smaller on screen.
  const land=graph(map).centers.filter((_,i)=>map[i].type!==6),xs=land.map(p=>p.x),ys=land.map(p=>p.y),m=62
  const x=Math.min(...xs)-w-m,y=Math.min(...ys)-54-m
  return [x,y,Math.max(...xs)+w+m-x,Math.max(...ys)+54+m-y]
}

// Sea, land and ports only change with the map.
export function terrain(g){
  const {vertices,edges,centers,coasts}=graph(g.map),jungleTile=jungle(g),path=river(g)
  const shore=coasts.map(loop=>'M'+loop.map(i=>{const v=vertices[edges[i].a];return v.x+' '+v.y}).join('L')+'Z').join('')
  const land=g.map.map((t,i)=>{
    if(t.type===6)return ''
    const [base,art]=i===jungleTile?.tile?wild:i===path?.[2]?gold:scenes[t.type]
    const title=i===jungleTile?.tile?'<title>Джунгли: находки для гэмблы</title>':i===path?.[2]?'<title>Золотой прииск: постройка здесь даёт ещё одно очко</title>':''
    return `<g transform="translate(${centers[i].x} ${centers[i].y})">${title}${f(hex,base)}<g clip-path="url(#hex)">${art}</g></g>`
  }).join('')
  const tokens=g.map.map((t,i)=>{const n=i===jungleTile?.tile?jungleTile.number:t.number;return n?at(centers[i].x,centers[i].y,token(n)):''}).join('')
  let water=''
  if(path){
    // From the mountains through the forest to the mine, with gentle bends. It stays above the number tokens.
    const [m,k,e]=path.map(i=>centers[i]),dx=(k.x-m.x)/92,dy=(k.y-m.y)/92,bend=(p,q,n)=>`${(p.x+q.x)/2-dy*n} ${(p.y+q.y)/2-14+dx*n}`
    const d=`M${m.x} ${m.y-14}Q${bend(m,k,16)} ${k.x} ${k.y-14}T${e.x} ${e.y-14}`
    water=s(d,'#1f7fb0',17,'stroke-linecap="round"')+s(d,'#4db6e6',12,'stroke-linecap="round"')+s(d,'#a5dcf3',2.5,'stroke-linecap="round" stroke-dasharray="9 12"')
  }
  const grid=edges.map(({a,b})=>`M${vertices[a].x} ${vertices[a].y}L${vertices[b].x} ${vertices[b].y}`).join('')
  const ports=g.ports.map(({edge,give})=>{
    const p=vertices[edges[edge].a],q=vertices[edges[edge].b],mx=(p.x+q.x)/2,my=(p.y+q.y)/2
    const x=mx+(q.y-p.y)*.78,y=my+(p.x-q.x)*.78,any=give===5
    const label=any?'Порт: любой ресурс 3 к 1':`Порт: ${names[give].toLowerCase()} 2 к 1`
    return `<g><title>${label}</title>${s(`M${p.x} ${p.y}L${x} ${y}L${q.x} ${q.y}`,'#8a5a2b',6)}${s(`M${p.x} ${p.y}L${x} ${y}L${q.x} ${q.y}`,sand,3,'stroke-dasharray="3 3"')}
      ${c(x,y,21,any?'#fff':resourceColors[give],`stroke="${any?ink:'#fff'}" stroke-width="2.5"`)}${any?'':mark('r'+give,x,y-6,17,'#fff')}<text x="${x}" y="${y+(any?5:14)}" text-anchor="middle" class="${any?'ratio big':'ratio'}" fill="${any?ink:'#fff'}">${any?'3:1':'2:1'}</text></g>`
  }).join('')
  return `<defs><clipPath id="hex"><path d="${hex}"/></clipPath></defs>
    ${s(shore,'#3fabdc',74)}${s(shore,'#62bfe6',44)}${g.map.map((t,i)=>t.type===6?at(centers[i].x,centers[i].y,waves):'').join('')}${ports}${s(shore,sand,20)}${land}${s(grid,sand,5)}${water}${tokens}`
}

const piece={
  house:color=>f('M-12 10V-3L0-14 12-3V10Z',color,`stroke="${ink}" stroke-width="2.5"`)+f('M-15-2L0-16 15-2 11 1 0-9-11 1Z','#fff',`stroke="${ink}" stroke-width="2"`),
  city:color=>f('M-18 12V-3L-9-12 0-3V-19L8-26 17-19V12Z',color,`stroke="${ink}" stroke-width="2.5"`)+f('M-21-2L-9-14 1-4-2 0-9-7-18 1ZM-3-17L8-28 20-17 16-14 8-21 0-14Z','#fff',`stroke="${ink}" stroke-width="2"`)+f('M-12 2h6v6h-6zM5-9h6v6H5z','#fff')
}
// The robber piece: the president of Ukraine in his olive sweatshirt, with the trident on the chest.
const bust='M-17 14Q-18-5-6-8L0-6 6-8Q18-5 17 14Z',head='M-10-22Q-10-34 0-34T10-22Q10-9 0-7-10-9-10-22Z'
const robber=at(0,0,s(bust+head,'#fff',7,'stroke-linejoin="round"')+f(bust,'#5f6e3c',`stroke="${ink}" stroke-width="2"`)+s('M-11 14V5M11 14V5','#48552c',1.6)
  +f('M-5-9H5L4-4Q0-1-4-4Z','#d99f78')+s('M-6-7.5Q0 0 6-7.5','#48552c',2.2)+s('M-3.5 2V8H3.5V2M0 1V11','#ffd23c',1.7,'stroke-linejoin="round" stroke-linecap="round"')
  +c(-10,-20,2.2,'#e5ae88')+c(10,-20,2.2,'#e5ae88')+f(head,'#f0bf98',`stroke="${ink}" stroke-width="1.8"`)
  +f('M-9.2-19Q-7.5-15.5-4.5-16 0-17.2 4.5-16 7.5-15.5 9.2-19 9-9.5 0-7.9-9-9.5-9.2-19Z','#a07a60')+s('M-3.2-13.2Q0-11 3.2-13.2','#6b4433',1.5,'stroke-linecap="round"')
  +f('M-9.8-20Q-12-30-7.5-33.5-3-37.5 3-36 10.5-35 10.8-28 11-24 9.8-20L8.6-25.5Q7-29 3.5-28.2-1-30-4.5-28-7.5-28-8.6-25.5Z','#4a352a',`stroke="${ink}" stroke-width="1.2" stroke-linejoin="round"`)+s('M-4-33Q0-35 4-32.5','#6a4d3d',1.4,'stroke-linecap="round"')
  +s('M-6.6-23.8Q-4.5-25.3-2.3-24.5M6.6-23.8Q4.5-25.3 2.3-24.5','#4a352a',1.4,'stroke-linecap="round"')+c(-4.2,-21.3,1.25,ink)+c(4.2,-21.3,1.25,ink)+s('M0-21L-1-17.9H.8','#d99f78',1.2,'stroke-linecap="round"'),.9)
const spot=(key,x,y,art,label,chosen,r=26)=>`<g transform="translate(${x} ${y})" data-spot="${key}" class="spot${chosen?' chosen':''}" role="button" tabindex="0" aria-label="${label}">${c(0,0,r,'transparent')}${art}</g>`

// Everything that changes during play. ui: {me, mode, chosen, fresh:Set, lit}
export function pieces(g,ui){
  const {vertices,edges,centers}=graph(g.map)
  const {me,mode,chosen,fresh}=ui,dot=ui.dot||1
  const mine=colors[me]
  let out=''
  if(g.phase==='lobby'){
    // While the host or a guest drags the size slider, the starting crossroads show the real dots.
    const banks=river(g)||[]
    if(ui.preview)for(const v of vertices)if(!v.tiles.some(t=>banks.includes(t)))out+=`<g transform="translate(${v.x} ${v.y})" pointer-events="none">${c(0,0,7*dot,mine)}${c(0,0,3.6*dot,'#fff')}</g>`
    return out
  }
  const wildTile=jungle(g)
  if(ui.lit)g.map.forEach((t,i)=>{if((i===wildTile?.tile?wildTile.number:t.number)===ui.lit&&i!==g.robber)out+=`<g transform="translate(${centers[i].x} ${centers[i].y})" class="lit">${s(hex,'#fff',7,'stroke-linejoin="round"')}</g>`})
  const r=centers[g.robber]
  if(r)out+=`<g transform="translate(${r.x} ${r.y})">${f(hex,'#14213d66')}</g>`
  const line=(i,art,cls='')=>{
    const p=vertices[edges[i].a],q=vertices[edges[i].b]
    return `<g transform="translate(${(p.x+q.x)/2} ${(p.y+q.y)/2}) rotate(${Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI})"><g class="${cls}">${art}</g></g>`
  }
  const road=color=>s('M-18 0H18',ink,13,'stroke-linecap="round"')+s('M-18 0H18',color,8,'stroke-linecap="round"')
  g.roads.forEach((owner,i)=>{if(owner!==null)out+=line(i,road(colors[owner]),fresh.has('edge-'+i)?'pop':'')})
  if(mode==='road')for(const i of spots(g,me,'road')){
    const p=vertices[edges[i].a],q=vertices[edges[i].b],key='edge-'+i
    const angle=Math.atan2(q.y-p.y,q.x-p.x)*180/Math.PI
    out+=spot(key,(p.x+q.x)/2,(p.y+q.y)/2,`<g transform="rotate(${angle})">${s('M-15 0H15',mine,13,'stroke-linecap="round" class="halo"')}${s('M-15 0H15','#fff',7,'stroke-linecap="round" class="core"')}</g>`,'Построить дорогу',chosen===key,23)
  }
  g.houses.forEach((h,i)=>{
    const {x,y}=vertices[i]
    if(h)out+=at(x,y,`<g class="${fresh.has('vertex-'+i)?'pop':''}">${piece[h.city?'city':'house'](colors[h.owner])}</g>`)
  })
  if(mode==='house'||mode==='city')for(const i of spots(g,me,mode)){
    const {x,y}=vertices[i],key='vertex-'+i
    out+=spot(key,x,y,mode==='city'?c(0,-2,23,'none',`stroke="#fff" stroke-width="5" class="halo"`)+`<g class="ghost">${piece.city(mine)}</g>`:c(0,0,7*dot,mine,'class="halo"')+c(0,0,3.6*dot,'#fff','class="core"')+`<g class="ghost">${piece.house(mine)}</g>`,mode==='city'?'Построить город':'Построить поселение',chosen===key)
  }
  if(r)out+=at(r.x-26,r.y+15,`<g class="${fresh.has('robber')?'pop':''}">${robber}</g>`)
  if(mode==='robber')for(const i of robberTiles(g)){
    const key='tile-'+i,t=g.map[i]
    out+=`<g transform="translate(${centers[i].x} ${centers[i].y})" data-spot="${key}" class="spot tile${chosen===key?' chosen':''}" role="button" tabindex="0" aria-label="Поставить грабителя: ${t.number||'пустыня'}">${f(hex,'transparent')}${s(hex,'#fff',5,'class="edge"')}<g class="ghost" transform="translate(-26 15)">${robber}</g></g>`
  }
  return out
}
export {sea}
