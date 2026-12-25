import { useStorage } from '@vueuse/core'
import type { Ref } from 'vue'

/** Where the "Show JSDoc on hover" choice is kept, for every graph in the browser. */
export const JSDOC_ON_HOVER_STORAGE_KEY = 'nest-graph-inspector:show-jsdoc-on-hover'

/**
 * The browser's local storage, or `undefined` where there is none to use: on
 * the server, and where the browser refuses it — reading `localStorage` itself
 * throws a `SecurityError` when site data is blocked.
 */
function availableLocalStorage(): Storage | undefined {
  try {
    return globalThis.window?.localStorage
  } catch {
    return undefined
  }
}

/**
 * Whether resting the pointer on a documented node shows its JSDoc card.
 *
 * Turned off once in the navigator's settings, it stays off: across a reload,
 * in every tab, and on a module's Inside Module view, which follows the same
 * choice. It is a preference about the viewer, not about a graph, so it lives in
 * local storage — nothing of the graph goes into it.
 *
 * On by default. Read once mounted, so a server-rendered preview and its first
 * client render agree, then follows the stored choice. Where the browser has no
 * storage to give, it is kept for the page alone, so the viewer still opens.
 */
export function useJsDocOnHoverSetting(): Ref<boolean> {
  const storage = availableLocalStorage()
  if (!storage) {
    return ref(true)
  }

  return useStorage(JSDOC_ON_HOVER_STORAGE_KEY, true, storage, {
    initOnMounted: true
  })
}
