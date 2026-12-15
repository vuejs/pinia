<script lang="ts" setup>
import { sharedPromise } from '~/shared-promise'

const counter = useCounter()
await sharedPromise(String(useRoute().query.key))
</script>

<template>
  <p>Count: {{ counter.count }}</p>
</template>
