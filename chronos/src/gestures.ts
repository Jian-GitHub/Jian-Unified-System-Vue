// 整页的三个手势：双击、长按、单击。用指针事件自己认，鼠标、触屏、触控笔同一套。

interface Actions {
  double(): void
  hold(): void
  /** 确定不是双击之后才算，所以会晚一点点。 */
  single(): void
}

const HOLD_MS = 500
const DOUBLE_MS = 300
/** 手指按住时的自然抖动不算移动。 */
const SLOP = 12

export function listen(el: HTMLElement, actions: Actions): () => void {
  let holding = 0
  let waiting = 0
  let start: { id: number; x: number; y: number } | null = null
  let last: { x: number; y: number } | null = null

  const near = (a: { x: number; y: number }, e: PointerEvent, slop: number) => Math.hypot(a.x - e.clientX, a.y - e.clientY) <= slop
  const drop = () => {
    clearTimeout(holding)
    start = null
  }
  const forget = () => {
    clearTimeout(waiting)
    last = null
  }

  const handlers = {
    pointerdown(e: PointerEvent) {
      // 第二根手指或右键：这一下作废
      if (!e.isPrimary || e.button !== 0) return drop()
      start = { id: e.pointerId, x: e.clientX, y: e.clientY }
      clearTimeout(waiting)
      holding = window.setTimeout(() => {
        drop()
        forget()
        actions.hold()
      }, HOLD_MS)
    },
    pointermove(e: PointerEvent) {
      if (start?.id === e.pointerId && !near(start, e, SLOP)) drop()
    },
    pointerup(e: PointerEvent) {
      if (start?.id !== e.pointerId) return
      drop()
      if (last && near(last, e, SLOP * 3)) {
        forget()
        return actions.double()
      }
      last = { x: e.clientX, y: e.clientY }
      waiting = window.setTimeout(() => {
        last = null
        actions.single()
      }, DOUBLE_MS)
    },
    pointercancel: drop,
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
    drop()
    forget()
    for (const [name, fn] of Object.entries(handlers)) el.removeEventListener(name, fn as EventListener)
    for (const name of ['contextmenu', 'selectstart', 'dragstart']) el.removeEventListener(name, block)
    el.removeEventListener('touchstart', blockTouch)
  }
}
