import {
  computed,
  createApp,
  isReactive,
  isReadonly,
  isRef,
  isShallow,
  toRaw,
  triggerRef,
} from 'vue'
import type { App, ComputedRef, WritableComputedRef } from 'vue'
import {
  type Pinia,
  type PiniaPlugin,
  setActivePinia,
  createPinia,
  type StateTree,
  type _DeepPartial,
  type PiniaPluginContext,
  type StoreGeneric,
} from 'pinia'
// NOTE: the implementation type is correct and contains up to date types
// while the other types hide internal properties
import type { ComputedRefImpl } from '@vue/reactivity'
import { diagnostics } from './diagnostics'

export interface TestingOptions {
  /**
   * Allows defining a partial initial state of all your stores. This state gets applied after a store is created,
   * allowing you to only set a few properties that are required in your test.
   */
  initialState?: StateTree

  /**
   * Plugins to be installed before the testing plugin. Add any plugins used in
   * your application that will be used while testing.
   */
  plugins?: PiniaPlugin[]

  /**
   * When set to false, actions are only spied, but they will still get executed. When
   * set to true, **all** actions will be replaced with spies, resulting in their code
   * not being executed. When set to an array of action names, only those actions
   * will be stubbed. When set to a function, it will be called for each action with
   * the action name and store instance, and should return true to stub the action.
   *
   * NOTE: when providing `createSpy()`,
   * it will **only** make the `fn` argument `undefined`. You still have to
   * handle this in `createSpy()`.
   *
   * @default true
   */
  stubActions?:
    | boolean
    | string[]
    | ((actionName: string, store: StoreGeneric) => boolean)

  /**
   * When set to true, calls to `$patch()` won't change the state. Defaults to
   * false. NOTE: when providing `createSpy()`, it will **only** make the `fn`
   * argument `undefined`. You still have to handle this in `createSpy()`.
   */
  stubPatch?: boolean

  /**
   * When set to true, calls to `$reset()` won't change the state. Defaults to
   * false.
   */
  stubReset?: boolean

  /**
   * Creates an empty App and calls `app.use(pinia)` with the created testing
   * pinia. This allows you to use plugins while unit testing stores as
   * plugins **will wait for pinia to be installed in order to be executed**.
   * Defaults to false.
   */
  fakeApp?: boolean

  /**
   * Function used to create a spy for actions and `$patch()`. Pre-configured
   * with `jest.fn` in Jest projects or `vi.fn` in Vitest projects if
   * `globals: true` is set.
   */
  createSpy?: (fn?: (...args: any[]) => any) => (...args: any[]) => any
}

/**
 * Pinia instance specifically designed for testing. Extends a regular
 * `Pinia` instance with test specific properties.
 */
export interface TestingPinia extends Pinia {
  /** App used by Pinia */
  app: App
}

declare var vi:
  | undefined
  | {
      fn: (fn?: (...args: any[]) => any) => (...args: any[]) => any
    }

/**
 * Creates a pinia instance designed for unit tests that **requires mocking**
 * the stores. By default, **all actions are mocked** and therefore not
 * executed. This allows you to unit test your store and components separately.
 * You can change this with the `stubActions` option. If you are using jest,
 * they are replaced with `jest.fn()`, otherwise, you must provide your own
 * `createSpy` option.
 *
 * @param options - options to configure the testing pinia
 * @returns a augmented pinia instance
 */
export function createTestingPinia({
  initialState = {},
  plugins = [],
  stubActions = true,
  stubPatch = false,
  stubReset = false,
  fakeApp = false,
  createSpy: _createSpy,
}: TestingOptions = {}): TestingPinia {
  const pinia = createPinia()

  // allow adding initial state
  pinia._p.push(({ store }) => {
    if (initialState[store.$id]) {
      // Options stores expose every `$state` key as a ref on the raw store;
      // setup stores expose reactive collections directly. Only setup stores
      // share those collections with `$state` and need in-place merging.
      // Don't infer this from `options.state`: a setup store can pass it too.
      const rawStore = toRaw(store) as Record<string, unknown>
      const mergeCollectionsInPlace = Object.keys(store.$state).some(
        (key) => !isRef(rawStore[key])
      )
      // A fixture may alias one collection under several keys. In-place
      // merging mutates the first target, so later keys must read a snapshot
      // instead of the already-mutated source.
      const patchState = mergeCollectionsInPlace
        ? snapshotCollections(initialState[store.$id], store.$state)
        : initialState[store.$id]
      mergeReactiveObjects(store.$state, patchState, mergeCollectionsInPlace)
    }
  })

  // bypass waiting for the app to be installed to ensure the action stubbing happens last
  plugins.forEach((plugin) => pinia._p.push(plugin))

  // allow computed to be manually overridden
  pinia._p.push(WritableComputed)

  const createSpy =
    _createSpy ||
    // @ts-ignore
    (typeof jest !== 'undefined' && (jest.fn as typeof _createSpy)) ||
    (typeof vi !== 'undefined' && vi.fn)
  /* istanbul ignore if */
  if (!createSpy) {
    throw diagnostics.PINIA_TESTING_C0001()
  } else if (
    typeof createSpy !== 'function' ||
    // When users pass vi.fn() instead of vi.fn
    // https://github.com/vuejs/pinia/issues/2896
    'mockReturnValue' in createSpy
  ) {
    throw diagnostics.PINIA_TESTING_C0002()
  }

  // stub actions
  pinia._p.push(({ store, options }) => {
    Object.keys(options.actions).forEach((action) => {
      if (action === '$reset') return

      store[action] = shouldStubAction(stubActions, action, store)
        ? createSpy()
        : createSpy(store[action])
    })

    store.$patch = stubPatch ? createSpy() : createSpy(store.$patch)
    store.$reset = stubReset ? createSpy() : createSpy(store.$reset)
  })

  if (fakeApp) {
    const app = createApp({})
    app.use(pinia)
  }

  pinia._testing = true

  setActivePinia(pinia)

  Object.defineProperty(pinia, 'app', {
    configurable: true,
    enumerable: true,
    get(): App {
      return this._a
    },
  })

  return pinia as TestingPinia
}

// Above this, splicing all items would hit the engine argument limit.
const MAX_SPLICE_LENGTH = 10_000

function snapshotCollections<T extends StateTree>(
  state: _DeepPartial<T>,
  target: T
): _DeepPartial<T> {
  const snapshot = { ...state } as Record<string, unknown>
  for (const key of Object.keys(snapshot)) {
    const value = snapshot[key]
    // Keep same-raw values so the merge identity guard stays a no-op.
    if (toRaw(value) === toRaw(target[key])) continue
    if (Array.isArray(value)) {
      // slice preserves sparse holes
      snapshot[key] = value.slice()
    } else if (value instanceof Map) {
      snapshot[key] = new Map(value)
    } else if (value instanceof Set) {
      snapshot[key] = new Set(value)
    }
  }
  return snapshot as _DeepPartial<T>
}

function mergeReactiveObjects<T extends StateTree>(
  target: T,
  patchToApply: _DeepPartial<T>,
  mergeCollectionsInPlace = false
): T {
  // no need to go through symbols because they cannot be serialized anyway
  for (const key in patchToApply) {
    if (key === '__proto__' || !Object.hasOwn(patchToApply, key)) continue
    const subPatch = patchToApply[key]
    const targetValue = target[key]
    // Top-level setup store reactive collections are shared with the state
    // tree, so replacing them would leave the store and `$state` out of sync.
    // Mutate them in place instead, like store hydration does. Options stores
    // and nested collections keep replacement semantics.
    const rawTargetValue = toRaw(target)[key]
    if (
      mergeCollectionsInPlace &&
      isReactive(targetValue) &&
      !isReadonly(targetValue) &&
      !isRef(rawTargetValue)
    ) {
      const current = targetValue as any
      const patch = subPatch as any
      // A patch that is the same raw collection already has the desired
      // contents; clearing it here would empty the source we read from.
      if (toRaw(current) === toRaw(patch)) continue
      if (current instanceof Map && patch instanceof Map) {
        // shortcut: Map has no bulk mutation API, so sync watchers still fire
        // per size change. Upgrade if Vue exposes batched reactive triggers.
        current.clear()
        patch.forEach((value, mapKey) => current.set(mapKey, value))
        continue
      } else if (current instanceof Set && patch instanceof Set) {
        // shortcut: Set has no bulk mutation API, so sync watchers still fire
        // per size change. Upgrade if Vue exposes batched reactive triggers.
        current.clear()
        patch.forEach((value) => current.add(value))
        continue
      } else if (Array.isArray(current) && Array.isArray(patch)) {
        // One splice gives sync watchers the final array instead of every
        // intermediate index. Huge or sparse patches still need indexed writes
        // (argument limit; forEach skips holes so sparse length is preserved).
        if (patch.length <= MAX_SPLICE_LENGTH && isDenseArray(patch)) {
          current.splice(0, current.length, ...patch)
        } else {
          current.length = 0
          current.length = patch.length
          patch.forEach((value, index) => {
            current[index] = value
          })
        }
        continue
      }
    }
    if (
      isPlainObject(targetValue) &&
      isPlainObject(subPatch) &&
      Object.hasOwn(target, key) &&
      !isRef(subPatch) &&
      !isReactive(subPatch)
    ) {
      target[key] = mergeReactiveObjects(targetValue, subPatch)
      const targetRef = toRaw(target)[key]
      if (isRef(targetRef) && isShallow(targetRef)) triggerRef(targetRef)
    } else {
      // @ts-expect-error: subPatch is a valid value
      target[key] =
        //
        subPatch
    }
  }

  return target
}

function isDenseArray(array: unknown[]): boolean {
  for (let index = 0; index < array.length; index++) {
    if (!(index in array)) return false
  }
  return true
}

function isPlainObject<S extends StateTree>(value: S | unknown): value is S
function isPlainObject(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  o: any
): o is StateTree {
  return (
    o &&
    typeof o === 'object' &&
    Object.prototype.toString.call(o) === '[object Object]' &&
    typeof o.toJSON !== 'function'
  )
}

function isComputed<T>(
  v: ComputedRef<T> | WritableComputedRef<T> | unknown
): v is (ComputedRef<T> | WritableComputedRef<T>) & ComputedRefImpl<T> {
  return !!v && isRef(v) && 'effect' in v
}

function WritableComputed({ store }: PiniaPluginContext) {
  const rawStore = toRaw(store)
  for (const key in rawStore) {
    const originalComputed = rawStore[key]
    if (isComputed(originalComputed)) {
      const originalFn = originalComputed.fn
      // override the computed with a new one
      const overriddenFn = () =>
        // @ts-expect-error: internal cached value
        originalComputed._value
      // originalComputed.fn = overriddenFn

      rawStore[key] = computed<unknown>({
        get() {
          return originalComputed.value
        },
        set(newValue) {
          // reset the computed to its original value by setting it to its initial state
          if (newValue === undefined) {
            originalComputed.fn = originalFn
            // @ts-expect-error: private api to remove the current cached value
            delete originalComputed._value
            // @ts-expect-error: private api to force the recomputation
            originalComputed._dirty = true
            // a computed with subscribers only recomputes if flagged as dirty
            // @ts-expect-error: private api
            originalComputed.flags |= 16 /* EffectFlags.DIRTY */
          } else {
            originalComputed.fn = overriddenFn
            // @ts-expect-error: private api
            originalComputed._value = newValue
          }
          // this allows to trigger the original computed in setup stores
          triggerRef(originalComputed)
        },
      })
    }
  }
}

/**
 * Should the given action be stubbed?
 *
 * @param stubActions - config option
 * @param action - action name
 * @param store - Store instance
 */
function shouldStubAction(
  stubActions: TestingOptions['stubActions'],
  action: string,
  store: StoreGeneric
): boolean {
  if (typeof stubActions === 'boolean') {
    return stubActions
  } else if (Array.isArray(stubActions)) {
    return stubActions.includes(action)
  } else if (typeof stubActions === 'function') {
    return stubActions(action, store)
  }
  return false
}
