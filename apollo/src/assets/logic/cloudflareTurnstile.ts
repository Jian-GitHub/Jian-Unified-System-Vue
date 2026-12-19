// turnstileStore.ts
import { ref } from "vue"

export const cf_token = ref<string>('')

// A Turnstile token is single-use: once the server has checked it, the next attempt
// needs a fresh one. Bumping this asks every mounted widget to reset.
export const cf_reset = ref(0)
export function resetTurnstile(): void {
    cf_token.value = ''
    cf_reset.value++
}
