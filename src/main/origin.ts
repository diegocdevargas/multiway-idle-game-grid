/** Compara a ORIGEM exata (não prefixo: poke.x.online.evil.com começaria igual). */
export function isAllowedUrl(origins: string[], url: string): boolean {
  try {
    const u = new URL(url)
    return u.protocol === 'https:' && origins.includes(u.origin)
  } catch { return false }
}
