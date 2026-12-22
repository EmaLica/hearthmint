const neverCache = ['/api/auth/', '/api/setup', '/api/invites', '/api/security', '/api/admin']

// immagini e desideri degli altri non restano sul telefono: possono tornare privati
const sharedWishes = /^\/api\/wishes\/(family|reservations|.*\/image$)/

export function isCacheableApi(pathname: string) {
  return pathname.startsWith('/api/') && !neverCache.some((p) => pathname.startsWith(p)) && !sharedWishes.test(pathname)
}
