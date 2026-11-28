/**
 * Descreve só a ESTRUTURA de uma resposta (nomes de campo e tipos), nunca os valores.
 * Serve para escrever adaptadores a partir de respostas reais sem guardar tokens, e-mails ou dados pessoais.
 */
export type Shape = string | Shape[] | { [k: string]: Shape }

const MAX_DEPTH = 5
const MAX_KEYS = 40

export function shapeOf(v: unknown, depth = 0): Shape {
  if (v === null) return 'null'
  if (Array.isArray(v)) return depth >= MAX_DEPTH || v.length === 0 ? ['vazio'] : [shapeOf(v[0], depth + 1)]
  if (typeof v === 'object') {
    if (depth >= MAX_DEPTH) return 'objeto'
    const out: Record<string, Shape> = {}
    for (const k of Object.keys(v as object).slice(0, MAX_KEYS)) out[k] = shapeOf((v as Record<string, unknown>)[k], depth + 1)
    return out
  }
  return typeof v
}

/** JSON em texto -> estrutura; null se não for JSON. */
export function shapeOfText(text: string): Shape | null {
  try { return shapeOf(JSON.parse(text)) } catch { return null }
}

/** Chave estável do endpoint: método + caminho, sem query, com ids numéricos/uuid trocados por :id. */
export function endpointKey(method: string, url: string): string | null {
  try {
    const u = new URL(url)
    const path = u.pathname.split('/').map(s => (/^\d+$/.test(s) || /^[0-9a-f]{8}-[0-9a-f-]{27}$/i.test(s) || /^[0-9a-f]{24,}$/i.test(s) ? ':id' : s)).join('/')
    return `${method.toUpperCase()} ${path}`
  } catch { return null }
}
