# Roteiro: idle-grid contra o Chrome

## Automático (recomendado)
Pré-requisitos: Chrome instalado, rede, `npm run build`. Feche o idle-grid pela bandeja (Sair) antes.

```
node scripts/compare-chrome.mjs     # ~4 min
```

Abre as MESMAS 8 páginas de login (4 PIW + 4 IO, sem credenciais) em cada cenário, espera 30 s, mede 12 s e imprime a tabela. A medição é feita pelo Windows (árvore de processos de cada programa), igual para os dois lados:
- **RAM privada**: memória só daquele processo (comparação mais justa).
- **RAM working set**: o que está em RAM física; conta páginas compartilhadas mais de uma vez e tende a superestimar.
- **CPU**: % da máquina inteira.

Cenários: Chrome com 8 abas na mesma janela; Chrome com 8 janelas de contextos isolados (o equivalente do grid, com sessões separadas); idle-grid com Eco desligado e ligado.

## Manual (para conferir à mão)
1. Feche o Chrome e o idle-grid. Abra o Gerenciador de Tarefas > Detalhes.
2. Chrome: abra 8 abas (as mesmas contas) e aguarde 5 min. Anote a soma de "Memória" e "CPU" de todos os `chrome.exe`.
3. idle-grid: abra as mesmas 8 contas e aguarde 5 min. Some todos os `idle-grid`/`electron.exe`.
4. Repita com Eco ligado (`Ctrl+E`) e com uma conta em Soneca.
5. Para jogo idle de verdade, observe também se o progresso continua com a aba/janela em segundo plano (no Chrome as abas escondidas são freadas; no app não).

## Resultado medido (28/11/2026, 8 páginas de login, uma rodada)

| Cenário | Processos | RAM privada | RAM working set | CPU (% da máquina) |
|---|---|---|---|---|
| Chrome, 8 abas na mesma janela | 17 | 2084 MB | 2515 MB | 34,7 |
| Chrome, 8 janelas isoladas | 30 | 2565 MB | 3654 MB | 30,7 |
| idle-grid, Eco desligado | 25 | 3162 MB | 5385 MB | 38,9 |
| idle-grid, Eco ligado | 25 | 3569 MB | 5736 MB | 5,9 |

Leitura:
- **RAM:** o Chrome usou menos. Contra o equivalente isolado (8 janelas), o idle-grid usou cerca de 23% a mais de RAM privada. O app **não** ganha em memória.
- **CPU:** sem Eco, parecida. Com Eco, caiu cerca de 80% contra o Chrome, mantendo os jogos rodando. É a vantagem real.
- **Limites desta medição:** uma rodada só (a variação entre rodadas já passou de 30% em medições anteriores); páginas de login, não jogo logado; o Playwright mantém as abas do Chrome "visíveis", então **o freio de abas em segundo plano do Chrome não aparece aqui** (as 8 abas reportaram visível). O cenário de uso real do navegador, com abas escondidas, pode dar CPU menor e jogo parado: só o roteiro manual mostra isso.
