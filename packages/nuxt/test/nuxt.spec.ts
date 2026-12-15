import { fileURLToPath } from 'node:url'
import { describe, it, expect } from 'vitest'
import { setup, $fetch } from '@nuxt/test-utils/e2e'

describe('Nuxt', async () => {
  await setup({
    server: true,
    rootDir: fileURLToPath(new URL('../playground', import.meta.url)),
    nuxtConfig: {
      hooks: {
        'vite:extendConfig'(config, { isClient }) {
          config.define!.__BROWSER__ = isClient
        },
      },
      vite: {
        define: {
          __DEV__: 'false',
          __TEST__: 'true',
          __FEATURE_PROD_DEVTOOLS__: 'false',
          __USE_DEVTOOLS__: 'false',
        },
      },
    },
  })

  it('works on ssr', async () => {
    const html = await $fetch('/')
    expect(html).toContain('Count: 101')
  })

  it('drops state that is marked with skipHydrate', async () => {
    const html = await $fetch('/skip-hydrate')
    expect(html).not.toContain('I should not be serialized or hydrated')
    expect(html).toContain('skipHydrate-wrapped state is correct')
  })

  // https://github.com/vuejs/pinia/pull/3253
  it('serializes the state of concurrent requests', async () => {
    const pagesWithoutState: string[] = []
    // the delay that triggers the bug depends on Nuxt and Vue internals
    for (let delay = 0; delay <= 40; delay++) {
      const storePage = `/concurrent/store?key=${delay}`
      const [, html] = await Promise.all([
        $fetch(`/concurrent/other?key=${delay}&delay=${delay}`),
        $fetch<string>(storePage),
      ])
      if (!getNuxtPayload(html).includes('"pinia"')) {
        pagesWithoutState.push(storePage)
      }
    }
    expect(pagesWithoutState).toEqual([])
  })

  it('can auto import from layers', async () => {
    expect(await $fetch('/')).toContain('Layer store: 0')
  })
})

function getNuxtPayload(html: string) {
  return html.match(/<script[^>]+id="__NUXT_DATA__"[^>]*>(.*?)<\/script>/s)![1]
}
