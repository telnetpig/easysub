// 加载时序守卫：同一数据源被连续多次加载时（如快速切换筛选），
// 先发后到的旧响应不得覆盖最新一次的结果。每次加载领一个递增序号，
// 套用数据前校验序号仍是最新；缓存的迟到刷新回调走同一道校验。
export function createLoadGuard() {
  let seq = 0
  return {
    next() { return ++seq },
    isCurrent(token) { return token === seq }
  }
}
