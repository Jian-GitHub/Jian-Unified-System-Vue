// 事件的三种说法：叫什么、为什么、说的是谁。列表与详情共用。

import { live, type Incident } from '@/api'
import { plain } from '@/format'

type T = (key: string, a?: any, b?: any) => string

export const incidentTitle = (x: Incident, t: T) => t(x.kind === 'rule' ? `incident.rule.${x.metric}` : `incident.${x.kind}`)
export function incidentWhy(x: Incident, t: T) {
  if (x.kind === 'cert') return x.value === null ? '' : t('server.renew_in', { n: x.value }, x.value)
  if (x.kind === 'service') return x.detail
  if (x.metric === 'offline' || x.value === null) return ''
  const unit = x.metric ? t(`rule.unit.${x.metric}`) : ''
  return t('incident.over', { v: plain(x.value) + unit, a: plain(x.above ?? 0) + unit })
}
/** 说的是哪台服务器、哪项服务；已经删掉的没有去处。 */
export function incidentLink(x: Incident) {
  const known = x.kind === 'rule' ? live.servers.value : live.services.value
  return known.some((k) => k.id === x.subject_id) ? `/${x.kind === 'rule' ? 'servers' : 'services'}/${x.subject_id}` : null
}
