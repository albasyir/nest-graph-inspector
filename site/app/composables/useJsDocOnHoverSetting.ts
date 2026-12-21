import { useLocalStorage } from '@vueuse/core'

/** Where the "Show JSDoc on hover" choice is kept, for every graph in the browser. */
export const JSDOC_ON_HOVER_STORAGE_KEY = 'nest-graph-inspector:show-jsdoc-on-hover'

/**
 * Whether resting the pointer on a documented node shows its JSDoc card.
 *
 * Turned off once in the navigator's settings, it stays off: across a reload,
 * in every tab, and on a module's Inside Module view, which follows the same
 * choice. It is a preference about the viewer, not about a graph, so it lives in
 * local storage — nothing of the graph goes into it.
 *
 * On by default. Read once mounted, so a server-rendered preview and its first
 * client render agree, then follows the stored choice.
 */
export function useJsDocOnHoverSetting() {
  return useLocalStorage(JSDOC_ON_HOVER_STORAGE_KEY, true, {
    initOnMounted: true
  })
}
