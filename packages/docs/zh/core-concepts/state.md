# State %{#state}%

<!-- <VueSchoolLink
  href="https://vueschool.io/lessons/access-state-from-a-pinia-store"
  title="Learn all about state in Pinia"
/> -->

<MasteringPiniaLink
  href="https://masteringpinia.com/lessons/the-3-pillars-of-pinia-state"
  title="Learn all about state in Pinia"
/>

在大多数情况下，state 都是你的 store 的核心。人们通常会先定义能代表他们 APP 的 state。在 Pinia 中，state 被定义为一个返回初始状态的函数。这使得 Pinia 可以同时支持服务端和客户端。

```js
import { defineStore } from 'pinia'

export const useStore = defineStore('storeId', {
  // 为了完整类型推理，推荐使用箭头函数
  state: () => {
    return {
      // 所有这些属性都将自动推断出它们的类型
      count: 0,
      name: 'Eduardo',
      isAdmin: true,
      items: [],
      hasChanged: true,
    }
  },
})
```

:::tip

为了让 Vue 正确地检测到 state，你必须在 `state` 中声明每一个 state 属性，即使它的初始值是 `undefined`。

:::

<!-- <RuleKitLink /> -->

## TypeScript %{#typescript}%

你并不需要做太多努力就能使你的 state 兼容 TS。确保启用了 [`strict`](https://www.typescriptlang.org/tsconfig#strict)，或者至少启用了 [`noImplicitThis`](https://www.typescriptlang.org/tsconfig#noImplicitThis)，Pinia 将自动推断你的 state 类型！但是，在某些情况下，你应该帮助它进行一些类型转换：

```ts
export const useUserStore = defineStore('user', {
  state: () => {
    return {
      // 用于初始化空列表
      userList: [] as UserInfo[],
      // 用于尚未加载的数据
      user: null as UserInfo | null,
    }
  },
})

interface UserInfo {
  name: string
  age: number
}
```

如果你愿意，你可以用一个接口定义 state，并添加 `state()` 的返回值的类型：

```ts
interface State {
  userList: UserInfo[]
  user: UserInfo | null
}

export const useUserStore = defineStore('user', {
  state: (): State => {
    return {
      userList: [],
      user: null,
    }
  },
})

interface UserInfo {
  name: string
  age: number
}
```

## 访问 `state` %{#accessing-the-state}%

默认情况下，你可以通过 `store` 实例访问 state，直接对其进行读写：

```ts
const store = useStore()

store.count++
```

没错，这意味着**不需要**像 Vuex 那样写**冗长的包装器**，你可以直接将它绑定到 `v-model` 上：

```vue-html
<input v-model="store.count" type="number" />
```

::: info

新的属性**如果没有在 `state()` 中被定义**，则不能被添加。它必须包含初始状态。例如：如果 `secondCount` 没有在 `state()` 中定义，我们无法执行 `store.secondCount = 2`。

:::

## 重置 state %{#resetting-the-state}%

在 [Option Store](/zh/core-concepts/index.md#option-stores) 中，你可以通过调用 store 的 `$reset()` 方法将 state _重置_为初始值：

```js
const store = useStore()

store.$reset()
```

在 `$reset()` 内部，会调用 `state()` 函数来创建一个新的状态对象，并用它替换当前状态。

在 [Setup Store](/zh/core-concepts/index.md#setup-stores) 中，你需要创建自己的 `$reset()` 方法：

```ts
export const useCounterStore = defineStore('counter', () => {
  const count = ref(0)

  function $reset() {
    count.value = 0
  }

  return { count, $reset }
})
```

### 使用选项式 API 的用法 %{#usage-with-the-options-api}%

<VueSchoolLink
  href="https://vueschool.io/lessons/access-pinia-state-in-the-options-api"
  title="Access Pinia State via the Options API"
/>

在下面的例子中，你可以假设相关 store 已经创建了：

```js
// 示例文件路径：
// ./src/stores/counter.js

import { defineStore } from 'pinia'

export const useCounterStore = defineStore('counter', {
  state: () => ({
    count: 0,
  }),
})
```

如果你没有使用组合式 API，而是在使用 `computed`、`methods` 等，你可以使用 `mapState()` 辅助函数将 state 属性映射为只读的计算属性：

```js
import { mapState } from 'pinia'
import { useCounterStore } from '../stores/counter'

export default {
  computed: {
    // 可以访问组件中的 this.count
    // 与从 store.count 中读取的数据相同
    ...mapState(useCounterStore, ['count']),
    // 与上述相同，但将其注册为 this.myOwnName
    ...mapState(useCounterStore, {
      myOwnName: 'count',
      // 你也可以写一个函数来获得对 store 的访问权
      double: (store) => store.count * 2,
      // 它可以访问 `this`，但它的类型不会被正确推断...
      magicValue(store) {
        return store.someGetter + this.count + this.double
      },
    }),
  },
}
```

#### 可修改的 state %{#modifiable-state}%

如果你想修改这些 state 属性 (例如，如果你有一个表单)，你可以使用 `mapWritableState()` 作为代替。但注意你不能像 `mapState()` 那样传递一个函数：

```js
import { mapWritableState } from 'pinia'
import { useCounterStore } from '../stores/counter'

export default {
  computed: {
    // 可以访问组件中的 this.count，并允许设置它。
    // this.count++
    // 与从 store.count 中读取的数据相同
    ...mapWritableState(useCounterStore, ['count']),
    // 与上述相同，但将其注册为 this.myOwnName
    ...mapWritableState(useCounterStore, {
      myOwnName: 'count',
    }),
  },
}
```

:::tip
对于像数组这样的集合，你并不一定需要使用 `mapWritableState()`，`mapState()` 也允许你调用集合上的方法，除非你想用 `cartItems = []` 替换整个数组。
:::

## 变更 state %{#mutating-the-state}%

<!-- TODO: disable this with `strictMode` -->

除了用 `store.count++` 直接改变 store，你还可以调用 `$patch` 方法。它允许你用一个 `state` 的补丁对象在同一时间更改多个属性：

```js
store.$patch({
  count: store.count + 1,
  age: 120,
  name: 'DIO',
})
```

不过，用这种语法的话，有些变更真的很难实现或者很耗时：任何集合的修改（例如，向数组中添加、移除一个元素或是做 `splice` 操作）都需要你创建一个新的集合。因此，`$patch` 方法也接受一个函数来组合这种难以用补丁对象实现的变更：

```js
store.$patch((state) => {
  state.items.push({ name: 'shoes', quantity: 1 })
  state.hasChanged = true
})
```

<!-- TODO: disable this with `strictMode`, `{ noDirectPatch: true }` -->

两种变更 store 方法的主要区别是，`$patch()` 允许你将多个变更归入 devtools 的同一个条目中。同时请注意，**直接修改 `state`，`$patch()` 也会出现在 devtools 中**，而且可以进行 time travel。

## 替换 `state` %{#replacing-the-state}%

给 `store.$state` 赋值时，Pinia 会保留原有的响应式 state 对象，并对传入的顶层属性赋值。这里使用的是 `$patch()` 的函数形式，因此给嵌套的普通对象赋值会替换该属性。使用对象形式的 `$patch()` 时，如果目标对象自身已有该属性，新旧值都是普通对象，且传入的值既不是响应式对象也不是 ref，Pinia 就会递归合并该属性。

```js
store.$state = { count: 24 }
// 等同于：
store.$patch((state) => {
  Object.assign(state, { count: 24 })
})
```

你也可以通过变更 `pinia` 实例的 `state` 来设置整个应用的初始 state。这常用于 [SSR 中的激活过程](../ssr/#state-hydration)。

```js
pinia.state.value = {}
```

## 订阅 state %{#subscribing-to-the-state}%

类似于 Vuex 的 [subscribe 方法](https://vuex.vuejs.org/zh/api/index.html#subscribe)，你可以通过 store 的 `$subscribe()` 方法侦听 state 及其变化。比起普通的 `watch()`，使用 `$subscribe()` 的好处是 _subscriptions_ 在 _patch_ 后只触发一次 (例如，当使用上面的函数版本时)。

```js
cartStore.$subscribe((mutation, state) => {
  // import { MutationType } from 'pinia'
  mutation.type // 'direct' | 'patch object' | 'patch function'
  // 和 cartStore.$id 一样
  mutation.storeId // 'cart'
  // 只有 mutation.type === 'patch object'的情况下才可用
  mutation.payload // 传递给 cartStore.$patch() 的补丁对象。

  // 每当状态发生变化时，将整个 state 持久化到本地存储。
  localStorage.setItem('cart', JSON.stringify(state))
})
```

### 刷新时机 %{#flush-timing}%

在底层实现上，`$subscribe()` 使用了 Vue 的 `watch()` 函数。当你想要在**每次** state 变化后立即触发订阅时，这会很有用：

```ts{4}
cartStore.$subscribe((mutation, state) => {
  // 每当状态发生变化时，将整个 state 持久化到本地存储
  localStorage.setItem('cart', JSON.stringify(state))
}, { flush: 'sync' })
```

有些 `watch` 选项在 `$subscribe()` 中不可用。这种情况下，请直接对 store 的 state 使用 `watch()`：

```ts
import { watch } from 'vue'
watch(
  () => cartStore.itemList,
  (state) => {
    // ....
  },
  { once: true, deep: false }
)
```

:::tip
注意，`flush: 'sync'` 会在**每次** state 变化后执行回调，而不是将它们批量处理。所以如果你的订阅执行了繁重的工作，或者 state 变化很频繁，它可能会影响性能。

在一个小众场景中，这也会影响正确性：在同一个 tick 中，紧跟在 `$patch()` 之后同步发生的**直接**变更 (例如 `store.count++`) 本身不会触发非 sync 的订阅。如果你必须收到每一次这类变更的通知，请使用 `flush: 'sync'`。
:::

### 取消订阅 %{#detaching-subscriptions}%

默认情况下，_state subscription_ 会被绑定到添加它们的组件上 (如果 store 在组件的 `setup()` 里面)。这意味着，当该组件被卸载时，它们将被自动删除。如果你想在组件卸载后依旧保留它们，请将 `{ detached: true }` 作为第二个参数，以将 _state subscription_ 从当前组件中*分离*：

```vue
<script setup>
const someStore = useSomeStore()

// 此订阅器即便在组件卸载之后仍会被保留
someStore.$subscribe(callback, { detached: true })
</script>
```

:::tip
你可以在 `pinia` 实例上使用单个 `watch()` 函数_侦听_整个 state：

```js
watch(
  pinia.state,
  (state) => {
    // 每当状态发生变化时，将整个 state 持久化到本地存储。
    localStorage.setItem('piniaState', JSON.stringify(state))
  },
  { deep: true }
)
```

:::
