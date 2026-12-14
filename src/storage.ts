// Prefer the new key, but keep old installations readable across upgrades.
export function storageKey(name: string) {
  const key = 'evileye.' + name + '.v1'
  try {
    if (localStorage.getItem(key) === null) {
      const previous =
        localStorage.getItem('evilledger.' + name + '.v1') ??
        localStorage.getItem('roundwatch.' + name + '.v1')
      if (previous !== null) localStorage.setItem(key, previous)
    }
  } catch {
    // Storage may be unavailable in the browser-only version.
  }
  return key
}
