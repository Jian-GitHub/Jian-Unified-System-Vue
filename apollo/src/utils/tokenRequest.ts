// 别的子系统（目前是 Argus 的“添加服务器”）用 `/user?token=<名字>` 带人来生成一枚只含自己作用域的令牌。
// 中途可能要先登录，所以记在这个标签页里，到了用户页再取出来，只用一次。
const key = 'apollo.token-request.v1'
const known: Record<string, { name: string; scope: number[] }> = { argus: { name: 'Argus', scope: [1 << 1] } }

export function rememberTokenRequest(who: unknown) {
  if (typeof who === 'string' && who in known) sessionStorage.setItem(key, JSON.stringify({ who, expires: Date.now() + 10 * 60_000 }))
}
export function tokenRequested(): boolean {
  return sessionStorage.getItem(key) !== null
}
export function takeTokenRequest() {
  try {
    const value = JSON.parse(sessionStorage.getItem(key) || 'null')
    if (value?.expires > Date.now()) return known[value.who] ?? null
  } catch { /* 坏的记录当作没有 */ } finally { sessionStorage.removeItem(key) }
  return null
}
