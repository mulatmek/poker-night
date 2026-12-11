const codes = new Map<string, { code: string; version: number }>()

export function cacheViewerCode(gameId: string, code: string, version: number) {
  codes.set(gameId, { code, version })
}

export function currentViewerCode(gameId: string, version?: number) {
  const stored = codes.get(gameId)
  return stored?.version === version ? stored?.code : undefined
}

export function forgetViewerCode(gameId: string) {
  codes.delete(gameId)
}

export function removeLegacyStoredCodes(storage: Storage) {
  for (const key of Object.keys(storage)) {
    if (key.startsWith('code:')) storage.removeItem(key)
  }
}
