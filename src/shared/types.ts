export type Result<T = void> = { ok: true; value: T } | { ok: false; error: string }
export const ok = <T = void>(value?: T): Result<T> => ({ ok: true, value: value as T })
export const err = (error: string): Result<never> => ({ ok: false, error })

export type InjectionLevel = 'none' | 'login' | 'readonly' | 'assist'
/** Nível usado quando o usuário não escolheu outro para o servidor: preencher usuário e senha (nunca envia o formulário). */
export const DEFAULT_INJECTION: InjectionLevel = 'login'
export const INJECTION_ORDER: InjectionLevel[] = ['none', 'login', 'readonly', 'assist']

export interface Rect { x: number; y: number; width: number; height: number }

export interface Account {
  id: string // uuid
  serverId: string
  nickname: string
  open: boolean
  sleepUntil?: number // timestamp ms; presente = conta em soneca
}

export type PaneState = 'loading' | 'ready' | 'crashed' | 'failed' | 'closed'
