// Pointy-top hexagons. Lattice coordinates avoid using rounded floats as IDs.
const dx = Math.sqrt(3) * 27
const offsets = [[0,-2],[1,-1],[1,1],[0,2],[-1,1],[-1,-1]]
export function geo(map) {
  const vertices = [], edges = [], centers = []
  const points = new Map(), segments = new Map()
  map.forEach(({q,r},tile) => {
    const x = 2*q+r, y = 3*r
    centers.push({x:x*dx,y:y*27})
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
        edges.push({a,b,tiles:[]})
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
  const coast=[]
  for (let v=first; coast.length<forward.size; ) {
    const i=forward.get(v)
    if (i===undefined) throw new Error('Нарушена граница карты')
    coast.push(i)
    v=edges[i].b
  }
  return {vertices,edges,centers,coast}
}


const basic='B**CW*FS*'
function portsFor(map,pattern) {
  const {coast}=geo(map)
  const positions=map.length===19?[0,3,7,10,14,17,21,24,27]:Array.from({length:12},(_,k)=>1+Math.round(k*coast.length/12))
  return [...pattern].map((symbol,k)=>({edge:coast[positions[k]],give:'WSFCB*'.indexOf(symbol)}))
}
export const defaultPorts=map=>portsFor(map,map.length===19?basic:'WSFCB*WSFCB*')

export function parseMap(text) {
  if (typeof text!=='string' || text.length>8192) throw new Error('Нужен небольшой текстовый файл карты')
  const lines=text.replace(/^\uFEFF/,'').trim().split(/\r\n?|\n/).map(s=>s.trim()).filter(Boolean)
  const [title,description]=lines
  if(!title||!description||title.length>60 || description.length>400) throw new Error('До 60 знаков в названии и до 400 в описании')
  if (/[<>\u0000-\u001F\u202A-\u202E\u2066-\u2069\uFFFD]/.test(title+description)) throw new Error('Проверь кодировку UTF-8 и убери специальные символы из названия и описания')
  const legacy=lines.length===9||lines.length===10
  const radius=legacy?3:2
  if(!legacy&&lines.length!==7&&lines.length!==8)throw new Error('Укажи название, описание и пять рядов. В конце можно указать гавани.')
  const map=[]
  for(let r=-radius;r<=radius;r++){
    const raw=lines[r+radius+2].replace(/\s/g,'').toUpperCase()
    const row=raw.match(/D|[WSFCB]\d*/g)||[]
    if(row.length!==2*radius+1-Math.abs(r)||row.join('')!==raw)throw new Error('Проверь ряд '+(r+radius+1)+' и коды W, S, F, C, B, D')
    row.forEach((entry,k)=>{
      const type='WSFCBD'.indexOf(entry[0])
      const number=entry.length>1?Number(entry.slice(1)):null
      if(number!==null&&(!Number.isInteger(number)||number<(legacy?1:2)||number>12||number===7))throw new Error('Нужны номера от 2 до 12, кроме 7')
      map.push({q:Math.max(-radius,-radius-r)+k,r,type,number})
    })
  }
  if(legacy){
    // Old single-die maps have no desert. Keep terrain and redistribute tokens.
    if(!map.some(t=>t.type===5))map[18].type=5
    if(map.every(t=>t.number<=6))map.forEach(t=>t.number=null)
  }
  if(map.filter(t=>t.type===5).length!==1)throw new Error('Карта должна содержать одну пустыню D')
  if(map.some(t=>t.number===1))throw new Error('Сумма двух кубиков не бывает равна 1')
  if(map.some(t=>t.number)&&map.some(t=>t.type!==5&&!t.number))throw new Error('Проставь числа на всех участках, кроме пустыни, или убери все номера')
  const last=lines[2*radius+3]
  if(!last)return {title,description,map,ports:defaultPorts(map)}
  const pattern=last.replace(/^(порты|гавани|ports)\s*:/i,'').replace(/\s/g,'').toUpperCase()
  if(!/^[WSFCB*]+$/.test(pattern)||pattern.length!==(legacy?12:9))throw new Error('Проверь количество гаваней и коды W, S, F, C, B, *')
  return {title,description,map,ports:portsFor(map,pattern)}
}
