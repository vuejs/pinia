# Server Side Rendering (SSR)

<MasteringPiniaLink
  href="https://masteringpinia.com/lessons/ssr-friendly-state"
  title="Learn about SSR best practices"
/>

:::tip
If you are using **Nuxt,** you need to read [**these instructions**](./nuxt.md) instead.
:::

Creating stores with Pinia should work out of the box for SSR as long as you call your `useStore()` functions at the top of `setup` functions, `getters` and `actions`:

```vue
<script setup>
// this works because pinia knows what application is running inside of
// `setup`
const main = useMainStore()
</script>
```

<!-- <RuleKitLink /> -->

## Using the store outside of `setup()`

If you need to use the store somewhere else, you need to pass the `pinia` instance [that was passed to the app](../getting-started.md#Installation) to the `useStore()` function call:

```js
const pinia = createPinia()
const app = createApp(App)

app.use(router)
app.use(pinia)

router.beforeEach((to) => {
  // ✅ This will work make sure the correct store is used for the
  // current running app
  const main = useMainStore(pinia)

  if (to.meta.requiresAuth && !main.isLoggedIn) return '/login'
})
```

Pinia conveniently adds itself as `$pinia` to your app so you can use it in functions like `serverPrefetch()`:

```js
export default {
  serverPrefetch() {
    const store = useStore(this.$pinia)
  },
}
```

Note you don't need to do anything special when using `onServerPrefetch()`:

```vue
<script setup>
const store = useStore()
onServerPrefetch(async () => {
  // ✅ this will work
  await store.fetchData()
})
</script>
```

## State hydration

To hydrate the initial state, you need to make sure the rootState is included somewhere in the HTML for Pinia to pick it up later on. Depending on what you are using for SSR, **you should escape the state for security reasons**. We recommend using [devalue](https://github.com/sveltejs/devalue) which is the one used by Nuxt:

```js
import { stringify } from 'devalue'
import { createPinia } from 'pinia'
// retrieve the rootState server side
const pinia = createPinia()
const app = createApp(App)
app.use(router)
app.use(pinia)

// after rendering the page, the root state is built and can be read directly
// on `pinia.state.value`.

// Pass this string to the HTML renderer as the text of
// <script type="application/json" id="pinia-state">.
const serializedState = stringify(pinia.state.value)
```

Insert the exact string returned by `devalue.stringify()` as the script body. It already escapes characters that are unsafe in a script tag. Additional HTML escaping changes the serialized text and prevents `devalue.parse()` from reading it.

Depending on what you are using for SSR, you will set an _initial state_ variable that will be serialized in the HTML. You should also protect yourself from XSS attacks. You can use [other alternatives](https://github.com/sveltejs/devalue#see-also) to `devalue` depending on what you need, e.g. if you can serialize and parse your state with `JSON.stringify()`/`JSON.parse()`, **you could improve your performance by a lot**.

If you are not using Nuxt you will need to handle the serialization and hydration of the state yourself. Here are some examples:

- [Vitesse template](https://github.com/antfu-collective/vitesse/blob/main/src/modules/pinia.ts)
- [vite-plugin-ssr](https://vite-plugin-ssr.com/pinia)

Adapt this strategy to your environment. **Make sure to hydrate pinia's state before calling any `useStore()` function** on the client. When the server used `devalue.stringify()`, read the text from the script tag and restore the state with `devalue.parse()`:

```ts
import { parse } from 'devalue'

const pinia = createPinia()
const app = createApp(App)

const serializedState = document.getElementById('pinia-state')?.textContent
if (serializedState) {
  pinia.state.value = parse(serializedState)
}

app.use(pinia)
```
