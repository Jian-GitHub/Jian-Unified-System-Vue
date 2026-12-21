// 最初版仪表的两种动效：卡片进入视口时上浮淡入（v-reveal，可带延迟做错落），鼠标下的柔光（v-spotlight）。
// 卡片本身是毛玻璃：绝不在它或它的祖先上动 opacity/filter（玻璃会消失到动画结束），
// 所以卡片只位移，淡入的是卡片里的内容（见 styles.css 的 .reveal）。
import type { Directive } from 'vue'

const reduced = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches
const observers = new WeakMap<HTMLElement, IntersectionObserver>()

export const vReveal: Directive<HTMLElement, number | undefined> = {
  mounted(el, binding) {
    el.classList.add('reveal')
    el.style.setProperty('--reveal-delay', `${Math.max(0, binding.value ?? 0)}ms`)
    if (reduced() || typeof IntersectionObserver === 'undefined') {
      el.classList.add('revealed')
      return
    }
    const io = new IntersectionObserver(
      (items) => {
        if (!items.some((x) => x.isIntersecting)) return
        el.classList.add('revealed')
        io.disconnect()
        observers.delete(el)
      },
      { rootMargin: '80px 0px', threshold: 0.05 },
    )
    io.observe(el)
    observers.set(el, io)
  },
  unmounted(el) {
    observers.get(el)?.disconnect()
    observers.delete(el)
  },
}

const handlers = new WeakMap<HTMLElement, { move: (e: PointerEvent) => void; leave: () => void }>()

export const vSpotlight: Directive<HTMLElement> = {
  mounted(el) {
    el.classList.add('spotlight')
    const fine = window.matchMedia('(hover: hover) and (pointer: fine)')
    const move = (e: PointerEvent) => {
      if (!fine.matches || reduced()) return
      const r = el.getBoundingClientRect()
      el.style.setProperty('--spot-x', `${e.clientX - r.left}px`)
      el.style.setProperty('--spot-y', `${e.clientY - r.top}px`)
      el.classList.add('lit')
    }
    const leave = () => el.classList.remove('lit')
    el.addEventListener('pointermove', move, { passive: true })
    el.addEventListener('pointerleave', leave, { passive: true })
    handlers.set(el, { move, leave })
  },
  unmounted(el) {
    const h = handlers.get(el)
    if (!h) return
    el.removeEventListener('pointermove', h.move)
    el.removeEventListener('pointerleave', h.leave)
    handlers.delete(el)
  },
}
