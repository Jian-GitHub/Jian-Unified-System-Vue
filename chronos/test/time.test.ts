import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dateText, jus, localClock, timeText } from '../src/time.ts'

const text = (m: Parameters<typeof dateText>[0]) => `${dateText(m)} ${timeText(m)}`

// 与 iOS 仓库 Tests/ChronosTests.swift 用同一组数
test('JUS 历', () => {
  const at = (iso: string) => text(jus(Date.parse(iso)))
  assert.equal(at('1999-11-06T07:10:00Z'), '0-01-01 00:00:00')
  assert.equal(at('1999-11-07T13:09:59Z'), '0-01-01 29:59:59')
  assert.equal(at('1999-11-07T13:10:00Z'), '0-01-02 00:00:00')
  assert.equal(at('1999-12-13T19:10:00Z'), '0-02-01 00:00:00')
  // 一年 292 天又 5 小时 45 分 36 秒：最后一天是 10 月 23 日，只走到 05:45:35
  assert.equal(at('2000-11-05T07:09:59Z'), '0-10-22 29:59:59')
  assert.equal(at('2000-11-05T07:10:00Z'), '0-10-23 00:00:00')
  assert.equal(at('2000-11-05T12:55:35.999Z'), '0-10-23 05:45:35')
  assert.equal(at('2000-11-05T12:55:36Z'), '1-01-01 00:00:00')
  assert.equal(at('2027-11-06T00:26:47Z'), '27-10-23 05:45:35')
  assert.equal(at('2027-11-06T00:26:48Z'), '28-01-01 00:00:00')
})

test('当地时间', () => {
  const ms = Date.parse('2026-06-30T16:05:09Z')
  assert.equal(text(localClock('Asia/Shanghai')(ms)), '2026-07-01 00:05:09')
  assert.equal(text(localClock('UTC')(ms)), '2026-06-30 16:05:09')
  assert.equal(text(localClock('不认识')(ms)), text(localClock()(ms)))
})
