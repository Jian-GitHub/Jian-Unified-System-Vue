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
