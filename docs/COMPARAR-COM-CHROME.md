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

### Segunda rodada

| Cenário | RAM privada | CPU |
|---|---|---|
| Chrome, 8 abas | 239 MB (**inválida**: só 6 processos, as abas não carregaram) | 0 |
| Chrome, 8 janelas isoladas | 2421 MB | 32,3 |
| idle-grid, Eco desligado | 3413 MB | 31,1 |
| idle-grid, Eco ligado | 3734 MB | 5,9 |

Comparando as duas rodadas (só os cenários válidos): Chrome isolado 2565 → 2421 MB; idle-grid 3162 → 3413 MB (diferença para o Chrome isolado: +23% e +41%); CPU sem Eco 30,7/38,9 contra 32,3/31,1 (empate); CPU com Eco 5,9 nas duas. A RAM a mais do app se repete e fica entre 23% e 41%; o ganho de CPU do Eco é estável. O script agora avisa quando uma medição sai com poucos processos.

Leitura (1ª rodada):
- **RAM:** o Chrome usou menos. Contra o equivalente isolado (8 janelas), o idle-grid usou cerca de 23% a mais de RAM privada. O app **não** ganha em memória.
- **CPU:** sem Eco, parecida. Com Eco, caiu cerca de 80% contra o Chrome, mantendo os jogos rodando. É a vantagem real.
- **Limites desta medição:** uma rodada só (a variação entre rodadas já passou de 30% em medições anteriores); páginas de login, não jogo logado; o Playwright mantém as abas do Chrome "visíveis", então **o freio de abas em segundo plano do Chrome não aparece aqui** (as 8 abas reportaram visível). O cenário de uso real do navegador, com abas escondidas, pode dar CPU menor e jogo parado: só o roteiro manual mostra isso.

## Teste real: 2 contas logadas (Sigma + PokeIdle IO), medido com `scripts/measure-running.mjs` (28/11/2026)

| Cenário | Processos | RAM privada | RAM working set | CPU (% da máquina) |
|---|---|---|---|---|
| Chrome, 2 abas logadas (em segundo plano) | 15 a 16 | 1613 a 1886 MB | 1569 a 1642 MB | 0 a 0,9 |
| idle-grid, 2 contas visíveis (Eco desligado) | 7 | 1844 MB | 1772 MB | 20,1 |
| idle-grid, 2 contas com Eco | 7 | 1210 MB | 1547 MB | 1,4 |

Leitura:
- Com jogo logado e 2 contas, a RAM do app **não** ficou acima da do Chrome (a diferença de +23% a +41% vista só com telas de login não se confirmou).
- O gasto de CPU do app sem Eco (20%) vem de desenhar as views visíveis; com Eco cai para ~1,4%, equivalente ao Chrome em segundo plano.
- A RAM privada caiu com o Eco (1844 → 1210 MB), mas o working set (RAM física) ficou praticamente igual (1772 → 1547 MB). Não investiguei a causa; trate a queda de memória privada com cautela.
- Observação do usuário: no Chrome o jogo segue rodando em segundo plano e, ao voltar, faz uma animação para recuperar o que não foi desenhado. O Eco do app tem o mesmo efeito.
- Limites: uma medição por cenário, 2 contas, Chrome do dia a dia (com extensões).
