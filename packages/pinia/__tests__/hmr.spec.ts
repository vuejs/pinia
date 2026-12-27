import { beforeEach, describe, it, expect, vi } from 'vitest'
import {
  computed,
  reactive,
  ref,
  shallowReactive,
  shallowRef,
  toRefs,
  watch,
} from 'vue'
import {
  createPinia,
  defineStore,
  DefineStoreOptions,
  setActivePinia,
  StateTree,
} from '../src'
import { patchObject } from '../src/hmr'

function defineOptions<
  O extends Omit<DefineStoreOptions<string, StateTree, any, any>, 'id'>,
>(options: O): O {
  return options
}

describe('HMR', () => {
  const baseOptions = defineOptions({
    state: () => ({
      n: 0,
      arr: [],
      nestedArr: {
        arr: [],
      },
      nested: {
        a: 'a',
      },
    }),

    actions: {
      increment(amount = 1) {
        // @ts-ignore
        this.n += amount
      },
    },

    getters: {
      double: (state: any) => state.n * 2,
    },
  })

  beforeEach(() => {
    setActivePinia(createPinia())
  })

  describe('Setup store', () => {
    const baseSetup = () => {
      const state = reactive({
        n: 0,
        arr: [],
        nestedArr: {
          arr: [],
        },
        nested: {
          a: 'a',
        },
      })

      function increment(amount = 1) {
        state.n += amount
      }

      const double = computed(() => state.n * 2)

      return { ...toRefs(state), increment, double }
    }

    describe('state', () => {
      it('adds new state properties', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()
        store.n++

        // simulate a hmr
        defineStore('id', () => {
          const state = reactive({
            newOne: 'hey',
            n: 0,
          })

          function increment(amount = 1) {
            state.n += amount
          }

          const double = computed(() => state.n * 2)

          return { ...toRefs(state), increment, double }
        })(null, store)

        expect(store.$state).toEqual({ n: 1, newOne: 'hey' })
        expect(store.n).toBe(1)
        expect(store.newOne).toBe('hey')

        defineStore('id', () => {
          const state = reactive({
            other: 'new',
            n: 0,
          })

          function increment(amount = 1) {
            state.n += amount
          }

          const double = computed(() => state.n * 2)

          return { ...toRefs(state), increment, double }
        })(null, store)

        expect(store.$state).toEqual({ n: 1, other: 'new' })
        expect(store.n).toBe(1)
        expect(store).not.toHaveProperty('newOne')
        expect(store.other).toBe('new')
      })

      it('keeps state reactive', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()

        const directSpy = vi.fn()
        const $stateSpy = vi.fn()

        watch(() => store.n, directSpy, { flush: 'sync' })
        watch(() => store.$state.n, $stateSpy, { flush: 'sync' })

        // simulate a hmr
        defineStore('id', () => {
          const state = reactive({
            newOne: 'hey',
            n: 0,
          })

          function increment(amount = 1) {
            state.n += amount
          }

          const double = computed(() => state.n * 2)

          return { ...toRefs(state), increment, double }
        })(null, store)

        expect(directSpy).toHaveBeenCalledTimes(0)
        expect($stateSpy).toHaveBeenCalledTimes(0)

        store.n++
        expect(directSpy).toHaveBeenCalledTimes(1)
        expect($stateSpy).toHaveBeenCalledTimes(1)
        store.$state.n++
        expect(directSpy).toHaveBeenCalledTimes(2)
        expect($stateSpy).toHaveBeenCalledTimes(2)

        defineStore('id', () => {
          const state = reactive({
            other: 'new',
            n: 0,
          })

          function increment(amount = 1) {
            state.n += amount
          }

          const double = computed(() => state.n * 2)

          return { ...toRefs(state), increment, double }
        })(null, store)

        store.n++
        expect(directSpy).toHaveBeenCalledTimes(3)
        expect($stateSpy).toHaveBeenCalledTimes(3)

        store.$state.n++
        expect(directSpy).toHaveBeenCalledTimes(4)
        expect($stateSpy).toHaveBeenCalledTimes(4)
      })

      it('keeps runtime-added properties of a ref object (#2611)', () => {
        const setup = () => {
          const counter = ref<{ nr: number; sign?: 'positive' | 'negative' }>({
            nr: 0,
          })
          function increment() {
            counter.value.nr++
            counter.value.sign = counter.value.nr > 0 ? 'positive' : 'negative'
          }
          return { counter, increment }
        }

        const useStore = defineStore('id', setup)
        const store: any = useStore()
        store.increment()
        expect(store.$state).toEqual({ counter: { nr: 1, sign: 'positive' } })

        // simulate a hmr with the same definition: the new module reinitializes
        // `counter` to `{ nr: 0 }`, without the optional `sign` property
        defineStore('id', setup)(null, store)

        // both the explicitly defined `nr` and the runtime-added `sign` must be
        // preserved
        expect(store.$state).toEqual({ counter: { nr: 1, sign: 'positive' } })
        expect(store.counter).toEqual({ nr: 1, sign: 'positive' })
      })

      it('removes declared properties when a ref object is emptied', () => {
        const setup = () => {
          const nested = ref({ a: 'a', b: 'b' })
          return { nested }
        }

        const useStore = defineStore('id', setup)
        const store = useStore()
        store.nested.a = 'changed'

        // simulate a hmr that empties the object definition
        defineStore('id', () => {
          const nested = ref<Record<string, string>>({})
          return { nested }
        })(null, store)

        expect(store.$state).toEqual({ nested: {} })
      })

      it('keeps an empty ref object definition unchanged', () => {
        const setup = () => {
          const profile = ref<Record<string, string>>({})
          return { profile }
        }
        const useStore = defineStore('id', setup)
        const store = useStore()

        defineStore('id', setup)(null, store)

        expect(store.profile).toEqual({})
      })

      it('removes deleted declared properties and keeps runtime-added ones', () => {
        const useStore = defineStore('id', () => {
          const nested = ref<Record<string, string>>({ a: 'a', b: 'b' })
          return { nested }
        })
        const store = useStore()
        store.nested.a = 'a changed'
        store.nested.b = 'b changed'
        store.nested.runtime = 'added'

        defineStore('id', () => {
          const nested = ref<Record<string, string>>({ b: 'new', c: 'c' })
          return { nested }
        })(null, store)

        expect(store.nested).toEqual({
          b: 'b changed',
          c: 'c',
          runtime: 'added',
        })
      })

      it('replaces an updated shallowRef', () => {
        const useStore = defineStore('id', () => {
          const nested = shallowRef<Record<string, string>>({ a: 'a' })
          return { nested }
        })
        const store = useStore()
        store.nested.a = 'changed'
        store.nested.runtime = 'added'

        defineStore('id', () => {
          const nested = shallowRef<Record<string, string>>({ b: 'b' })
          return { nested }
        })(null, store)

        expect(store.nested).toEqual({ b: 'b' })
      })

      it('keeps changed properties of a shallowRef', () => {
        const useStore = defineStore('id', () => {
          const nested = shallowRef<Record<string, string>>({
            a: 'a',
            c: 'deleted',
          })
          return { nested }
        })
        const store = useStore()
        store.nested.a = 'changed'

        defineStore('id', () => {
          const nested = shallowRef<Record<string, string>>({
            a: 'changed',
            b: 'b',
          })
          return { nested }
        })(null, store)

        expect(store.nested).toEqual({ a: 'changed', b: 'b' })
      })

      it('merges a shallow reactive value without merging nested objects', () => {
        const useStore = defineStore('id', () => {
          const nested = shallowReactive<{
            child: { old: string }
            [x: string]: unknown
          }>({
            a: 'a',
            child: { old: 'old' },
          })
          return { nested }
        })
        const store = useStore()
        store.nested.a = 'changed'
        store.nested.child.old = 'changed'
        store.nested.runtime = 'added'

        defineStore('id', () => {
          const nested = shallowReactive({
            b: 'b',
            child: { new: 'new' },
          })
          return { nested }
        })(null, store)

        expect(store.nested).toEqual({
          b: 'b',
          child: { old: 'changed' },
          runtime: 'added',
        })
      })
    })

    describe('actions', () => {
      it('adds new actions', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()

        // simulate a hmr
        defineStore('id', () => {
          const data = baseSetup()
          function decrement() {
            data.n.value--
          }
          return { ...data, decrement }
        })(null, store)

        store.increment()
        expect(store.n).toBe(1)
        expect(store.$state.n).toBe(1)
        store.decrement()
        expect(store.n).toBe(0)
        expect(store.$state.n).toBe(0)

        defineStore('id', baseSetup)(null, store)

        store.increment()
        expect(store.n).toBe(1)
        expect(store.$state.n).toBe(1)
        expect(store).not.toHaveProperty('decrement')
      })
    })

    describe('getters', () => {
      it('adds new getters properties', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()
        expect(store.double).toBe(0)

        // simulate a hmr
        defineStore('id', () => {
          const data = baseSetup()
          const triple = computed(() => data.n.value * 3)
          return { ...data, triple }
        })(null, store)

        store.n = 3
        expect(store.double).toBe(6)
        expect(store.triple).toBe(9)

        defineStore('id', baseSetup)(null, store)

        store.n = 4
        expect(store.double).toBe(8)
        expect(store).not.toHaveProperty('triple')
      })

      it('keeps getters reactive', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()

        const spy = vi.fn()

        watch(
          () => {
            return store.double
          },
          spy,
          { flush: 'sync' }
        )

        // simulate a hmr
        defineStore('id', () => {
          const data = baseSetup()
          data.n.value = 2
          // @ts-expect-error: not defined
          data.newThing = ref(true)
          return data
        })(null, store)

        // n isn't changed
        expect(spy).toHaveBeenCalledTimes(0)

        store.n++
        // expect(store.double).toBe(6)
        expect(spy).toHaveBeenCalledTimes(1)

        defineStore('id', baseSetup)(null, store)

        store.n++
        // expect(store.double).toBe(8)
        expect(spy).toHaveBeenCalledTimes(2)
      })

      it('handles a getter that becomes an action or state', () => {
        const useStore = defineStore('id', baseSetup)
        const store: any = useStore()

        // simulate a hmr that turns the getter into an action
        defineStore('id', () => {
          const data = baseSetup()
          return { ...data, double: () => data.n.value * 2 }
        })(null, store)

        store.n = 2
        expect(store.double()).toBe(4)

        // back to a getter
        defineStore('id', baseSetup)(null, store)

        expect(store.double).toBe(4)

        // then into state
        defineStore('id', () => ({ ...baseSetup(), double: ref(5) }))(
          null,
          store
        )

        expect(store.double).toBe(5)
        expect(store.$state.double).toBe(5)
      })
    })
  })

  describe('Options store', () => {
    describe('state', () => {
      it('adds new state properties', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()
        store.n++

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ newOne: 'hey', n: 0 }),
        })(null, store)

        expect(store.$state).toEqual({ n: 1, newOne: 'hey' })
        expect(store.n).toBe(1)
        expect(store.newOne).toBe('hey')

        defineStore('id', {
          ...baseOptions,
          state: () => ({ other: 'new', n: 0 }),
        })(null, store)

        expect(store.$state).toEqual({ n: 1, other: 'new' })
        expect(store.n).toBe(1)
        expect(store).not.toHaveProperty('newOne')
        expect(store.other).toBe('new')
      })

      it('patches nested objects', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ nested: { a: 'b', b: 'b' } }),
        })(null, store)

        expect(store.$state).toEqual({ nested: { a: 'a', b: 'b' } })

        defineStore('id', {
          ...baseOptions,
          state: () => ({ nested: { b: 'c' } }),
        })(null, store)
        // removes the nested a
        expect(store.$state).toEqual({ nested: { b: 'b' } })
      })

      it('skips arrays', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ arr: [2] }),
        })(null, store)

        expect(store.$state).toEqual({ arr: [] })

        defineStore('id', {
          ...baseOptions,
          state: () => ({ arr: [1] }),
        })(null, store)
        expect(store.$state).toEqual({ arr: [] })
      })

      it('skips nested arrays', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ nestedArr: { arr: [2] } }),
        })(null, store)

        expect(store.$state).toEqual({ nestedArr: { arr: [] } })

        defineStore('id', {
          ...baseOptions,
          state: () => ({ nestedArr: { arr: [1] } }),
        })(null, store)
        expect(store.$state).toEqual({ nestedArr: { arr: [] } })
      })

      it('keeps state reactive', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        const directSpy = vi.fn()
        const $stateSpy = vi.fn()

        watch(() => store.n, directSpy, { flush: 'sync' })
        watch(() => store.$state.n, $stateSpy, { flush: 'sync' })

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ newOne: 'hey', n: 0 }),
        })(null, store)

        expect(directSpy).toHaveBeenCalledTimes(0)
        expect($stateSpy).toHaveBeenCalledTimes(0)

        store.n++
        expect(directSpy).toHaveBeenCalledTimes(1)
        expect($stateSpy).toHaveBeenCalledTimes(1)
        store.$state.n++
        expect(directSpy).toHaveBeenCalledTimes(2)
        expect($stateSpy).toHaveBeenCalledTimes(2)

        defineStore('id', {
          ...baseOptions,
          state: () => ({ other: 'new', n: 0 }),
        })(null, store)

        store.n++
        expect(directSpy).toHaveBeenCalledTimes(3)
        expect($stateSpy).toHaveBeenCalledTimes(3)

        store.$state.n++
        expect(directSpy).toHaveBeenCalledTimes(4)
        expect($stateSpy).toHaveBeenCalledTimes(4)
      })

      it('keeps runtime-added properties of an empty placeholder object (#2931)', () => {
        const useStore = defineStore('id', {
          ...baseOptions,
          state: () => ({
            n: 0,
            profile: {} as Record<string, any>,
          }),
        })
        const store: any = useStore()

        // mutate through the component like a user interaction would
        store.n++
        store.profile.name = 'becca'

        // simulate a hmr with an equivalent definition: the module is
        // re-evaluated and `profile` starts as an empty placeholder again
        defineStore('id', {
          ...baseOptions,
          state: () => ({
            n: 0,
            profile: {} as Record<string, any>,
          }),
        })(null, store)

        expect(store.n).toBe(1)
        expect(store.profile).toEqual({ name: 'becca' })
      })

      it('keeps runtime-added properties of nested placeholders', () => {
        const useStore = defineStore('id', {
          ...baseOptions,
          state: () => ({
            group: {
              members: {} as Record<string, string>,
            },
          }),
        })
        const store: any = useStore()
        store.group.members.alice = 'admin'

        // simulate a hmr with an equivalent definition
        defineStore('id', {
          ...baseOptions,
          state: () => ({
            group: {
              members: {} as Record<string, string>,
            },
          }),
        })(null, store)

        expect(store.group.members).toEqual({ alice: 'admin' })
      })

      it('removes declared properties when the object definition is emptied', () => {
        const useStore = defineStore('id', {
          ...baseOptions,
          state: () => ({
            nested: { a: 'a', b: 'b' } as Record<string, any>,
          }),
        })
        const store: any = useStore()
        store.nested.a = 'changed'

        // simulate a hmr that empties the object definition
        defineStore('id', {
          ...baseOptions,
          state: () => ({
            nested: {} as Record<string, any>,
          }),
        })(null, store)

        expect(store.nested).toEqual({})
      })

      it('keeps an empty object definition unchanged', () => {
        const useStore = defineStore('id', {
          ...baseOptions,
          state: () => ({
            profile: {} as Record<string, any>,
          }),
        })
        const store: any = useStore()

        defineStore('id', {
          ...baseOptions,
          state: () => ({
            profile: {} as Record<string, any>,
          }),
        })(null, store)

        expect(store.profile).toEqual({})
      })

      it('removes deleted declared properties and keeps runtime-added ones', () => {
        const useStore = defineStore('id', {
          ...baseOptions,
          state: () => ({
            nested: { a: 'a', b: 'b' } as Record<string, any>,
          }),
        })
        const store: any = useStore()
        store.nested.a = 'changed'
        store.nested.runtime = 'added'

        defineStore('id', {
          ...baseOptions,
          state: () => ({
            nested: { b: 'new', c: 'c' } as Record<string, any>,
          }),
        })(null, store)

        expect(store.nested).toEqual({
          b: 'b',
          c: 'c',
          runtime: 'added',
        })
      })
    })

    describe('actions', () => {
      it('adds new actions', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          actions: {
            ...baseOptions.actions,
            decrement() {
              this.n--
            },
          },
        })(null, store)

        store.increment()
        expect(store.n).toBe(1)
        expect(store.$state.n).toBe(1)
        store.decrement()
        expect(store.n).toBe(0)
        expect(store.$state.n).toBe(0)

        defineStore('id', baseOptions)(null, store)

        store.increment()
        expect(store.n).toBe(1)
        expect(store.$state.n).toBe(1)
        expect(store).not.toHaveProperty('decrement')
      })
    })

    describe('getters', () => {
      it('adds new getters properties', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()
        expect(store.double).toBe(0)

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          getters: {
            ...baseOptions.getters,
            triple: (state) => state.n * 3,
          },
        })(null, store)

        store.n = 3
        expect(store.double).toBe(6)
        expect(store.triple).toBe(9)

        defineStore('id', baseOptions)(null, store)

        store.n = 4
        expect(store.double).toBe(8)
        expect(store).not.toHaveProperty('triple')
      })

      it('keeps getters reactive', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        const spy = vi.fn()

        watch(
          () => {
            return store.double
          },
          spy,
          { flush: 'sync' }
        )

        // simulate a hmr
        defineStore('id', {
          ...baseOptions,
          state: () => ({ n: 2, newThing: true }),
        })(null, store)

        // n isn't changed
        expect(spy).toHaveBeenCalledTimes(0)

        store.n++
        // expect(store.double).toBe(6)
        expect(spy).toHaveBeenCalledTimes(1)

        defineStore('id', baseOptions)(null, store)

        store.n++
        // expect(store.double).toBe(8)
        expect(spy).toHaveBeenCalledTimes(2)
      })

      it('handles a getter that becomes an action or state', () => {
        const useStore = defineStore('id', baseOptions)
        const store: any = useStore()

        // simulate a hmr that turns the getter into an action
        defineStore('id', {
          ...baseOptions,
          getters: {},
          actions: {
            ...baseOptions.actions,
            double() {
              return this.n * 2
            },
          },
        })(null, store)

        store.n = 2
        expect(store.double()).toBe(4)

        // back to a getter
        defineStore('id', baseOptions)(null, store)

        expect(store.double).toBe(4)

        // then into state
        defineStore('id', {
          ...baseOptions,
          state: () => ({ ...baseOptions.state(), double: 5 }),
          getters: {},
        })(null, store)

        expect(store.double).toBe(5)
        expect(store.$state.double).toBe(5)
      })
    })
  })

  describe('patchObject', () => {
    it('ignores own __proto__ keys with plain-object payloads', () => {
      const originalToString = Object.prototype.toString
      const target: Record<string, any> = { a: 'new' }
      const oldState = JSON.parse(
        '{"a":"old","__proto__":{"polluted":true,"toString":"polluted"}}'
      )
      let pollutedOnProto: unknown
      let toStringAfter: unknown
      try {
        patchObject(target, oldState)
        pollutedOnProto = (Object.prototype as any).polluted
        toStringAfter = Object.prototype.toString
      } finally {
        delete (Object.prototype as any).polluted
        if (Object.prototype.toString !== originalToString) {
          Object.prototype.toString = originalToString
        }
      }

      expect(target.a).toBe('old')
      expect(target.polluted).toBeUndefined()
      expect(pollutedOnProto).toBeUndefined()
      expect(toStringAfter).toBe(originalToString)
      expect(Object.getPrototypeOf(target)).toBe(Object.prototype)
    })

    it('ignores own __proto__ keys with non-plain payloads', () => {
      const target: Record<string, any> = { a: 'new' }
      const oldState = JSON.parse('{"a":"old","__proto__":null}')

      patchObject(target, oldState)

      expect(target.a).toBe('old')
      expect(Object.getPrototypeOf(target)).toBe(Object.prototype)
    })

    it('drops deleted Object.prototype-named keys and preserves own ones', () => {
      const deletedTarget: Record<string, any> = {}
      patchObject(deletedTarget, {
        toString: 'old-to-string',
        constructor: 'old-ctor',
        valueOf: 'old-value-of',
      })
      expect(Object.hasOwn(deletedTarget, 'toString')).toBe(false)
      expect(Object.hasOwn(deletedTarget, 'constructor')).toBe(false)
      expect(Object.hasOwn(deletedTarget, 'valueOf')).toBe(false)

      const ownTarget: Record<string, any> = {
        toString: 'new-to-string',
        constructor: 'new-ctor',
        valueOf: 'new-value-of',
      }
      patchObject(ownTarget, {
        toString: 'old-to-string',
        constructor: 'old-ctor',
        valueOf: 'old-value-of',
      })
      expect(ownTarget.toString).toBe('old-to-string')
      expect(ownTarget.constructor).toBe('old-ctor')
      expect(ownTarget.valueOf).toBe('old-value-of')
    })

    it('ignores inherited enumerable properties on oldState', () => {
      const proto = { inherited: 'from-proto' }
      const oldState = Object.create(proto)
      oldState.a = 'old'
      const target: Record<string, any> = { a: 'new', inherited: 'keep' }

      patchObject(target, oldState)

      expect(target).toEqual({ a: 'old', inherited: 'keep' })
    })
  })

  describe('Setup store HMR prototype safety', () => {
    it('ignores own __proto__ keys when patching nested plain objects', () => {
      const useStore = defineStore('id', () => {
        const nested = ref<Record<string, any>>({ a: 'a' })
        return { nested }
      })
      const store = useStore()
      const originalToString = Object.prototype.toString
      let pollutedOnProto: unknown
      let toStringAfter: unknown
      store.nested = JSON.parse(
        '{"a":"updated","__proto__":{"polluted":true,"toString":"polluted"}}'
      )

      try {
        defineStore('id', () => {
          const nested = ref<Record<string, any>>({ a: 'a' })
          return { nested }
        })(null, store)
        pollutedOnProto = (Object.prototype as any).polluted
        toStringAfter = Object.prototype.toString
      } finally {
        delete (Object.prototype as any).polluted
        if (Object.prototype.toString !== originalToString) {
          Object.prototype.toString = originalToString
        }
      }

      expect(store.nested.a).toBe('updated')
      expect(store.nested.polluted).toBeUndefined()
      expect(pollutedOnProto).toBeUndefined()
      expect(toStringAfter).toBe(originalToString)
      expect(Object.getPrototypeOf(store.nested)).toBe(Object.prototype)
    })

    it('ignores own __proto__ keys and drops deleted Object.prototype-named keys on shallowReactive', () => {
      const useStore = defineStore('id', () => {
        const nested = shallowReactive<Record<string, any>>({
          a: 'a',
          toString: 'custom',
        })
        return { nested }
      })
      const store = useStore()
      store.nested.a = 'updated'
      Object.defineProperty(store.nested, '__proto__', {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
      })

      defineStore('id', () => {
        const nested = shallowReactive<Record<string, any>>({ a: 'a' })
        return { nested }
      })(null, store)

      expect(store.nested.a).toBe('updated')
      expect(Object.hasOwn(store.nested, 'toString')).toBe(false)
      expect(store.nested.polluted).toBeUndefined()
      expect(Object.getPrototypeOf(store.nested)).toBe(Object.prototype)
    })

    it('ignores own __proto__ keys in runtime-added keys loop on shallowReactive', () => {
      const useStore = defineStore('id', () => {
        const nested = shallowReactive<Record<string, any>>({ a: 'a' })
        return { nested }
      })
      const store = useStore()
      store.nested.a = 'updated'
      Object.defineProperty(store.nested, '__proto__', {
        value: { polluted: true },
        enumerable: true,
        configurable: true,
      })

      defineStore('id', () => {
        const nested = shallowReactive<Record<string, any>>({ a: 'a' })
        return { nested }
      })(null, store)

      expect(store.nested.a).toBe('updated')
      expect(store.nested.polluted).toBeUndefined()
      expect(Object.getPrototypeOf(store.nested)).toBe(Object.prototype)
    })
  })

  describe('both', () => {
    it.todo('keeps $subscribe subscriptions')
    it.todo('$onAction subscriptions')
  })
})
