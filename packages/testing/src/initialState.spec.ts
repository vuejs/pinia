import { describe, it, expect, vi } from 'vitest'
import { createTestingPinia, TestingOptions } from './testing'
import { defineStore } from 'pinia'
import { mount } from '@vue/test-utils'
import {
  computed,
  defineComponent,
  effect,
  reactive,
  readonly,
  ref,
  shallowRef,
  toRaw,
  watch,
} from 'vue'

describe('Testing: initial state', () => {
  const useCounter = defineStore('counter', {
    state: () => ({ n: 0, nested: { n: 0, other: false } }),
    actions: {
      increment(amount = 1) {
        this.n += amount
      },
    },
  })

  const Counter = defineComponent({
    setup() {
      const counter = useCounter()
      return { counter }
    },
    template: `
    <button @click="counter.increment()">+1</button>
    <span>{{ counter.n }}</span>
    <button @click="counter.increment(10)">+10</button>
    `,
  })

  function factory(options?: TestingOptions) {
    const wrapper = mount(Counter, {
      global: {
        plugins: [createTestingPinia(options)],
      },
    })

    const counter = useCounter()

    return { wrapper, counter }
  }

  it('can set an initial state', () => {
    const { counter } = factory({
      initialState: { counter: { n: 10 } },
    })
    expect(counter.nested).toEqual({ n: 0, other: false })
    expect(counter.n).toBe(10)
    counter.n++
    expect(counter.n).toBe(11)
  })

  it('can provide objects', () => {
    const { counter } = factory({
      initialState: { counter: { nested: { n: 10 } } },
    })
    expect(counter.n).toBe(0)
    expect(counter.nested.other).toBe(false)
    expect(counter.nested.n).toBe(10)
    counter.nested.n++
    expect(counter.nested.n).toBe(11)
  })

  for (const makeRef of [shallowRef, ref]) {
    it(`updates cached setup computations when initializing ${makeRef.name} state`, () => {
      const observed: number[] = []
      const useStore = defineStore('cached', () => {
        const nested = makeRef({ n: 0, other: false })
        const double = computed(() => nested.value.n * 2)
        // Setup logic can read a computed or start effects before plugins run.
        expect(double.value).toBe(0)
        effect(() => observed.push(nested.value.n))
        return { nested, double }
      })
      const initialState = { cached: { nested: { n: 10 } } }
      const store = useStore(createTestingPinia({ initialState }))

      expect(store.nested).toEqual({ n: 10, other: false })
      expect(store.double).toBe(20)
      expect(observed).toEqual([0, 10])
      expect(initialState).toEqual({ cached: { nested: { n: 10 } } })
    })
  }

  it('initializes nested shallow refs and preserves replacement and unpatched state', () => {
    const observed: number[] = []
    const useStore = defineStore('nested-refs', () => {
      const nested = ref({ counter: shallowRef({ n: 0, other: true }) })
      const replaced = shallowRef(0)
      const untouched = shallowRef({ n: 3 })
      effect(() =>
        observed.push(
          nested.value.counter.n + replaced.value + untouched.value.n
        )
      )
      return { nested, replaced, untouched }
    })
    const replacement = 5
    const store = useStore(
      createTestingPinia({
        initialState: {
          'nested-refs': {
            nested: { counter: { n: 2 } },
            replaced: replacement,
          },
        },
      })
    )

    expect(store.nested.counter).toEqual({ n: 2, other: true })
    expect(store.replaced).toBe(replacement)
    expect(store.untouched.n).toBe(3)
    expect(observed).toEqual([3, 5, 10])
  })

  it('applies initial state to reactive collections in setup stores', () => {
    const useStore = defineStore('reactive-collections', () => {
      const list = reactive([1, 2])
      const map = reactive(new Map([['a', 1]]))
      const set = reactive(new Set(['a']))
      return { list, map, set }
    })

    const store = useStore(
      createTestingPinia({
        initialState: {
          'reactive-collections': {
            list: [9],
            map: new Map([['b', 2]]),
            set: new Set(['b']),
          },
        },
      })
    )

    expect(store.list).toEqual([9])
    expect(store.map).toEqual(new Map([['b', 2]]))
    expect(store.set).toEqual(new Set(['b']))
    expect(store.$state.list).toEqual([9])
    expect(store.$state.map).toEqual(new Map([['b', 2]]))
    expect(store.$state.set).toEqual(new Set(['b']))
    expect(store.list).toBe(store.$state.list)
    expect(store.map).toBe(store.$state.map)
    expect(store.set).toBe(store.$state.set)
  })

  it('preserves sparse array holes in initial state', () => {
    const useStore = defineStore('sparse-array', () => ({
      list: reactive([1, 2]),
    }))

    const sparse = [, 9]
    const store = useStore(
      createTestingPinia({
        initialState: { 'sparse-array': { list: sparse } },
      })
    )

    expect(store.list).toHaveLength(2)
    expect(store.list[1]).toBe(9)
    expect(0 in store.list).toBe(false)
    expect(store.$state.list).toHaveLength(2)
    expect(store.$state.list[1]).toBe(9)
    expect(0 in store.$state.list).toBe(false)
  })

  it('keeps a collection shared with initialState when it is the same raw object', () => {
    const rawMap = new Map([['a', 1]])
    const rawSet = new Set(['a'])
    const useStore = defineStore('shared-collections', () => ({
      map: reactive(rawMap),
      set: reactive(rawSet),
    }))

    const store = useStore(
      createTestingPinia({
        initialState: {
          'shared-collections': { map: rawMap, set: rawSet },
        },
      })
    )

    expect(store.map).toEqual(new Map([['a', 1]]))
    expect(store.set).toEqual(new Set(['a']))
    expect(store.$state.map).toEqual(new Map([['a', 1]]))
    expect(store.$state.set).toEqual(new Set(['a']))
    expect(toRaw(store.map)).toBe(rawMap)
    expect(toRaw(store.set)).toBe(rawSet)
  })

  it('applies a large initial array without exceeding the argument limit', () => {
    const large = Array.from({ length: 200_000 }, (_, index) => index)
    const useStore = defineStore('large-collection', () => ({
      list: reactive([0]),
    }))

    const store = useStore(
      createTestingPinia({
        initialState: { 'large-collection': { list: large } },
      })
    )

    expect(store.list).toHaveLength(200_000)
    expect(store.list[199_999]).toBe(199_999)
    expect(store.$state.list).toHaveLength(200_000)
  })

  it('does not mutate shared collections in options stores', () => {
    const DEFAULT_ITEMS = ['a', 'b']
    const DEFAULT_MAP = new Map([['a', 1]])
    const DEFAULT_SET = new Set(['a'])
    const useStore = defineStore('options-shared-defaults', {
      state: () => ({
        items: DEFAULT_ITEMS,
        map: DEFAULT_MAP,
        set: DEFAULT_SET,
        nested: { tags: DEFAULT_ITEMS },
      }),
    })
    const patchedItems = ['override']

    const store = useStore(
      createTestingPinia({
        initialState: {
          'options-shared-defaults': {
            items: patchedItems,
            map: new Map([['b', 2]]),
            set: new Set(['b']),
            nested: { tags: ['nested-override'] },
          },
        },
      })
    )

    expect(store.items).toEqual(['override'])
    expect(store.nested.tags).toEqual(['nested-override'])
    expect(toRaw(store.items)).toBe(patchedItems)
    expect(DEFAULT_ITEMS).toEqual(['a', 'b'])
    expect(DEFAULT_MAP).toEqual(new Map([['a', 1]]))
    expect(DEFAULT_SET).toEqual(new Set(['a']))

    store.$reset()
    expect(store.items).toEqual(['a', 'b'])

    const fresh = useStore(createTestingPinia())
    expect(fresh.items).toEqual(['a', 'b'])
    expect(fresh.map).toEqual(new Map([['a', 1]]))
    expect(fresh.set).toEqual(new Set(['a']))
  })

  it('does not mutate collections nested in setup store objects', () => {
    const REF_TAGS = ['ref-default']
    const REACTIVE_TAGS = ['reactive-default']
    const useStore = defineStore('nested-collections', () => ({
      refObj: ref({ tags: REF_TAGS }),
      reactiveObj: reactive({ tags: REACTIVE_TAGS }),
    }))

    const store = useStore(
      createTestingPinia({
        initialState: {
          'nested-collections': {
            refObj: { tags: ['ref-override'] },
            reactiveObj: { tags: ['reactive-override'] },
          },
        },
      })
    )

    expect(store.refObj.tags).toEqual(['ref-override'])
    expect(store.reactiveObj.tags).toEqual(['reactive-override'])
    expect(REF_TAGS).toEqual(['ref-default'])
    expect(REACTIVE_TAGS).toEqual(['reactive-default'])
  })

  it('uses a stable fixture snapshot when collections alias across keys', () => {
    const ARR_A = [1]
    const ARR_B = [2]
    const MAP_A = new Map([['k', 'a']])
    const MAP_B = new Map([['k', 'b']])
    const SET_A = new Set(['a'])
    const SET_B = new Set(['b'])
    const useStore = defineStore('aliased-collections', () => ({
      arrA: reactive(ARR_A),
      arrB: reactive(ARR_B),
      mapA: reactive(MAP_A),
      mapB: reactive(MAP_B),
      setA: reactive(SET_A),
      setB: reactive(SET_B),
    }))

    const store = useStore(
      createTestingPinia({
        initialState: {
          'aliased-collections': {
            arrA: ARR_B,
            arrB: ARR_A,
            mapA: MAP_B,
            mapB: MAP_A,
            setA: SET_B,
            setB: SET_A,
          },
        },
      })
    )

    expect(store.arrA).toEqual([2])
    expect(store.arrB).toEqual([1])
    expect(store.mapA).toEqual(new Map([['k', 'b']]))
    expect(store.mapB).toEqual(new Map([['k', 'a']]))
    expect(store.setA).toEqual(new Set(['b']))
    expect(store.setB).toEqual(new Set(['a']))
    expect(store.$state.arrA).toEqual([2])
    expect(store.$state.arrB).toEqual([1])
  })

  it('keeps a same-raw collection untouched by the snapshot', () => {
    const rawMap = new Map([['a', 1]])
    const sizes: number[] = []
    const useStore = defineStore('same-raw-map', () => {
      const map = reactive(rawMap)
      watch(map, () => sizes.push(map.size), { flush: 'sync' })
      return { map }
    })

    const store = useStore(
      createTestingPinia({ initialState: { 'same-raw-map': { map: rawMap } } })
    )

    expect(sizes).toEqual([])
    expect(store.map).toEqual(new Map([['a', 1]]))
    expect(store.$state.map).toEqual(new Map([['a', 1]]))
    expect(toRaw(store.map)).toBe(rawMap)
  })

  it('merges collections in place for a setup store with a state option', () => {
    const useStore = defineStore(
      'setup-with-state-option',
      () => ({ list: reactive([1]) }),
      // Not part of the public setup-store options type, but possible in JS.
      { state: () => ({}) } as any
    )

    const store = useStore(
      createTestingPinia({
        initialState: { 'setup-with-state-option': { list: [9] } },
      })
    )

    expect(store.$state.list).toEqual([9])
    expect(store.list).toBe(store.$state.list)
  })

  it('does not write to readonly collections', () => {
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
    const useStore = defineStore('readonly-collections', () => ({
      list: readonly(reactive([9])),
      map: readonly(reactive(new Map([['b', 2]]))),
      set: readonly(reactive(new Set(['b']))),
    }))

    const store = useStore(
      createTestingPinia({
        initialState: {
          'readonly-collections': {
            list: [1, 2],
            map: new Map([['c', 3]]),
            set: new Set(['c']),
          },
        },
      })
    )

    expect(warn).not.toHaveBeenCalled()
    expect(store.$state.list).toEqual([1, 2])
    expect(store.$state.map).toEqual(new Map([['c', 3]]))
    expect(store.$state.set).toEqual(new Set(['c']))
    // Like Pinia hydration, the readonly store values keep their defaults.
    expect(store.list).toEqual([9])
    expect(store.map).toEqual(new Map([['b', 2]]))
    expect(store.set).toEqual(new Set(['b']))
    warn.mockRestore()
  })

  it('hydrates a dense array in one sync watcher notification', () => {
    const states: number[][] = []
    const useStore = defineStore('sync-watch', () => {
      const list = reactive([0])
      watch(list, () => states.push([...list]), { flush: 'sync' })
      return { list }
    })

    const store = useStore(
      createTestingPinia({
        initialState: { 'sync-watch': { list: [1, 2, 3] } },
      })
    )

    expect(store.list).toEqual([1, 2, 3])
    expect(states).toEqual([[1, 2, 3]])
  })

  it('can set an initial state with no app', () => {
    const pinia = createTestingPinia({
      initialState: {
        counter: { n: 20 },
      },
    })
    const counter = useCounter(pinia)
    expect(counter.nested).toEqual({ n: 0, other: false })
    expect(counter.n).toBe(20)
    counter.n++
    expect(counter.n).toBe(21)
  })

  it('ignores __proto__ keys in initialState', () => {
    const pinia = createTestingPinia({
      initialState: {
        counter: JSON.parse('{"nested":{"__proto__":{"x":1}}}'),
      },
    })
    const counter = useCounter(pinia)
    expect((counter.nested as any).x).toBeUndefined()
  })
})
