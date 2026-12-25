import {randomBytes} from 'node:crypto'

// Rule violations carry a message for the player. Anything else is a server bug.
export class RuleError extends Error{}
export function check(ok,message='Сейчас это действие недоступно'){if(!ok)throw new RuleError(message)}
export const token=()=>randomBytes(18).toString('hex')
export const total=a=>a.reduce((n,v)=>n+v,0)
export const empty=()=>[0,0,0,0,0]
export const covers=(bag,cost)=>cost.every((n,i)=>bag[i]>=n)
export const isResource=i=>Number.isInteger(i)&&i>=0&&i<5
export const isCards=a=>Array.isArray(a)&&a.length===5&&a.every(n=>Number.isInteger(n)&&n>=0&&n<=99)
export function pay(from,to,cards){cards.forEach((n,i)=>{from[i]-=n;to[i]+=n})}
// id marks whose move it was, so the client can colour the line. -1 is the game itself.
export function log(g,id,text){g.log.unshift({id,text});g.log.length=Math.min(g.log.length,80)}
