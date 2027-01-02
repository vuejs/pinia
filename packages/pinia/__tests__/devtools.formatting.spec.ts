import { describe, it, expect } from 'vitest'
import { createPinia, defineStore } from '../src'
import { formatStoreForInspectorState } from '../src/devtools/formatting'

describe('formatStoreForInspectorState', () => {
  const error = new Error('not loaded')
  const useUserStore = defineStore('user', {
    state: () => ({ user: null }),
    getters: {
      name: () => {
        throw error
      },
      loggedIn: (state) => !!state.user,
    },
  })

  it('returns the error of a getter that throws as its value', () => {
    const { state, getters } = formatStoreForInspectorState(
      useUserStore(createPinia())
    )

    expect(state).toEqual([{ editable: true, key: 'user', value: null }])
    expect(getters).toEqual([
      { editable: false, key: 'name', value: error },
      { editable: false, key: 'loggedIn', value: false },
    ])
  })

  it('keeps the other stores in the root when a getter throws', () => {
    const pinia = createPinia()
    useUserStore(pinia)
    defineStore('cart', { getters: { total: () => 0 } })(pinia)

    expect(formatStoreForInspectorState(pinia).getters).toEqual([
      { editable: false, key: 'user', value: { name: error, loggedIn: false } },
      { editable: false, key: 'cart', value: { total: 0 } },
    ])
  })
})
