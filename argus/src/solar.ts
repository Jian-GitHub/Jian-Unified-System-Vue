// 地心指向太阳的单位向量。与地球上的点一致，x 朝东经 90°，y 朝北极，z 朝零度经线。
// https://aa.usno.navy.mil/faq/sun_approx · https://aa.usno.navy.mil/faq/GAST
const J2000 = Date.UTC(2000, 0, 1, 12)
const RAD = Math.PI / 180

export function sunDirection(unixMilliseconds: number): [number, number, number] {
  const days = (unixMilliseconds - J2000) / 86_400_000
  const anomaly = (357.529 + 0.98560028 * days) * RAD
  const longitude = (280.459 + 0.98564736 * days + 1.915 * Math.sin(anomaly) + 0.020 * Math.sin(2 * anomaly)) * RAD
  const tilt = (23.439 - 0.00000036 * days) * RAD

  // 先从黄道转到赤道，再按格林尼治恒星时转入随地球自转的坐标系。
  const east = Math.sin(longitude) * Math.cos(tilt)
  const north = Math.sin(longitude) * Math.sin(tilt)
  const front = Math.cos(longitude)
  const angle = (18.697375 + 24.065709824279 * days) * 15 * RAD
  return [east * Math.cos(angle) - front * Math.sin(angle), north, east * Math.sin(angle) + front * Math.cos(angle)]
}
