const neverCache = ['/api/auth/', '/api/setup', '/api/invites']

export function isCacheableApi(pathname: string) {
  return pathname.startsWith('/api/') && !neverCache.some((p) => pathname.startsWith(p))
}
