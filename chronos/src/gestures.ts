// 整页的三个手势：双击、三击、长按。用指针事件自己认，鼠标、触屏、触控笔同一套。

interface Actions {
  double(): void
  /** 给了它，双击就要等一小会儿，确定没有第三下才算；没给，双击立刻生效。 */
  triple?(): void
  hold(): void
}

const HOLD_MS = 500
/** 两下之间最多隔这么久。 */
const GAP_MS = 280
/** 手指按住时的自然抖动不算移动。 */
const SLOP = 12

export function listen(el: HTMLElement, actions: Actions): () => void {
  let holding = 0
  let waiting = 0
  let start: { id: number; x: number; y: number } | null = null
  let last: { x: number; y: number } | null = null
  let taps = 0

  const near = (a: { x: number; y: number }, e: PointerEvent, slop: number) => Math.hypot(a.x - e.clientX, a.y - e.clientY) <= slop
  const drop = () => {
    clearTimeout(holding)
    start = null
  }
  const forget = () => {
    clearTimeout(waiting)
    last = null
    taps = 0
  }

  /** 拖动、第二根手指、右键：这一串都作废。 */
  const abandon = () => {
    drop()
    forget()
  }

  const settle = () => {
    const n = taps
    forget()
    if (n === 3) actions.triple?.()
    else if (n === 2) actions.double()
  }

  const handlers = {
    pointerdown(e: PointerEvent) {
      if (!e.isPrimary || e.button !== 0) return abandon()
      start = { id: e.pointerId, x: e.clientX, y: e.clientY }
      clearTimeout(waiting)
      holding = window.setTimeout(() => {
        abandon()
        actions.hold()
      }, HOLD_MS)
    },
    pointermove(e: PointerEvent) {
      if (start?.id === e.pointerId && !near(start, e, SLOP)) abandon()
    },
    pointerup(e: PointerEvent) {
      if (start?.id !== e.pointerId) return
      drop()
      taps = last && near(last, e, SLOP * 3) ? taps + 1 : 1
      last = { x: e.clientX, y: e.clientY }
      if (taps === 3 || (taps === 2 && !actions.triple)) return settle()
      waiting = window.setTimeout(settle, GAP_MS)
    },
    pointercancel: abandon,
  }

  // 长按的选择框、放大镜、系统菜单和双击放大都从这里拦下；两指缩放照常
  const block = (e: Event) => e.preventDefault()
  const blockTouch = (e: TouchEvent) => {
    if (e.touches.length === 1) e.preventDefault()
  }

  for (const [name, fn] of Object.entries(handlers)) el.addEventListener(name, fn as EventListener)
  for (const name of ['contextmenu', 'selectstart', 'dragstart']) el.addEventListener(name, block)
  el.addEventListener('touchstart', blockTouch, { passive: false })

  return () => {
    abandon()
    for (const [name, fn] of Object.entries(handlers)) el.removeEventListener(name, fn as EventListener)
    for (const name of ['contextmenu', 'selectstart', 'dragstart']) el.removeEventListener(name, block)
    el.removeEventListener('touchstart', blockTouch)
  }
}
