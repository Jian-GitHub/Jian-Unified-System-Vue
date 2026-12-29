import assert from 'node:assert/strict'
import { test } from 'node:test'
import { sunDirection } from '../src/solar.ts'

// 与 Apple 的 Tests/ArgusTests.swift 使用同一组 UTC 时刻。经度向东为正，跨日期线时仍连续。
test('直射点随季节和均时差移动', () => {
  for (const [date, lat, lon] of [
    ['2026-02-11T12:00:00Z', -13.92, 3.55],
    ['2026-03-20T12:00:00Z', -0.04, 1.86],
    ['2026-06-21T12:00:00Z', 23.44, 0.46],
    ['2026-09-23T00:00:00Z', 0.01, 178.13],
    ['2026-11-03T12:00:00Z', -15.15, -4.11],
    ['2026-12-21T12:00:00Z', -23.43, -0.49],
  ] as const) {
    const [x, y, z] = sunDirection(Date.parse(date))
    assert.ok(Math.abs(Math.hypot(x, y, z) - 1) < 1e-12, date)
    assert.ok(Math.abs(Math.asin(y) * 180 / Math.PI - lat) < 0.05, date)
    assert.ok(Math.abs(Math.atan2(x, z) * 180 / Math.PI - lon) < 0.05, date)
  }
})

test('晨昏线向西移动，同一时刻不受本地时区影响', () => {
  const noon = Date.parse('2026-03-20T12:00:00Z')
  const hour = 3_600_000
  assert.deepEqual(sunDirection(noon), sunDirection(Date.parse('2026-03-20T21:00:00+09:00')))
  assert.ok(sunDirection(noon - 6 * hour)[0] > 0.99) // 东经 90°
  assert.ok(sunDirection(noon)[2] > 0.99) // 零度经线
  assert.ok(sunDirection(noon + 6 * hour)[0] < -0.99) // 西经 90°
  assert.ok(sunDirection(noon + 12 * hour)[2] < -0.99)
})
