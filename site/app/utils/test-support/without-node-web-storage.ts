/**
 * Node 25 and later put `sessionStorage` and `localStorage` on every process.
 * The site reads them off `globalThis` and, finding none, takes the branch for
 * a browser with storage switched off; the tests that cover that branch rely
 * on Node having none, as Node 20 to 24 do. Imported first by those tests, this
 * takes Node's own copies away, so every Node version CI runs starts the same.
 */
for (const name of ['sessionStorage', 'localStorage'] as const) {
  if (Object.getOwnPropertyDescriptor(globalThis, name)?.configurable) {
    Reflect.deleteProperty(globalThis, name)
  }
}

export {}
