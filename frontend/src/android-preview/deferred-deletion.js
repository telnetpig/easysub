export const DELETE_UNDO_MS = 5000
// Defer the actual local write, so undo never needs a compensating sync record.
// opts.countPayments(id): purge 暂存时计算该订阅的付款笔数，挂到条目上供提示条展示。
export function createDeferredDeletion(remove, changed, opts = {}) {
  const pending=new Map(), committed=new Set(), committedPurge=new Set()
  async function commit(id) {
    const item=pending.get(id)
    if (!item || item.status==='saving') return
    item.status='saving';changed()
    try { await remove(id,item.purge);committed.add(id);if(item.purge)committedPurge.add(id);pending.delete(id) }
    catch(error){item.status='failed';item.error=error.message}
    changed()
  }
  return {
    get entries(){return [...pending.values()]},
    get hiddenIds(){return new Set([...committed,...[...pending.values()].filter(e=>e.status!=='failed').map(e=>e.row.id)])},
    // 处于 purge 暂存窗口（未失败）或已落盘 purge 的订阅 id：其付款流水应立即从支出数字/明细中隐藏
    get purgeStagedIds(){return new Set([...committedPurge,...[...pending.values()].filter(e=>e.purge&&e.status!=='failed').map(e=>e.row.id)])},
    stage(rows,stageOpts={}){for(const row of rows){if(pending.has(row.id)||committed.has(row.id))continue;const purge=!!stageOpts.purge;const item={row:{id:row.id,name:row.name},status:'pending',purge,paymentCount:purge?(opts.countPayments?.(row.id)??0):0};item.timer=setTimeout(()=>commit(row.id),DELETE_UNDO_MS);pending.set(row.id,item)}changed()},
    undo(id){const item=pending.get(id);if(item?.status!=='pending')return false;clearTimeout(item.timer);pending.delete(id);changed();return true},
    retry:commit,
    dispose(){for(const item of pending.values())clearTimeout(item.timer);pending.clear()}
  }
}
