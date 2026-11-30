const valueStore = new Map();
const inflightStore = new Map();

export async function getOrSet(key, ttlMs, loader) {
  const effectiveTtl = Number(ttlMs);
  if (!Number.isFinite(effectiveTtl) || effectiveTtl <= 0) {
    return loader();
  }

  const now = Date.now();
  const cached = valueStore.get(key);
  if (cached && cached.expiresAt > now) {
    return cached.value;
  }
  if (cached) {
    valueStore.delete(key);
  }

  const existingInflight = inflightStore.get(key);
  if (existingInflight) {
    return existingInflight;
  }

  const promise = Promise.resolve()
    .then(() => loader())
    .then((value) => {
      valueStore.set(key, {
        value,
        expiresAt: Date.now() + effectiveTtl,
      });
      return value;
    })
    .finally(() => {
      inflightStore.delete(key);
    });

  inflightStore.set(key, promise);
  return promise;
}

export function invalidateCache(prefix = '') {
  if (!prefix) {
    valueStore.clear();
    return;
  }

  for (const key of valueStore.keys()) {
    if (key.startsWith(prefix)) {
      valueStore.delete(key);
    }
  }
}

export function clearCache() {
  valueStore.clear();
}

export function getCacheStats() {
  return {
    entries: valueStore.size,
    inflight: inflightStore.size,
    keys: Array.from(valueStore.keys()),
  };
}
