import test from 'node:test'
import assert from 'node:assert/strict'
import { groupRenewalDates, placeRenewalDates, timelineLabel } from './timeline-layout.js'
import { renderClass } from './template-test-helper.js'
const row = (id, date) => ({ id, name:`Service ${id}`, amount:12, currency:'CNY', next_renewal_date:date, is_active:true, billing_type:'recurring' })
test('three renewals on the same date render three icons stacked top-to-bottom, each linking to its detail', async () => {
  const groups=groupRenewalDates([row(1,'2026-11-20'),row(2,'2026-11-20'),row(3,'2026-11-20')],'2026-11-15')
  assert.equal(groups.length,1)
  const placed=placeRenewalDates(groups,260)
  assert.equal(placed.length,3)
  assert.deepEqual(placed.map(p=>p.lane),[0,1,2])
  assert.ok(placed.every(p=>p.x===placed[0].x))
  const html=await renderClass('./MobileTimeline.vue','app-timeline-mark',{placed,timelineLabel})
  assert.equal((html.match(/<a /g)||[]).length,3)
  assert.ok(!html.includes('+2'))
  for(const s of placed) {
    assert.ok(html.includes(`href="/subscriptions/${s.id}"`))
    assert.ok(html.includes(`${s.name} 2026-11-20 12.00 CNY`))
  }
})
test('adjacent dates keep at least 48px between icon centres using lanes', () => {
  const groups=groupRenewalDates(Array.from({length:10},(_,i)=>row(i,`2026-11-${String(15+i).padStart(2,'0')}`)),'2026-11-15')
  const placed=placeRenewalDates(groups,240)
  for(let i=0;i<placed.length;i++) for(let j=i+1;j<placed.length;j++) assert.ok(Math.hypot(placed[i].x-placed[j].x,(placed[i].lane-placed[j].lane)*48)>=48)
  assert.equal(groupRenewalDates([row(1,'2026-11-14'),row(2,'2026-12-16')],'2026-11-15').length,0)
})
