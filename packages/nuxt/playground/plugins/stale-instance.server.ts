import { createPinia } from 'pinia'
import {
  createSSRApp,
  // @ts-expect-error: internal, what `await` compiles to in `<script setup>`
  withAsyncContext,
} from 'vue'
import { renderToString } from 'vue/server-renderer'
import type { NuxtApp } from '#app'

/**
 * Reproduces two concurrent SSR requests: while this app runs its
 * `app:rendered` hooks, Vue's `currentInstance` belongs to a component of
 * another app. In a real server this happens for one microtask after an
 * `await` resumes in the other app's `<script setup>`. Here the other app
 * restores its instance on every microtask until pinia's hook has run.
 */
export default defineNuxtPlugin({
  name: 'stale-instance',
  enforce: 'pre',
  hooks: {
    async 'app:rendered'({ ssrContext }) {
      if (ssrContext?.url !== '/app-rendered-race') return
      const nuxtApp = ssrContext.nuxt

      let restore!: () => void
      const otherApp = createSSRApp({
        setup() {
          ;[, restore] = withAsyncContext(() => undefined)
          return () => null
        },
      })
      const otherNuxtApp = { payload: {}, $pinia: createPinia() }
      otherApp.$nuxt = otherNuxtApp as unknown as NuxtApp
      await renderToString(otherApp)

      let ticks = 0
      const keepRestoring = () => {
        if ('pinia' in nuxtApp.payload || 'pinia' in otherNuxtApp.payload)
          return
        // safety net: never block the server if pinia's hook does not run
        if (++ticks > 10_000) return
        restore()
        Promise.resolve().then(keepRestoring)
      }
      keepRestoring()
    },
  },
})
