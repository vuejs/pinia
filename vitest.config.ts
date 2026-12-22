import { defineConfig } from 'vitest/config'
import { fileURLToPath, URL } from 'node:url'
import { resolve } from 'node:path'

export default defineConfig({
  define: {
    __DEV__: 'true',
    __TEST__: 'true',
    __BROWSER__: 'true',
    __USE_DEVTOOLS__: 'false',
  },
  resolve: {
    alias: [
      {
        find: /^@pinia\/(.*?)$/,
        replacement: fileURLToPath(
          new URL('./packages/packages/$1/src', import.meta.url)
        ),
      },
      {
        find: /^pinia$/,
        replacement: fileURLToPath(
          new URL('./packages/pinia/src', import.meta.url)
        ),
      },
      {
        // controllable stub for the devtools integration, see
        // packages/pinia/__tests__/devtools-api-stub.ts. No test exercises
        // the real module (`__USE_DEVTOOLS__` is `false` in tests).
        find: /^@vue\/devtools-api$/,
        replacement: fileURLToPath(
          new URL(
            './packages/pinia/__tests__/devtools-api-stub.ts',
            import.meta.url
          )
        ),
      },
    ],
  },

  test: {
    include: ['src/**/*.{test,spec}.ts', '__tests__/**/*.{test,spec}.ts'],
    setupFiles: [
      fileURLToPath(
        new URL('./packages/pinia/__tests__/vitest-setup.ts', import.meta.url)
      ),
    ],
    environment: 'happy-dom',
    fakeTimers: {
      // easier to read, some date in 2001
      now: 1_000_000_000_000,
    },
    typecheck: {
      enabled: true,
      // test-dts checks the built types, see `pnpm test:dts`
      exclude: ['**/node_modules/**', '**/test-dts/**'],
    },
    coverage: {
      enabled: true,
      provider: 'v8',
      reporter: ['text', 'lcovonly', 'html'],
      include: [
        'packages/pinia/src',
        // FIXME: enable when nuxt tests are fixed
        // 'packages/nuxt/src',
        'packages/testing/src',
      ],
      exclude: [
        '**/src/index.ts',
        '**/*.{test,spec}.ts',
        '**/*.test-d.ts',
        'packages/pinia/src/devtools/**',
        'packages/pinia/src/hmr.ts',
      ],
    },
    projects: [
      {
        extends: true,
        test: {
          name: 'pinia',
          root: './packages/pinia',
        },
      },
      {
        extends: true,
        test: {
          name: '@pinia/nuxt',
          root: './packages/nuxt',
          environment: 'node',
          include: ['test/**/*.{spec,test}.ts'],
        },
      },
      {
        extends: true,
        test: {
          name: '@pinia/testing',
          root: './packages/testing',
          globals: true,
        },
      },
    ],
  },
})
