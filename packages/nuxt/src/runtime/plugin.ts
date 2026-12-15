import { createPinia, setActivePinia } from 'pinia'
import type { Pinia } from 'pinia'
import { defineNuxtPlugin, type Plugin } from '#app'
import { toRaw } from 'vue'

const plugin: Plugin<{ pinia: Pinia }> = defineNuxtPlugin({
  name: 'pinia',
  setup(nuxtApp) {
    const pinia = createPinia()
    nuxtApp.vueApp.use(pinia)
    setActivePinia(pinia)

    if (nuxtApp.payload && nuxtApp.payload.pinia) {
      pinia.state.value = nuxtApp.payload.pinia as any
    }

    // use this app's nuxtApp: `useNuxtApp()` can return the app of a
    // concurrent request whose component instance is still current
    nuxtApp.hook('app:rendered', () => {
      nuxtApp.payload.pinia = toRaw(pinia).state.value
      // clear up the reference to pinia on server to avoid holding onto the variable
      setActivePinia(undefined)
    })

    // Inject $pinia
    return {
      provide: {
        pinia,
      },
    }
  },
})

export default plugin
