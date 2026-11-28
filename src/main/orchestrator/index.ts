import type { Account, PaneState, Result } from '../../shared/types'

/**
 * Ponto de extensão (spec 14.1). Só operações de CONTROLE: nada de clique, digitação,
 * script na página nem leitura de credencial. Passa pelas mesmas validações de limite.
 */
export interface ControlApi {
  listAccounts(): Account[]
  getStatus(id: string): { open: boolean; state: PaneState } | null
  openView(id: string): Result
  closeView(id: string): Result
  notify(title: string, body: string): void
  markSleeping(id: string, hours: number): Result
  wake(id: string): Result
  setEco(id: string | 'all', on: boolean): Result
}

export interface Orchestrator {
  start(api: ControlApi): void
  stop(): void
}

export class NoopOrchestrator implements Orchestrator {
  start(_api: ControlApi): void {}
  stop(): void {}
}
