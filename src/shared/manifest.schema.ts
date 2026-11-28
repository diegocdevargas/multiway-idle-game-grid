import { z } from 'zod'
import { INJECTION_ORDER, type InjectionLevel } from './types'

const level = z.enum(['none', 'login', 'readonly', 'assist'])
const rank = (l: InjectionLevel) => INJECTION_ORDER.indexOf(l)

/** Origem https exata: sem curinga, sem IP, sem localhost, sem caminho. */
export function isSafeOrigin(value: string): boolean {
  if (value.includes('*')) return false
  let u: URL
  try { u = new URL(value) } catch { return false }
  if (u.protocol !== 'https:') return false
  if (u.origin !== value) return false // sem caminho, query ou barra final
  const h = u.hostname
  if (h === 'localhost' || h.endsWith('.localhost') || h.includes(':') || h.startsWith('[')) return false
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return false
  return h.includes('.')
}

const origin = z.string().refine(isSafeOrigin, 'origem deve ser https exata, sem curinga, IP ou localhost')

export const manifestSchema = z.object({
  schema: z.literal(1),
  id: z.string().regex(/^[a-z0-9-]{1,40}$/),
  name: z.string().min(1).max(60),
  color: z.string().regex(/^#[0-9a-fA-F]{6}$/).optional(), // identificação visual do grupo na UI
  icon: z.string().trim().min(1).max(3).optional(),
  origins: z.array(origin).min(1).max(8),
  startUrl: z.string(),
  limits: z.object({
    maxAccounts: z.number().int().min(1).max(8),
    source: z.string().optional(),
    verifiedAt: z.string().optional(),
  }),
  offline: z.object({
    kind: z.enum(['sleep', 'none']),
    hoursFree: z.number().nullable().optional(),
    hoursVip: z.number().nullable().optional(),
  }).optional(),
  injection: z.object({ default: level, max: level }),
  adapter: z.object({ type: z.enum(['generic', 'declarative']), file: z.string().optional() }).default({ type: 'generic' }),
  // Nível 1 (declarativo): só strings de seletor CSS, executadas por um script fixo do app. Nunca código do manifesto.
  login: z.object({
    userSelector: z.string().min(1).max(200).optional(),
    passSelector: z.string().min(1).max(200).optional(),
    // Sem seletores conhecidos: acha o formulário com exatamente UM campo de senha visível (login, não cadastro).
    auto: z.boolean().optional(),
    loginPath: z.string().regex(/^\/[A-Za-z0-9/_-]*$/).max(60).optional(), // caminho da tela de login, se for distinto
  }).refine(l => l.auto === true || (!!l.userSelector && !!l.passSelector), { message: 'login precisa de auto:true ou dos dois seletores' }).optional(),
  currencies: z.array(z.string()).default([]),
  rmt: z.object({ allowed: z.boolean().nullable(), note: z.string().optional() }).optional(),
  shinyRate: z.number().nullable().optional(),
}).superRefine((m, ctx) => {
  if (rank(m.injection.default) > rank(m.injection.max))
    ctx.addIssue({ code: 'custom', message: 'injection.default acima de injection.max', path: ['injection'] })
  let start: URL | null = null
  try { start = new URL(m.startUrl) } catch { /* tratado abaixo */ }
  if (!start || !m.origins.includes(start.origin))
    ctx.addIssue({ code: 'custom', message: 'startUrl deve pertencer a uma das origins', path: ['startUrl'] })
})

export type ServerManifest = z.infer<typeof manifestSchema>

/** Servidor do usuário: começa em 'none' e o teto é 'login' sem confirmação explícita. */
export function validateUserManifest(raw: unknown, opts: { staffPermissionConfirmed: boolean }):
  { ok: true; value: ServerManifest } | { ok: false; error: string } {
  const p = manifestSchema.safeParse(raw)
  if (!p.success) return { ok: false, error: p.error.issues.map(i => `${i.path.join('.')}: ${i.message}`).join('; ') }
  const m = p.data
  if (m.injection.default !== 'none') return { ok: false, error: 'servidor do usuário deve começar com injection.default = none' }
  if (!opts.staffPermissionConfirmed && rank(m.injection.max) > rank('login'))
    return { ok: false, error: 'injection.max acima de login exige confirmação de permissão da staff' }
  return { ok: true, value: m }
}
