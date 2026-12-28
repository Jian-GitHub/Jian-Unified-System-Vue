import assert from 'node:assert/strict'
import { test } from 'node:test'
import { dateText, jus, localClock, timeText } from '../src/time.ts'

const text = (m: Parameters<typeof dateText>[0]) => `${dateText(m)} ${timeText(m)}`

// 与 iOS 仓库 Tests/ChronosTests.swift 用同一组数
test('JUS 历', () => {
  const at = (iso: string) => text(jus(Date.parse(iso)))
  assert.equal(at('1999-11-06T07:10:00Z'), '1-01-01 00:00:00')
  assert.equal(at('1999-11-07T13:09:59Z'), '1-01-01 29:59:59')
  assert.equal(at('1999-11-07T13:10:00Z'), '1-01-02 00:00:00')
  assert.equal(at('1999-12-13T19:10:00Z'), '1-02-01 00:00:00')
  assert.equal(at('2000-11-05T12:55:36Z'), '2-01-01 00:00:00')
})

test('当地时间', () => {
  const ms = Date.parse('2026-06-30T16:05:09Z')
  assert.equal(text(localClock('Asia/Shanghai')(ms)), '2026-07-01 00:05:09')
  assert.equal(text(localClock('UTC')(ms)), '2026-06-30 16:05:09')
  assert.equal(text(localClock('不认识')(ms)), text(localClock()(ms)))
})
