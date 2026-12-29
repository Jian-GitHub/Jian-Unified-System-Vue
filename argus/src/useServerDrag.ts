// 拖动时固定这一帧的顺序，避免实时读数变化把指针下的服务器换掉。
// 只有放开时才保存 ID。移动端长按开始拖动，短按仍进详情，直接滑动仍可滚动页面。
import { computed, onBeforeUnmount, shallowRef, type Ref } from 'vue'
import type { Server } from './api'

type Point = { clientX: number; clientY: number }
export function useServerDrag(
  all: Ref<Server[]>, visible: Ref<Server[]>,
  commit: (all: Server[], visible: Server[], from: number, to: number) => void,
) {
  const preview = shallowRef<Server[] | null>(null)
  const moving = shallowRef<number>()
  const servers = computed(() => preview.value ?? visible.value)
  let cancel: (() => void) | undefined
  let blockClick = false

  function press(event: MouseEvent | TouchEvent) {
    if (cancel) { cancel(); return }
    blockClick = false
    const touch = 'touches' in event
    if (touch ? event.touches.length !== 1 : event.button !== 0 || event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return
    const card = (event.target as Element).closest<HTMLElement>('[data-server-id]')
    if (!card || visible.value.length < 2) return
    const parent = card.parentElement!
    const scroller = parent.closest<HTMLElement>('.argus-scroller')!
    const id = Number(card.dataset.serverId)
    const origin = touch ? event.touches[0] : event
    let x = origin.clientX, y = origin.clientY
    let ghost: HTMLElement | undefined
    // 从按下时即固定，长按等待期间也可能收到新一帧。
    const start = all.value, rows = visible.value
    const from = rows.findIndex(s => s.id === id)
    if (from < 0) return
    preview.value = rows
    let to = from
    let timer = 0, frame = 0
    const listeners = new AbortController()
    const { signal } = listeners

    function slotAt(px: number, py: number) {
      const hit = document.elementFromPoint(px, py)?.closest('[data-server-id]')
      if (!hit || hit.parentElement !== parent) return -1
      return Array.from(parent.querySelectorAll('[data-server-id]')).indexOf(hit)
    }
    function pointAtSlot() {
      const index = slotAt(x, y)
      if (index < 0 || index >= rows.length || index === to) return
      to = index
      const slots = rows.slice()
      slots.splice(to, 0, ...slots.splice(from, 1))
      preview.value = slots
    }
    function scroll() {
      frame = 0
      const top = scroller.querySelector('header')?.getBoundingClientRect().bottom ?? 0
      const bottom = scroller.getBoundingClientRect().bottom
      const step = Math.max(-16, Math.min(16, Math.min(0, y - top - 36) + Math.max(0, y - bottom + 36)))
      if (!step) return
      const before = scroller.scrollTop
      scroller.scrollTop += step
      if (before !== scroller.scrollTop) {
        pointAtSlot()
        frame = requestAnimationFrame(scroll)
      }
    }
    function begin() {
      if (!card?.isConnected) return finish()
      moving.value = id
      const rect = card.getBoundingClientRect()
      const style = getComputedStyle(card)
      ghost = card.cloneNode(true) as HTMLElement
      ghost.removeAttribute('data-server-id')
      ghost.removeAttribute('href')
      ghost.setAttribute('aria-hidden', 'true')
      ghost.inert = true
      ghost.classList.add('drag-copy')
      for (const key of ['--cols', '--w']) ghost.style.setProperty(key, style.getPropertyValue(key))
      Object.assign(ghost.style, {
        left: rect.left - origin.clientX + 'px', top: rect.top - origin.clientY + 'px',
        width: rect.width + 'px', height: rect.height + 'px', transform: `translate3d(${x}px,${y}px,0)`,
      })
      document.body.appendChild(ghost)
    }
    function move(p: Point, e: Event) {
      x = p.clientX
      y = p.clientY
      if (!ghost) {
        if (Math.hypot(x - origin.clientX, y - origin.clientY) < 6) return
        if (touch) return finish()
        begin()
      }
      if (!ghost) return
      if (e.cancelable) e.preventDefault()
      ghost.style.transform = `translate3d(${x}px,${y}px,0)`
      pointAtSlot()
      if (!frame) frame = requestAnimationFrame(scroll)
    }
    function finish(drop?: Point) {
      clearTimeout(timer)
      cancelAnimationFrame(frame)
      listeners.abort()
      cancel = undefined
      preview.value = null
      if (!ghost) return
      // 放手位置可能与最后一次 move 不同。拖到表头或列表外时取消。
      const end = drop ? slotAt(drop.clientX, drop.clientY) : -1
      ghost.remove()
      moving.value = undefined
      // 按 Esc 取消后可能过一会儿才松开鼠标，直到下一次按下才恢复普通点击。
      blockClick = true
      if (end !== from && rows[end]) commit(start, rows, id, rows[end].id)
    }

    cancel = () => finish()
    window.addEventListener('blur', cancel, { signal })
    window.addEventListener('resize', cancel, { signal })
    window.addEventListener('keydown', e => { if (e.key === 'Escape') finish() }, { signal })
    if (touch) {
      timer = window.setTimeout(begin, 280)
      document.addEventListener('touchstart', e => { if (e.touches.length > 1) finish() }, { signal })
      document.addEventListener('touchmove', e => move(e.touches[0], e), { passive: false, signal })
      document.addEventListener('touchend', e => {
        if (ghost && e.cancelable) e.preventDefault()
        finish(e.changedTouches[0])
      }, { passive: false, signal })
      document.addEventListener('touchcancel', cancel, { signal })
      document.addEventListener('contextmenu', e => { if (ghost) e.preventDefault() }, { signal })
    } else {
      document.addEventListener('mousemove', e => move(e, e), { signal })
      document.addEventListener('mouseup', e => finish(e), { signal })
    }
  }

  function guard(e: MouseEvent) {
    if (blockClick && e.detail > 0) { e.preventDefault(); e.stopPropagation() }
  }
  onBeforeUnmount(() => cancel?.())
  return { servers, moving, press, guard }
}
