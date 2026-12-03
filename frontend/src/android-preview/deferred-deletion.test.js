import test from 'node:test'
import assert from 'node:assert/strict'
import { setImmediate } from 'node:timers/promises'
import { createDeferredDeletion } from './deferred-deletion.js'
import { createPreviewStore } from './store.js'
import { createLocal } from '../sync/local.js'
import { emptySync } from '../sync/engine.js'

test('undo leaves actual data and the sync queue unchanged; expiry queues one soft-delete update',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const store=createPreviewStore(),doc={local:structuredClone(store.state),sync:emptySync(),mappings:{},link:{server:'https://example.com'},tokens:{},iconCache:{}}
 let saved
 const local=await createLocal(store,{load:async()=>doc,save:async value=>{saved=structuredClone(value)}},()=>{})
 await local.request('get','/api/subscriptions')
 const before=structuredClone(saved),row=structuredClone(store.state.subscriptions[0])
 const deletion=createDeferredDeletion(id=>local.request('delete','/api/subscriptions/'+id),()=>{})
 deletion.stage([row]);assert.ok(deletion.hiddenIds.has(row.id))
 t.mock.timers.tick(4999);assert.deepEqual(saved,before)
 assert.equal(deletion.undo(row.id),true)
 t.mock.timers.tick(1);await setImmediate()
 assert.deepEqual(saved,before);assert.deepEqual(store.state,before.local)
 deletion.stage([row]);t.mock.timers.tick(5000);await setImmediate()
 // 删除已改软删（回收站）：记录仍在、带 deleted_at 标记；同步队列是一条更新而非墓碑
 const trashed=store.state.subscriptions.find(s=>s.id===row.id);assert.ok(trashed?.deleted_at)
 const ops=Object.values(saved.sync.pending);assert.equal(ops.length,1);assert.equal(ops[0].deleted,false);assert.ok(ops[0].data.deleted_at)
 assert.equal(deletion.undo(row.id),false)
 deletion.dispose()
})
test('purge flag reaches remove, paymentCount is attached at stage time, purgeStagedIds tracks the window',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 const calls=[]
 const deletion=createDeferredDeletion(async(id,purge)=>{calls.push([id,purge])},()=>{},{countPayments:id=>id===7?3:0})
 deletion.stage([{id:7,name:'Hulu'}],{purge:true})
 assert.equal(deletion.entries[0].purge,true)
 assert.equal(deletion.entries[0].paymentCount,3)
 assert.ok(deletion.purgeStagedIds.has(7))
 deletion.stage([{id:8,name:'VPS'}])
 assert.equal(deletion.entries[1].purge,false)
 assert.equal(deletion.entries[1].paymentCount,0)
 assert.ok(!deletion.purgeStagedIds.has(8))
 t.mock.timers.tick(5000);await setImmediate()
 assert.deepEqual(calls,[[7,true],[8,false]])
 // 落盘后 purge 订阅仍留在 purgeStagedIds 中：宿主持有的旧快照要继续隐藏其付款行
 assert.ok(deletion.purgeStagedIds.has(7))
 deletion.dispose()
})
test('undo and failed commit both drop the id from purgeStagedIds',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 let fail=false
 const deletion=createDeferredDeletion(async()=>{if(fail)throw new Error('nope')},()=>{},{countPayments:()=>2})
 deletion.stage([{id:9,name:'A'}],{purge:true})
 assert.equal(deletion.entries[0].paymentCount,2)
 assert.ok(deletion.purgeStagedIds.has(9))
 assert.equal(deletion.undo(9),true)
 assert.ok(!deletion.purgeStagedIds.has(9))
 fail=true
 deletion.stage([{id:9,name:'A'}],{purge:true})
 t.mock.timers.tick(5000);await setImmediate()
 assert.equal(deletion.entries[0].status,'failed')
 assert.ok(!deletion.purgeStagedIds.has(9))
 deletion.dispose()
})
test('failed persistence restores visibility and remains explicitly retryable',async t=>{
 t.mock.timers.enable({apis:['setTimeout']})
 let fail=true,calls=0
 const deletion=createDeferredDeletion(async()=>{calls++;if(fail)throw new Error('disk full')},()=>{})
 deletion.stage([{id:3,name:'VPS'}]);deletion.stage([{id:3,name:'VPS'}])
 t.mock.timers.tick(5000);await setImmediate()
 assert.equal(calls,1);assert.equal(deletion.entries[0].status,'failed');assert.ok(!deletion.hiddenIds.has(3))
 fail=false;await deletion.retry(3)
 assert.equal(calls,2);assert.equal(deletion.entries.length,0)
 deletion.dispose()
})
