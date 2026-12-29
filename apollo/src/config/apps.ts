/** Cross-application URL. Override when Hephaestus is served on another origin. */
export function hephaestusUrl(path = '/dashboard'): string {
  const configured = String(import.meta.env.VITE_HEPHAESTUS_URL || '').trim()
  const base = configured || `${window.location.protocol}//${window.location.hostname}:15173`
  return new URL(path, base.endsWith('/') ? base : `${base}/`).href
}

/** 进入 Argus 首页。会话检查和登录回跳由 Argus 处理。 */
export function argusUrl(): string {
  const configured = String(import.meta.env.VITE_ARGUS_URL || '').trim()
  const base = import.meta.env.DEV
    ? `${window.location.protocol}//${window.location.hostname}:16173`
    : 'https://argus.jianunifiedsystem.com'
  return new URL('/', configured || base).href
}
