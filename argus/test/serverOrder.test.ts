import assert from 'node:assert/strict'
import { test } from 'node:test'
import type { Host, Reading, Server } from '../src/api.ts'
import { SORTS, defaultDirection, moveServer, orderedServers, type Sort } from '../src/serverOrder.ts'

function server(id: number, state: Partial<Reading> | null = {}, host: Partial<Host> | null = {}): Server {
  return {
    id, name: `Server ${id}`, original: `original-${id}`, sort: id, region: '', plan: '', expires_on: null,
    online: !!state, last_seen: 0,
    host: host && {
      os: 'Ubuntu 24.04', kernel: '', arch: '', cpu: '', cores: 1, mem_total: 100, swap_total: 0,
      disk_total: 100, boot: 100, agent: '', ...host,
    },
    state: state && {
      cpu: 0, mem: 0, disk: 0, swap: 0, load: [0, 0, 0], net_in: 0, net_out: 0,
      net_in_speed: 0, net_out_speed: 0, tcp: 0, udp: 0, procs: 0, temp: null, ...state,
    },
  }
}

const ids = (rows: readonly Server[]) => rows.map((s) => s.id)
function check(rows: readonly Server[], by: Sort, asc: number[], desc: number[]) {
  assert.deepEqual(ids(orderedServers(rows, by, 'asc', [], 'en')), asc, `${by} asc`)
  assert.deepEqual(ids(orderedServers(rows, by, 'desc', [], 'en')), desc, `${by} desc`)
}

test('默认保留上报顺序，文字首次升序，指标首次降序', () => {
  assert.deepEqual(SORTS.filter((by) => defaultDirection(by) === 'asc'), ['default', 'custom', 'name', 'os'])
  const rows = Object.freeze([server(4), server(1), server(2)])
  check(rows, 'default', [4, 1, 2], [4, 1, 2])
  assert.notStrictEqual(orderedServers(rows, 'default', 'asc', [], 'zh'), rows)
})

test('自定义按 ID 而非名称或下标。忽略旧 ID 和重复项，新机器按上报顺序追加', () => {
  const saved = Object.freeze([6, 99, 3, 6, 4])
  const rows = Object.freeze([server(8), server(3), server(1), { ...server(6), name: 'A' }])
  assert.deepEqual(ids(orderedServers(rows, 'custom', 'asc', saved, 'zh')), [6, 3, 8, 1])
  const refreshed = [server(3), server(9), server(6)]
  assert.deepEqual(ids(orderedServers(refreshed, 'custom', 'desc', saved, 'zh')), [6, 3, 9])
  assert.deepEqual(ids(orderedServers(rows, 'custom', 'asc', [], 'en')), ids(rows))
})

test('按别名和指定语言排列，空名称靠后，重名的次序稳定', () => {
  const rows = ['Zulu', 'Åland', 'Zulu', '  '].map((name, i) => ({ ...server(i, null), name }))
  check(rows, 'name', [1, 0, 2, 3], [0, 2, 1, 3])
  assert.deepEqual(ids(orderedServers(rows, 'name', 'asc', [], 'sv')), [0, 2, 1, 3])
})

test('OS 只看显示的首段；开机越早运行越久，boot 为 0 或未显示读数时沉底', () => {
  const rows = [
    server(1, {}, { os: 'Ubuntu 24.04', boot: 10 }),
    server(2, {}, { os: 'Ubuntu 20.04', boot: 40 }),
    server(3, {}, { os: 'Debian 12', boot: 0 }),
    server(4, {}, null), server(5, null, { os: 'Alpine', boot: 1 }),
  ]
  check(rows, 'os', [3, 1, 2, 4, 5], [1, 2, 3, 4, 5])
  check(rows, 'uptime', [2, 1, 3, 4, 5], [1, 2, 3, 4, 5])
})

test('内存和磁盘比较占比，0 用量有效，0 总量、缺容量和未上报均沉底', () => {
  const rows = [
    server(1, { mem: 60, disk: 900 }, { disk_total: 1800 }),
    server(2, { mem: 200, disk: 80 }, { mem_total: 800 }),
    server(3), server(4, {}, { mem_total: 0, disk_total: 0 }), server(5, {}, null), server(6, null),
  ]
  check(rows, 'mem', [3, 2, 1, 4, 5, 6], [1, 2, 3, 4, 5, 6])
  check(rows, 'disk', [3, 1, 2, 4, 5, 6], [2, 1, 3, 4, 5, 6])
})

test('CPU、上下行速度、分方向累计和双向合计独立排序，同分不反转', () => {
  const rows = Object.freeze([
    server(1, { cpu: 40, net_out_speed: 1, net_in_speed: 10, net_out: 90, net_in: 10 }),
    server(2, { cpu: 40, net_out_speed: 3, net_in_speed: 20, net_out: 30, net_in: 90 }),
    server(3, { cpu: 10, net_out_speed: 2, net_in_speed: 30, net_out: 10, net_in: 60 }),
    server(4), server(5, null), server(6, { cpu: NaN, net_out_speed: Infinity, net_in_speed: NaN, net_out: NaN, net_in: NaN }),
  ])
  check(rows, 'cpu', [4, 3, 1, 2, 5, 6], [1, 2, 3, 4, 5, 6])
  check(rows, 'up', [4, 1, 3, 2, 5, 6], [2, 3, 1, 4, 5, 6])
  check(rows, 'down', [4, 1, 2, 3, 5, 6], [3, 2, 1, 4, 5, 6])
  check(rows, 'total_up', [4, 3, 2, 1, 5, 6], [1, 2, 3, 4, 5, 6])
  check(rows, 'total_down', [4, 1, 3, 2, 5, 6], [2, 3, 1, 4, 5, 6])
  check(rows, 'total', [4, 3, 1, 2, 5, 6], [2, 1, 3, 4, 5, 6])
})

test('拖到目标原索引，筛选外的机器保持槽位，保存后重载恢复拖放结果', () => {
  const all = Object.freeze([9, 4, 8, 5, 7, 6])
  const visible = Object.freeze([4, 5, 6])
  const saved = moveServer(all, visible, 4, 6)
  assert.deepEqual(saved, [9, 5, 8, 6, 7, 4])
  assert.deepEqual(moveServer(all, visible, 6, 4), [9, 6, 8, 4, 7, 5])
  assert.deepEqual(moveServer(all, all, 4, 8), [9, 8, 4, 5, 7, 6])
  assert.deepEqual(moveServer(all, [6, 5, 4], 4, 5), [9, 6, 8, 4, 7, 5])
  const refreshed = all.map((id) => server(id))
  assert.deepEqual(ids(orderedServers(refreshed, 'custom', 'asc', JSON.parse(JSON.stringify(saved)), 'ja')), saved)
})

test('空列表、失效的拖放目标、重复 ID 及筛选变动均不会增删机器', () => {
  const all = [8, 2, 3, 1]
  assert.deepEqual(moveServer([], [], 8, 3), [])
  for (const shown of [[], [8], [3, 1], [8, 3, 3], [8, 99, 3]]) {
    assert.deepEqual(moveServer(all, shown, 8, 3), all)
  }
  assert.deepEqual(moveServer([1, 1, 2], [1, 2], 1, 2), [1, 1, 2])
  assert.deepEqual(moveServer(all, all, 2, 2), all)
})
