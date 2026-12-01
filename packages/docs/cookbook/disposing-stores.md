# Disposing Stores

<!-- <RuleKitLink /> -->

You almost never need to dispose a store. Stores are meant to live as long as the app, and to bring a store back to its initial state, use [`$reset()`](../core-concepts/state.md#Resetting-the-state) or set the state yourself. Disposing is mostly useful in tests and in apps that create multiple pinia instances.

## `$dispose()`

`store.$dispose()` stops the watchers created in the store, removes its `$subscribe()` and `$onAction()` subscriptions, and removes it from the pinia instance. **It doesn't reset or delete its state**: the next call to `useStore()` creates a new store that reuses the previous state.

```js
const store = useCounterStore()
store.count = 10
store.$dispose()

const newStore = useCounterStore() // a new store instance
newStore.count // 10
```

To start from the initial state instead, also delete the state from the pinia instance:

```js
const counter = useCounterStore()
counter.$dispose()
delete pinia.state.value[counter.$id]
```

Code that kept a reference to the disposed store won't get the new one: call `useCounterStore()` again.

## `disposePinia()`

`disposePinia(pinia)` disposes all the stores along with the pinia instance itself. It also removes the plugins and the whole state, and the pinia instance can't be used afterwards.
