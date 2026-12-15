<script lang="ts" setup>
import { sharedPromise } from '~/shared-promise'

const query = useRoute().query
await sharedPromise(String(query.key))
// resume `delay` microtasks later, so that one value lines up with the
// `app:rendered` hook of the concurrent /concurrent/store request
for (let i = 0; i < Number(query.delay); i++) await Promise.resolve()
</script>

<template>
  <p>Other page</p>
</template>
