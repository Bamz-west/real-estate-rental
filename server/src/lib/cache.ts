import NodeCache from "node-cache";

// stdTTL: default TTL in seconds, checkperiod: how often to check for expired keys
const cache = new NodeCache({ stdTTL: 120, checkperiod: 60 });

/**
 * Get a cached value or execute the fetcher and cache the result.
 * @param key - Cache key
 * @param ttl - TTL in seconds (overrides default)
 * @param fetcher - Async function that returns the data to cache
 */
export async function cached<T>(key: string, ttl: number, fetcher: () => Promise<T>): Promise<T> {
    const existing = cache.get<T>(key);
    if (existing !== undefined) return existing;

    const data = await fetcher();
    cache.set(key, data, ttl);
    return data;
}

/**
 * Invalidate cache entries by key or prefix.
 * @param pattern - Exact key or prefix (e.g., "property:" invalidates all keys starting with "property:")
 */
export function invalidateCache(pattern: string): void {
    if (pattern.endsWith(":")) {
        // Prefix match — delete all keys starting with this prefix
        const keys = cache.keys().filter((k) => k.startsWith(pattern));
        cache.del(keys);
    } else {
        cache.del(pattern);
    }
}

/** Get cache stats for monitoring */
export function getCacheStats() {
    return cache.getStats();
}

export default cache;
