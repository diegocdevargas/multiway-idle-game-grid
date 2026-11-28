# Testes e registros (passo a passo)

## 1. Testes automáticos (rode antes de qualquer commit)

| Comando | O que prova | Tempo |
|---|---|---|
| `npm run typecheck` | tipos | ~5 s |
| `npm test` | 82 testes unitários (limites, manifestos, soneca, preenchimento, exportar/importar, log, estrutura de respostas) | ~2 s |
| `npm run smoke` | app real: limites, grid, modais, Eco, Soneca, watchdog, navegação externa bloqueada (44 checks; o de RAM da soneca depende de tempo e pode falhar de vez em quando: rode de novo) | ~1 min |
| `npm run fill-test` | script de preenchimento contra páginas-fixture (13 checks) | ~10 s |
| `npm run tap-test` | leitura de rede: grava só estrutura, sem valores, e desliga ao voltar a none (7 checks) | ~10 s |
| `npm run pack:dir` e depois `node scripts/packed-check.mjs` | o executável empacotado enxerga os 4 servidores e o nome `idle-grid` | ~2 min |

O CI (`.github/workflows/ci.yml`) roda typecheck, testes e build. O smoke fica de fora porque depende de janela e foco.

## 2. Registrar contas e logar (manual)

1. `npm start`.
2. **+ Adicionar conta**: escolha o servidor e dê um apelido. Limites: PIW 4, IO 4, BR 1, Sigma 2.
3. Na linha da conta, **Login…**: digite usuário (ou e-mail) e senha e salve. Fica criptografado pelo sistema e nunca volta para a tela.
4. Seção **Preencher login**: mude o servidor de `none` para `login`. Sem isso nada é preenchido. O Sigma aceita só esse nível (não lê rede). Nele o app acha sozinho o formulário de login, ignorando cadastro e recuperação de senha.
5. **Abrir**: usuário e senha são preenchidos. **Você** resolve o Turnstile e clica em Entrar.

Atenção: o PIW diz em `/rules` (seção 03): "Using any program, script or extension without staff permission is forbidden." O preenchimento é um script. Mantenha em `none` no PIW até a staff autorizar.

## 2b. Ler respostas de rede (M4, opcional)

Na seção **Preencher login**, o seletor do servidor tem a opção **Login + ler respostas de rede**. Ela não injeta script: o app observa pelo depurador do Electron as respostas JSON que a página já recebe e grava só **nomes e tipos de campo** (nunca valores, query string ou cookies) em `%APPDATA%\idle-grid\fixtures\<servidor>.json`. Esses arquivos são a matéria-prima dos adaptadores e do dashboard: depois de jogar alguns minutos com a opção ligada, me envie o arquivo e eu escrevo o adaptador do jogo com os campos reais (ouro/h, shiny, depósito). Sem isso o dashboard não tem como saber os nomes dos campos, e eu não vou chutá-los.

## 3. Exportar e importar contas

- **Exportar contas** grava um JSON com servidor e apelido de cada conta e o teto do grid. Não leva senha, sessão nem nível de injeção.
- **Importar contas** cria contas novas, respeitando os limites de cada servidor. O que passar do limite é recusado e listado na tela. Contas importadas têm sessão nova: faça login de novo e salve as credenciais de novo.

## 4. Onde ficam os registros (log)

- Pasta: `%APPDATA%\idle-grid\logs\idle-grid.log` (rotaciona em 512 KB, guarda 3 arquivos).
- Registra: início do app, avisos de manifesto, erros não tratados e mudanças de estado de cada conta (`loading`, `ready`, `crashed`, `failed`, `closed`).
- Não registra senhas, scripts injetados nem conteúdo das páginas.

## 5. Só você consegue verificar (precisa de conta real)

- [ ] Login real com Turnstile: o botão Entrar aceita os valores preenchidos?
- [ ] `/login` redireciona quando a sessão já está logada?
- [ ] Alguma conta entra por Google? (não funciona no grid)
- [ ] Eco com contas logadas: o jogo segue acumulando com a view escondida?
- [ ] Soneca: a conta em Zzz/Descanso continua rendendo com a view fechada? (O botão Soneca não inicia o descanso no jogo; você inicia lá.)
- [ ] Durações de soneca de PIW e Sigma (padrão 6 h, teto 48 h, não verificado).
- [ ] Desempenho com 4 a 8 contas logadas (a medição feita foi só em telas de login).

## 6. Bandeja e atalhos

- Fechar a janela (X) **esconde** o app na bandeja; os jogos continuam rodando. Para encerrar de verdade: **Sair** no menu da bandeja ou `Ctrl+Q`.
- Clique no ícone da bandeja para mostrar a janela. Abrir o app de novo também a mostra.
- `Ctrl+E` liga/desliga o Eco em todas as contas. `Ctrl+Shift+H` esconde na bandeja. `Ctrl+Q` sai.
- Os atalhos são do menu da janela, não globais: não tomam teclas de outros programas. Testado pelo menu; **não verificado** com o foco dentro de uma view de jogo (confira à mão).
- O ícone é um quadrado azul provisório em `assets/tray.png`; troque por um seu quando quiser.

## 7. Dashboard (Modo Simples)

Botão **Dashboard** na lateral: esconde as views dos jogos e mostra uma carta por conta (estado, soneca restante, RAM/CPU) e os totais. Escape ou **Voltar ao grid** retorna. Estados: ● aberta, 🌙 Eco, ⏳ soneca, ⚠️ soneca com menos de 1 h ou vencida, 🔴 travou/caída.
Ouro/h, shiny e depósito **ainda não aparecem**: dependem de adaptador por jogo, que depende do arquivo `fixtures` (seção 2b).

## 8. Ampliar uma conta e tela cheia

- **Ampliar:** botão na linha da conta (só aparece habilitado se a conta está aberta). A conta ocupa o grid inteiro; as outras ficam escondidas, mas **seguem rodando**. **Reduzir**, `Esc` (com o foco na lateral) ou `Ctrl+Shift+F` (com o foco dentro do jogo) voltam ao grid.
- **Tela cheia da janela:** `F11` (ou menu). A lateral some e o grid ocupa a tela toda; `F11` de novo volta. Combina com Ampliar: Ampliar + F11 = uma conta em tela cheia.
- Teste: `npm run zoom-test` (9 checks).

## 9. Cor e ícone por grupo

Cada servidor tem uma cor e uma sigla (PIW azul "PW", IO verde "IO", BR laranja "BR", Sigma roxo "Σ"). Aparecem na borda e no selo da conta na lista, numa moldura de 3 px em volta do jogo no grid e no topo das cartas do dashboard. Em manifestos próprios, use `"color": "#rrggbb"` e `"icon": "XX"` (até 3 caracteres); sem isso o app escolhe uma cor estável pelo id.

## 10. Bench com flags do Chromium (28/11/2026)

`BENCH_FLAGS='--enable-low-end-device-mode' node scripts/bench.mjs` (8 contas em tela de login, rede real):

| Flags | RAM Eco OFF | CPU Eco OFF | CPU Eco ON |
|---|---|---|---|
| padrão (1ª rodada) | 3628 MB | 50,9% | 6,9% |
| padrão (2ª rodada) | 5473 MB | 58,2% | 5,4% |
| `--enable-low-end-device-mode` | 4322 MB | 40,5% | 5,3% |
| `--js-flags=--max-old-space-size=192` | 4910 MB | 39,6% | 34,2% |

Conclusões: o Eco não reduz RAM (mesma ordem de grandeza ligado ou desligado); duas rodadas iguais variaram 3,6 vs 5,5 GB, então a diferença do modo fraco está dentro do ruído e **não foi adotado**; o limite de heap de 192 MB **quebrou o ganho de CPU do Eco** (34% em vez de ~6%). Nenhuma flag foi aplicada ao app.

## 11. Teto do grid ilimitado

O campo **Teto do grid** aceita `0` = ilimitado (e até 1000). O limite por servidor continua valendo (PIW 4, IO 4, BR 1, Sigma 2), então na prática o máximo é o total de contas cadastradas. Cada conta aberta custa de 150 a 500 MB de RAM: com muitas abertas, use o Eco.

## 12. Reordenar e renomear contas

- **Reordenar:** arraste a alça **⠿** de um cartão e solte acima ou abaixo de outro (a linha azul mostra onde vai cair). A ordem é salva e também define a ordem das contas no grid.
- **Renomear:** botão **✎** ao lado do nome; Enter salva, Esc cancela.
- **Desempenho:** reordenar só muda a ordem dos cartões e as posições das views; nenhuma view de jogo é recriada nem recarregada (verificado no teste). Soltar no mesmo lugar não faz IPC nem escreve em disco; eventos que chegam durante o arrastar são reaplicados uma vez só no fim.
- Teste: `npm run dnd-test` (10 checks).
