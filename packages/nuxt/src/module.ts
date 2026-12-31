/**
 * @module @pinia/nuxt
 */
import {
  defineNuxtModule,
  addPlugin,
  addImports,
  createResolver,
  addImportsDir,
  getLayerDirectories,
  addVitePlugin,
} from '@nuxt/kit'
import type { NuxtModule } from '@nuxt/schema'
import { fileURLToPath } from 'node:url'
import { autoRegisterHMRPlugin } from './auto-hmr-plugin'

export interface ModuleOptions {
  /**
   * Automatically add stores dirs to the auto imports. This is the same as
   * directly adding the dirs to the `imports.dirs` option. If you want to
   * also import nested stores, you can use the glob pattern `stores/**`.
   * Paths are relative to the `srcDir` of the app and of each layer (which
   * defaults to `app/` on Nuxt 4+), so don't include `app/` in them when
   * using the default `app/` layout
   *
   * @default ['stores']
   */
  storesDirs?: string[]
}

const module: NuxtModule<ModuleOptions> = defineNuxtModule<ModuleOptions>({
  meta: {
    name: 'pinia',
    configKey: 'pinia',
    compatibility: {
      nuxt: '^3.15.0 || ^4.0.0 || ^5.0.0-0',
    },
  },
  defaults: {},
  setup(options, nuxt) {
    // configure transpilation
    const { resolve } = createResolver(import.meta.url)
    const runtimeDir = fileURLToPath(new URL('./runtime', import.meta.url))

    // Transpile runtime
    nuxt.options.build.transpile.push(resolve(runtimeDir))

    // avoids having multiple copies of pinia
    nuxt.options.vite.optimizeDeps ??= {}
    nuxt.options.vite.optimizeDeps.exclude ??= []
    if (!nuxt.options.vite.optimizeDeps.exclude.includes('pinia')) {
      nuxt.options.vite.optimizeDeps.exclude.push('pinia')
    }

    nuxt.hook('prepare:types', ({ references }) => {
      references.push({ types: '@pinia/nuxt' })
    })

    // Add runtime plugin before the router plugin
    // https://github.com/nuxt/framework/issues/9130
    nuxt.hook('modules:done', () => {
      addPlugin(resolve(runtimeDir, 'plugin'))
      addPlugin(resolve(runtimeDir, 'payload-plugin'))
    })

    // Add auto imports
    const composables = resolve(runtimeDir, 'composables')
    addImports([
      { from: composables, name: 'defineStore' },
      { from: composables, name: 'acceptHMRUpdate' },
      { from: composables, name: 'usePinia' },
      { from: composables, name: 'storeToRefs' },
    ])

    if (!options.storesDirs) {
      // keep it relative so it gets resolved against each layer's app dir below
      options.storesDirs = ['stores']
    }

    if (options.storesDirs) {
      const layers = getLayerDirectories(nuxt)

      for (const storeDir of options.storesDirs) {
        for (const layer of layers) {
          addImportsDir(resolve(layer.app, storeDir))
        }
      }
    }

    // Register automatic hmr code plugin - dev mode only
    if (nuxt.options.dev) {
      addVitePlugin(autoRegisterHMRPlugin(resolve(nuxt.options.rootDir)))
    }
  },
})

export default module
