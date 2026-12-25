import {geo,defaultPorts} from './geo.mjs'

export const names = ['Древесина','Руда','Зерно','Глина','Шерсть']
export const lands = ['Лес','Горы','Пашня','Холмы','Пастбище','Пустыня']
export const goal = 10
export const points = (g,id) => g.houses.reduce((n,h)=>n+(h?.owner===id ? h.light?2:1 : 0),0)+(g.longest===id?2:0)+(g.army===id?2:0)+(g.players?.[id]?.vp||0)
export const afford = (p,cost) => cost.every((v,i)=>v<=p.bag[i])

const cache = new WeakMap()
export function graph(map){
  if(!cache.has(map))cache.set(map,geo(map))
  return cache.get(map)
}

export function islands(){
  const map=[]
  const types=[0,0,0,0,1,1,1,2,2,2,2,3,3,3,4,4,4,4,5]
  for(let r=-2;r<=2;r++)for(let q=-2;q<=2;q++)if(Math.abs(q+r)<=2)
    map.push({q,r,type:types.splice(Math.floor(Math.random()*types.length),1)[0]})
  return map
}

export function defaultBoard(map=islands()){
  const tokens=[5,2,6,3,8,10,9,12,11,4,8,10,9,4,5,6,3,11]
  const radius=map.length===19?2:3
  const start=Math.floor(Math.random()*6)
  let index=0
  for(let ring=radius;ring>=0;ring--){
    const row=map.filter(t=>Math.max(Math.abs(t.q),Math.abs(t.r),Math.abs(t.q+t.r))===ring)
    const angle=t=>Math.atan2(t.r*Math.sqrt(3),2*t.q+t.r)
    row.sort((a,b)=>angle(b)-angle(a))
    for(let k=0;k<row.length;k++){
      const tile=row[(k+start*ring)%row.length]
      if(tile.type===5){tile.number=null;continue}
      tile.number??=tokens[index%18]
      index++
      if(!Number.isInteger(tile.number)||tile.number<2||tile.number>12||tile.number===7)throw new Error('Проверь номер жетона')
    }
  }
  const {vertices,edges}=graph(map)
  return {map,robber:map.findIndex(t=>t.type===5),ports:defaultPorts(map),houses:Array(vertices.length).fill(null),roads:Array(edges.length).fill(null),
    title:'Северная гряда',description:'Леса, горы, пашни, холмы и пастбища у холодного моря.'}
}

export function rate(g,id,give){
  const {edges}=graph(g.map)
  let price=4
  for(const port of g.ports){
    const {a,b}=edges[port.edge]
    if(g.houses[a]?.owner!==id && g.houses[b]?.owner!==id)continue
    if(port.give===give)return 2
    if(port.give===5)price=3
  }
  return price
}

export function build(g,id,kind,index){
  if((g.mustRoll&&!g.freeRoads)||g.moveRobber||g.discards?.some(n=>n>0)||g.victims?.length||!Number.isInteger(index)||index<0)return null
  const {vertices,edges}=graph(g.map)
  const vacant=v=>vertices[v]&&!g.houses[v]&&vertices[v].edges.every(e=>!g.houses[edges[e].a]&&!g.houses[edges[e].b])
  if(g.setup){
    if(g.turn!==id)return null
    const v=g.setup.site
    if(v===null?kind==='vertex'&&vacant(index):kind==='edge'&&vertices[v].edges.includes(index)&&g.roads[index]===null)
      return {name:v===null?'Основать поселение':'Проложить дорогу',cost:[0,0,0,0,0],gain:v===null?1:0}
    return null
  }
  const linked=v=>vertices[v].edges.some(e=>g.roads[e]===id)
  if(kind==='edge' && edges[index] && g.roads[index]===null && g.roads.filter(p=>p===id).length<15){
    const {a,b}=edges[index]
    if([a,b].some(v=>g.houses[v]?g.houses[v].owner===id:linked(v)))
      return {name:'Построить дорогу',cost:g.freeRoads?[0,0,0,0,0]:[1,0,0,1,0],gain:0}
  }
  if(!g.freeRoads && kind==='vertex' && vertices[index]){
    const h=g.houses[index]
    if(vacant(index) && linked(index)&&g.houses.filter(x=>x?.owner===id&&!x.light).length<5)return {name:'Основать поселение',cost:[1,0,1,1,1],gain:1}
    if(h?.owner===id && !h.light&&g.houses.filter(x=>x?.owner===id&&x.light).length<4)return {name:'Построить город',cost:[0,3,2,0,0],gain:1}
  }
  return null
}
