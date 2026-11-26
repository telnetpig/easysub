const day = date => Date.parse(date + 'T00:00:00Z') / 86400000
export function groupRenewalDates(rows, today, horizon = 30) {
  const groups = new Map()
  for (const s of rows) {
    const offset = day(s.next_renewal_date) - day(today)
    if (!s.is_active || s.billing_type !== 'recurring' || !(offset >= 0 && offset <= horizon)) continue
    const group = groups.get(s.next_renewal_date) || { date:s.next_renewal_date, offset, items:[] }
    group.items.push(s); groups.set(group.date, group)
  }
  return [...groups.values()].sort((a,b) => a.date.localeCompare(b.date))
}
export function placeRenewalDates(groups, width, horizon = 30) {
  const lanes = []
  const placed = []
  for (const group of groups) {
    const x = 20 + group.offset / horizon * Math.max(0, width - 40)
    for (const s of group.items) {
      let lane = lanes.findIndex(positions => positions.every(other => Math.abs(other - x) >= 48))
      if (lane < 0) { lane = lanes.length; lanes.push([]) }
      lanes[lane].push(x)
      placed.push({ ...s, date: group.date, offset: group.offset, x, lane })
    }
  }
  return placed
}
export const timelineLabel = item => `${item.name} ${item.date} ${Number(item.amount).toFixed(2)} ${item.currency}`
