// concurrent requests that wait for the same promise (e.g. a deduplicated fetch)
const promises = new Map<string, Promise<void>>()

export function sharedPromise(key: string) {
  if (!promises.has(key)) {
    promises.set(key, new Promise((resolve) => setTimeout(resolve, 100)))
  }
  return promises.get(key)!
}
