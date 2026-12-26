import {test} from 'node:test'
import assert from 'node:assert/strict'
import {resourceOrder, names, discardCount} from '../public/rules.mjs'

test('display order preserves the original resource ids',()=>{
  assert.deepEqual(resourceOrder.map(i=>names[i]),['Дерево','Глина','Зерно','Бараны','Камень'])
  assert.deepEqual(resourceOrder.map(i=>[10,20,30,40,50][i]),[10,40,30,50,20])
})

test('loss preview uses the table limit and rounds down half the hand',()=>{
  for(const [cards,limit,expected] of [[7,7,0],[8,7,4],[9,7,4],[11,7,5],[8,8,0],[9,8,4],[6,5,3],[15,15,0],[16,15,8]]){
    assert.equal(discardCount(cards,limit),expected)
  }
})
