// Pointy-top hexagons. Lattice coordinates avoid using rounded floats as IDs.
const dx = Math.sqrt(3) * 27
export const WATER=6
// Neighbour across each side of a hexagon, in the order of its corners.
const across = [[1,-1],[1,0],[0,1],[-1,1],[-1,0],[0,-1]]
const offsets = [[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]]
export function geo(map) {
  const vertices = [], edges = [], centers = []
  const points = new Map(), segments = new Map()
  // Water touching the rim of the map is the sea, enclosed water is a lake. Ports stand by the sea only.
  const tiles = new Map(map.map(t => [t.q+','+t.r,t]))
  const beside = (t,k) => tiles.get((t.q+across[k][0])+','+(t.r+across[k][1]))
  const sea = new Set(map.filter(t => t.type===WATER && across.some((_,k) => !beside(t,k))))
  for (const t of sea) across.forEach((_,k) => { const n=beside(t,k); if (n?.type===WATER) sea.add(n) })
  map.forEach((t,tile) => {
    const {q,r} = t, x = 2*q+r, y = 3*r
    centers.push({x:x*dx,y:y*27})
    // Water has no corners or sides of its own: only those shared with land can be built on.
    if (t.type===WATER) return
    const ring = offsets.map(([u,v]) => {
      const key = (x+u)+','+(y+v)
      if (!points.has(key)) {
        points.set(key,vertices.length)
        vertices.push({x:(x+u)*dx,y:(y+v)*27,tiles:[],edges:[]})
      }
      const index = points.get(key)
      vertices[index].tiles.push(tile)
      return index
    })
    ring.forEach((a,k) => {
      const b = ring[(k+1)%6]
      const key = Math.min(a,b)+','+Math.max(a,b)
      if (!segments.has(key)) {
        const index = edges.length
        segments.set(key,index)
        const n = beside(t,k)
        edges.push({a,b,tiles:[],sea:!n||sea.has(n)})
        vertices[a].edges.push(index)
        vertices[b].edges.push(index)
      }
      edges[segments.get(key)].tiles.push(tile)
    })
  })
  // Boundary edges keep the clockwise direction of the tile that owns them.
  const forward = new Map()
  let first
  edges.forEach(({a,tiles},i) => {
    if (tiles.length!==1) return
    forward.set(a,i)
    const p=vertices[a], start=vertices[first]
    if (!start || p.y<start.y || (p.y===start.y&&Math.abs(p.x)<Math.abs(start.x))) first=a
  })
  // One loop for every island and every lake.
  const coasts=[], done=new Set()
  for (const start of [first,...forward.keys()]) {
    if (start===undefined || done.has(start)) continue
    const loop=[]
    for (let v=start; !done.has(v); v=edges[loop.at(-1)].b) {
      if (!forward.has(v)) throw new Error('Нарушена граница карты')
      done.add(v)
      loop.push(forward.get(v))
    }
    coasts.push(loop)
  }
  return {vertices,edges,centers,coasts,coast:coasts.filter(l => edges[l[0]].sea).flat()}
}


const codes='FMPCSDW'
const basic='S**CF*PM*'
function portsFor(map,pattern) {
  const {coast,edges,vertices}=geo(map),busy=[]
  // Where the harbour itself stands, off the shore.
  const pier=i=>{const {a,b}=edges[i],p=vertices[a],q=vertices[b];return [(p.x+q.x)/2+(q.y-p.y)*.78,(p.y+q.y)/2+(p.x-q.x)*.78]}
  const n=pattern.length
  const positions=n===9&&coast.length===30?[0,3,7,10,14,17,21,24,27]:Array.from({length:n},(_,k)=>(n===9?0:1)+Math.round(k*coast.length/n))
  return [...pattern].map((symbol,k)=>{
    // In straits and bays two harbours could land on one spot: take the nearest free piece of the shore.
    let best,room=-1
    for(let d=0;d<coast.length&&room<50;d++){
      const edge=coast[(positions[k]+(d%2?(d+1)/2:-d/2)+coast.length)%coast.length],[x,y]=pier(edge)
      const free=Math.min(99,...busy.map(([u,v])=>Math.hypot(x-u,y-v)))
      if(free>room){room=free;best=edge}
    }
    busy.push(pier(best))
    return {edge:best,give:'FMPCS*'.indexOf(symbol)}
  })
}
export const radiusOf=map=>Math.max(...map.map(t=>t.q))
const patterns={2:basic,3:'FMPCS*FMPCS*',4:'FMPCS**FMPCS***',5:'FMPCS*FMPCS*FMPCS*'}
export const defaultPorts=map=>portsFor(map,patterns[radiusOf(map)])

export function parseMap(text) {
  if (typeof text!=='string' || text.length>8192) throw new Error('Нужен небольшой текстовый файл карты')
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean)
  const [title,description]=lines
  if(!title||!description||title.length>60 || description.length>400) throw new Error('Это не похоже на карту. Первые две строки: название до 60 знаков и описание до 400')
  if (/[<>\u0000-\u001F\u202A-\u202E\u2066-\u2069\uFFFD]/.test(title+description)) throw new Error('Проверь кодировку UTF-8 и убери специальные символы из названия и описания')
  const radius=Math.floor((lines.length-3)/2)
  if(radius<2||radius>5)throw new Error('Нужны название, описание и ряды карты: 5, 7, 9 или 11. Последней строкой можно указать порты.')
  const harbours=patterns[radius].length
  const map=[]
  for(let r=-radius;r<=radius;r++){
    const raw=lines[r+radius+2].replace(/\s/g,'').toUpperCase()
    const row=raw.match(/[FMPCSDW](\d\d)?/g)||[]
    if(row.length!==2*radius+1-Math.abs(r)||row.join('')!==raw)throw new Error('Проверь ряд '+(r+radius+1)+': буквы F, M, P, C, S, D, W и две цифры, например F08')
    row.forEach((entry,k)=>{
      const type=codes.indexOf(entry[0])
      const number=type>=5||entry.length===1?null:Number(entry.slice(1))
      if(number!==null&&(number<1||number>12||number===7))throw new Error('Числа на участках: от 01 до 12, кроме 07')
      map.push({q:Math.max(-radius,-radius-r)+k,r,type,number})
    })
  }
  if(map.filter(t=>t.type===5).length!==1)throw new Error('На карте должна быть ровно одна пустыня D00')
  if(map.some(t=>t.number)&&map.some(t=>t.type<5&&!t.number))throw new Error('Проставь числа на всех участках, кроме пустыни и воды, или убери все')
  if(geo(map).coast.length<2*harbours)throw new Error('Слишком много воды: портам не хватает берега')
  const last=lines[2*radius+3]
  if(!last)return {title,description,map,ports:defaultPorts(map)}
  const pattern=last.replace(/^(порты|гавани|ports)\s*:/i,'').replace(/\s/g,'').toUpperCase()
  if(!/^[FMPCS*]+$/.test(pattern)||pattern.length!==harbours)throw new Error('Проверь число портов ('+harbours+') и буквы F, M, P, C, S, *')
  return {title,description,map,ports:portsFor(map,pattern)}
}

export function writeMap({title,description,map,ports}){
  const radius=radiusOf(map)
  const rows=[]
  for(let r=-radius;r<=radius;r++)rows.push(' '.repeat(2*Math.abs(r))+map.filter(t=>t.r===r).map(t=>codes[t.type]+(t.number||t.type>=5?String(t.number||0).padStart(2,'0'):'')).join(' '))
  return [title,description||'Без описания','',...rows,'','Порты: '+ports.map(p=>'FMPCS*'[p.give]).join(' '),''].join('\n')
}
