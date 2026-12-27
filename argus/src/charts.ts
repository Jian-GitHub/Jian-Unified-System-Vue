// 图表的公用部分：系列色与坐标的取整。
// 系列色按固定顺序分给对象（服务或探测点），筛选时不换色；两套主题各一组，用 dataviz 的校验脚本验过相邻两色的色觉差。

export const SERIES = {
  light: ['#257de0', '#f47230', '#00b894', '#f2a600', '#ee7fac', '#008a17', '#6a4ce2', '#ec4647'],
  dark: ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'],
}

/** 不小于 v 的整齐上限；base 1024 给容量用，刻度才是 4 GB、8 GB 而不是 4.29 GB。 */
export function niceMax(v: number, base: 1000 | 1024 = 1000) {
  if (!(v > 0)) return 1
  const unit = v < 1 ? 1 : base ** Math.floor(Math.log(v) / Math.log(base))
  const m = v / unit
  const p = 10 ** Math.floor(Math.log10(m))
  return [1, 1.5, 2, 3, 4, 5, 6, 8, 10].map((k) => k * p).find((k) => k >= m * 0.999)! * unit
}

export type Pt = [number, number]

/** 抚平锯齿：每一点换成左右约十个像素内的加权平均（高斯），再每三个像素留一点。按像素而不是按时间，图窄时才不会挤成毛刺。
    只影响画出来的线；悬停时读到的仍是原值。 */
export function smooth(run: Pt[], sigma = 5): Pt[] {
  const out: Pt[] = []
  let from = 0
  for (let i = 0; i < run.length; i++) {
    const [x] = run[i]
    const last = i === run.length - 1
    if (out.length && !last && x - out[out.length - 1][0] < 3) continue
    while (run[from][0] < x - sigma * 3) from++
    let sum = 0
    let weight = 0
    for (let j = from; j < run.length && run[j][0] <= x + sigma * 3; j++) {
      const w = Math.exp(-(((run[j][0] - x) / sigma) ** 2) / 2)
      sum += run[j][1] * w
      weight += w
    }
    out.push([x, sum / weight])
  }
  return out
}

/** 过每一点的光滑曲线（单调三次），不会在两点之间冲出它们的范围：100% 的上面不会鼓出一块。 */
export function curve(p: Pt[]) {
  const n = p.length
  const at = ([x, y]: Pt) => `${x.toFixed(1)},${y.toFixed(1)}`
  if (n < 3) return `M${p.map(at).join('L')}`
  const slope = p.slice(1).map((q, i) => (q[1] - p[i][1]) / Math.max(0.01, q[0] - p[i][0]))
  const m = p.map((_, i) => {
    if (i === 0) return slope[0]
    if (i === n - 1) return slope[n - 2]
    const [a, b] = [slope[i - 1], slope[i]]
    return a * b <= 0 ? 0 : (2 * a * b) / (a + b)
  })
  let d = `M${at(p[0])}`
  for (let i = 1; i < n; i++) {
    const h = (p[i][0] - p[i - 1][0]) / 3
    d += `C${at([p[i - 1][0] + h, p[i - 1][1] + m[i - 1] * h])} ${at([p[i][0] - h, p[i][1] - m[i] * h])} ${at(p[i])}`
  }
  return d
}
