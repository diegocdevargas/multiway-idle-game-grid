# Spec v4: Grid Multi-Servidor (PIW + IO + BR + Sigma + servidores personalizados)

> **v5 (27/11/2026):** adicionada a seção 14 (extensão para bot orquestrador de contas; proxy só como estudo futuro).
> **v4 (27/11/2026):** grid de 1 a 8 contas com limite fixo por servidor; registro de servidores extensível por manifesto (multiclient/multisite, seção 5); 5 servidores iniciais. Base: revisão da v2/v3.
> Revisão da v2, feita em 27/11/2026. Os fatos dos jogos foram conferidos nos sites oficiais nessa data.
> Onde aparece **[não verificado]**, o dado não foi confirmado em fonte oficial e precisa ser checado antes de virar código.

---

## 0. Antes de tudo: o que já existe

### 0.1 PokeGrid (github.com/soufoka/PokeGrid) já resolve metade disto

O PokeGrid é um app Electron maduro (v1.5.41, Electron 43, MIT) que roda **4 contas de Poke Idle World** em grade, e já tem quase tudo que a v2 planejava pro PIW:

| O que a v2 queria | Como o PokeGrid já faz |
|---|---|
| Isolamento por conta | `<webview>` com `persist:conta1..4`, preso ao domínio do jogo |
| Senha segura | `safeStorage` (DPAPI no Windows); a senha nunca volta pro renderer |
| Auto-login | Preenche pelo setter nativo do input, **nunca toca no captcha**, para de preencher quando entra no jogo |
| Métricas / Modo Simples | **Não raspa o DOM**: intercepta `fetch` e `WebSocket` do próprio jogo e lê a API (`/api/characters/me`, `/api/game/breeding`, etc.) |
| Eco | Troca o `requestAnimationFrame` por um mais lento + liga o "Modo Leve" nativo do jogo; janela minimizada entra em modo leve sozinha |
| Soneca | Já aprendeu na prática: relogar uma conta dormindo **cancela a soneca** (o jogo cancela quem volta em menos de 5 min). O vigia de sessão ignora contas em soneca |
| Alertas | Shiny, conta caída/parada, sem suprimento, depósito cheio; Windows + Discord, com confirmação do webhook |
| Hardening | `will-attach-webview` força `sandbox`, `contextIsolation`, sem Node; `setWindowOpenHandler` nega popups; fallback de GPU sem sandbox só pra GPU |
| Testes | ~35 arquivos de teste, CI de release no GitHub Actions |

**Decisão da v3:** não reescrever do zero o que é PIW. Duas saídas, em ordem de preferência:

1. **Usar padrões e trechos do PokeGrid** (licença MIT, manter o aviso de copyright) como base do adaptador PIW e da camada de segurança.
2. Se o objetivo for só PIW, **usar o PokeGrid como está** e gastar o esforço nos outros jogos.

O que o PokeGrid **não** tem: suporte a mais de um jogo, limite por jogo, `WebContentsView`, TypeScript. É isso que este projeto acrescenta.

### 0.2 IdleBox (idlebox.idlermt.com)

Produto pago (R$ 37,70/mês por "conjunto" de 4 contas, extra R$ 17,70) que vende **bots** pro Poke Idle World (Super Farm, Auto-Refill, Full Dex) e **proxy/IP por conjunto** pra rodar mais de 4 contas. Diz ter "autorização dos criadores", sem prova pública.

Serve só como referência de UX (conjuntos, consumo de RAM: diz ~1,2 GB e ~11% CPU para 4 contas). **Não copiar o modelo**: as regras do PIW proíbem scripts sem permissão da staff e limitam **4 contas por pessoa** (não por IP). Proxy por conjunto é exatamente o que as regras punem.

---

## 1. Visão geral

| Campo | Valor |
|---|---|
| Nome | `idle-grid` (o `piw-grid` da v2 confunde: o app não é só PIW) |
| Plataforma | Windows 10/11 x64 (macOS/Linux de graça com electron-builder, mas fora do escopo de teste) |
| Stack | Electron (última estável no início do projeto; hoje 45.x, a 44.x ainda tem suporte) + TypeScript + CSS Grid |
| Servidores iniciais | 5 (PIW, IO, BR, Sigma + slot personalizado) |
| Contas | **1 a 8 no grid** (teto configurável) e, dentro dele, o **limite fixo de cada servidor** (seção 5.1) |
| Servidores | Ilimitados: registro por manifesto JSON, 4 embutidos + personalizados (seção 5) |
| Licença | MIT |

---

## 2. Jogos: fatos conferidos

| | Poke Idle World (PIW) | Poke Idle IO | PokeIdle BR | Sigma Project |
|---|---|---|---|---|
| URL | `https://poke.idleworld.online` | `https://pokeidle.io` (jogo em `/app`) | `https://poke.idlebr.com` | `https://poke.sigmaproject.online` |
| **Contas por pessoa** | **4** (regras, seção 10; punição: exclusão permanente) | **4** (notícia oficial "Limite de 4 contas por jogador"; os termos não carregaram) | **1** ("One person, one account", /terms, 01/10/2026) | **2** ("Up to two per person", site oficial); termos completos não lidos |
| Offline / soneca | Sim, "caça mesmo com você offline" (Zzz do jogo). Duração **[não verificado]**; a v2 dizia 24h | **Não**: "o jogo roda enquanto a aba estiver aberta" | "Descanso": **6h grátis / 12h VIP** ✔ | 8h **[não verificado]** |
| Automação | **Proibida** sem permissão da staff: "Using any program, script or extension without staff permission is forbidden" e macros/auto-clickers. Tem Auto-Helper / Auto-Catch **nativo** (VIP) | Automações **nativas** (poção, revive, voltar à hunt; "lançar até capturar" é VIP). Regra sobre extensões/bots **[não verificado]**: não achei "extensão oficial" | Auto-Helper **nativo** ✔ (poção, revive, catch, sell). Termos: "run unauthorized bots" proibido | Proibida **[não verificado]** |
| Dinheiro real | **RMT: as regras que li em 27/11 proíbem (seção 04); Diego informa que agora permite. Reconferir antes de contar com isso.** Mercado com gold ou diamantes | Gemas lastreadas em USDT, saque na Solana a partir de **1.000 Gemas**; taxa de mercado **10% Coins / 15% Gemas** ✔ | PIX via **Mercado Pago Split**, escrow, só na "central RMT", 18+ / KYC; taxa = `application_fee` do anúncio ✔ | PIX + mercado aberto (segundo vídeos) **[não verificado]** |
| Shiny | **[não verificado]** | **1 em 24.000** por encontro ✔ | **[não verificado]** (só "Shiny Charm triplica") | **[não verificado]** |
| Conteúdo | Começa em Kanto | 1.277 espécies, 752 hunts, Kanto + Johto + Outlands | Kanto, Outlands a partir do nível 150, 6 ginásios a partir do 80 | Arena/PvP (vídeos) |
| PvP / guilda | **[não verificado]** ("10 clãs" da v2 não confirmado) | PvP ranqueado do nível 80, 8 ranks, temporada mensal; guildas de até 6, guerra diária 22h UTC ✔ | Guildas até 50; sem PvP citado | Arena + torneios **[não verificado]** |
| PWA | Roda no celular | Roda no celular (PWA não citado) | PWA instalável ✔ | **[não verificado]** |

### 2.1 Erros da v2 corrigidos

- **BR não permite 4 contas.** Os termos dizem uma por pessoa. `maxAccounts: 1`.
- **PIW não "tolera automação leve".** As regras proíbem qualquer script ou extensão sem permissão. Isso pega até injeção de CSS/JS "inofensiva" (ver seção 3).
- **Shiny 1/24.000 foi copiado do IO pros outros três.** Só o IO tem esse número confirmado. Na v2 a tabela dizia "—" pro Sigma e o código dizia 24000.
- **A "extensão oficial" do IO não foi encontrada.** O IO tem automações dentro do próprio jogo; o app não precisa detectar extensão nenhuma.
- **"Auto-Helper nativo" é do PIW e do BR**, não só do BR.
- **"9 gerações" do IO** não aparece no site; o que aparece é Kanto, Johto e Outlands.
- **"Torneios R$ 3.500+" do Sigma** e **"10 clãs" do PIW**: sem fonte. Fora até confirmar.
- **Lógica de soneca estava invertida.** Soneca = o servidor continua progredindo sem a aba. Então durante a soneca o app pode **fechar** a view (zero RAM), e não colocar em Eco. O que não pode é recarregar/relogar, porque isso acorda a conta.

---

## 3. Riscos de termos de uso (direto ao ponto)

| Risco | Onde | O que o app faz |
|---|---|---|
| Passar do limite de contas = banimento das contas envolvidas | Todos | `ServerRegistry` bloqueia a criação. Limite vem do manifesto do servidor, com o valor mais restritivo conhecido |
| Script/extensão sem permissão | PIW (escrito nas regras), BR ("unauthorized bots"), Sigma (provável) | Cada adaptador declara uma **política de injeção** (abaixo). Padrão: o mínimo |
| Leitura de dados via script injetado | PIW, Sigma | Ler a API do jogo é discreto, mas tecnicamente é "script". Para PIW, a forma segura é **pedir permissão à staff** (o PokeGrid opera há meses assim; perguntar sai barato) |
| Proxy / IP por conta | Todos | **Fora do escopo.** O limite é por pessoa; proxy para contornar é evasão |
| Auto-login | Todos | Preenche usuário/senha. **Nunca** toca em captcha nem 2FA |
| RMT fora do canal oficial | PIW (proibido), BR (só na central RMT) | O app não faz nada com venda; só mostra saldos |

### 3.1 Política de injeção por jogo

```ts
type InjectionLevel =
  | 'none'      // só isola sessão, layout e reload. Nada roda dentro da página
  | 'login'     // + preencher login
  | 'readonly'  // + ler dados (interceptar fetch/WebSocket da própria página), sem clicar em nada
  | 'assist'    // + CSS (esconder chat/menu), Eco via rAF. Nunca ações de jogo
```

| Jogo | Padrão | Pode subir até |
|---|---|---|
| Sigma | `none` | `login`, depois de ler as regras |
| PIW | `login` | `assist` **com permissão da staff** |
| IO | `readonly` | `assist`, depois de ler `/terms` |
| BR | `login` | `readonly`, depois de confirmar com a staff |

Nenhum nível faz ação de jogo (clicar, caçar, vender). O jogo já tem automação nativa onde ela é permitida.

---

## 4. Arquitetura

```
MAIN PROCESS
├── ServerRegistry        manifestos (embutidos + do usuário), limites, política de injeção
├── AccountStore          contas (uuid, gameId, apelido) + credenciais via safeStorage
├── ViewManager           WebContentsView por conta (cria, destrói, posiciona, esconde)
├── Adapters/             um por jogo: login, leitura de dados, detecção de estado
├── Watchdog              crash, travamento, sessão caída, "sem progresso"
├── SleepTracker          soneca: início, fim previsto, nunca acorda a conta
├── Alerts                Windows Notification + Discord
└── Logger                JSONL com rotação, sem nome de usuário do Windows

RENDERER (UI do grid)     só HTML/CSS/TS; fala com o main só por IPC tipado
PRELOAD (UI)              contextBridge com a API da seção 9
PRELOAD (jogo, opcional)  só quando a política ≥ 'readonly'; manda dados pro main
```

### 4.1 Decisões técnicas

**WebContentsView, não BrowserView.** `BrowserView` está deprecado desde o Electron 30. Use `WebContentsView` + `win.contentView.addChildView()`. Alternativa é o `<webview>` (o que o PokeGrid usa); ele funciona, mas a documentação do Electron desaconselha. Fico com `WebContentsView`.

**Atenção à sobreposição.** Views nativas ficam **por cima** do HTML do renderer. Modais (gamePicker, configurações) ficam escondidos atrás dos jogos. Saídas: esconder as views enquanto um modal está aberto, ou desenhar o modal numa `WebContentsView` própria no topo. Defina isso no M1, não no M2.

**Layout.** O renderer calcula os retângulos (CSS Grid + `ResizeObserver`) e manda pro main, que chama `view.setBounds()`. Arredondar pra inteiros e aplicar `zoomFactor` do DPI.

**Partições.** `persist:<gameId>:<accountUuid>`, não `<gameId>:<slot>`. Com slot, reordenar ou remover uma conta troca a sessão de lugar. A partição nasce com a conta e só é apagada no "remover conta" (com `session.clearStorageData()`).

**Throttling.** Nas views de jogo: `webPreferences.backgroundThrottling: false`, senão o Chromium reduz timers de aba escondida (até 1 por minuto depois de 5 min) e o IO para de caçar. Com a janela minimizada, usar `powerSaveBlocker.start('prevent-app-suspension')` enquanto houver conta sem offline.

**Eco, por ordem de segurança:**
1. Ligar o modo leve **nativo** do jogo, quando existir (o PIW tem "Modo Leve": meia resolução, 30 FPS).
2. Esconder a view (`setVisible(false)`): para de pintar e economiza GPU, mas o JS continua rodando.
3. Throttle do `requestAnimationFrame` por script: só com política `assist`.

**Soneca.** Quando a conta entra em soneca, o app registra o início e **destrói a view** (libera RAM). Avisa antes de acabar. "Acordar" = recriar a view, e só quando o usuário pede ou a soneca acabou. Watchdog e auto-login ignoram conta em soneca.

**Watchdog (substitui o "heartbeat").** Eventos em vez de polling sempre que possível:
- `render-process-gone` e `did-fail-load` → recria a view; `unresponsive` só recria se durar 45 s sem um `responsive` (carência, para não matar jogo pesado que trava por instantes) (com backoff: 10 s, 30 s, 2 min; para depois de 3 falhas seguidas e alerta).
- URL caiu na tela de login fora de soneca → auto-login (se política ≥ `login`).
- "Sem progresso": só existe se o adaptador lê dados. Sem leitura (Sigma), não há como saber.
- Checagem periódica de 30 s só pro que não tem evento. O "15 s agressivo" do IO não ajuda: ele não impede a aba de dormir, quem impede é o `backgroundThrottling: false`.

**Leitura de dados: API em vez de DOM.** Seletores CSS quebram a cada patch (PIW tem 1 a 2 atualizações por semana). Onde a política permite, interceptar as respostas que a própria página já recebe (`fetch`/`WebSocket`), como o PokeGrid faz. Cada adaptador tem um teste com resposta gravada (fixture) pra detectar quando o formato muda.

**Segurança.**
- View de jogo: `sandbox: true`, `contextIsolation: true`, `nodeIntegration: false`.
- `will-navigate` e `setWindowOpenHandler`: comparar **origem** exata do jogo (não prefixo; `poke.idleworld.online.evil.com` começa igual). Fora disso abre no navegador.
- Bloquear permissões (câmera, mic, notificações da página) com `setPermissionRequestHandler`.
- Downloads da página: negar, salvo imagem.
- Só o preload da UI fala com o `AccountStore`. A página do jogo nunca consegue pedir senha.
- Se `safeStorage.isEncryptionAvailable()` for falso, não salvar senha (e nunca sobrescrever as salvas com vazio).

**RAM.** Cada view é um processo Chromium (300 a 500 MB com jogo rodando). 8 views ≈ 3 a 4 GB. Mostrar uso por view (`app.getAppMetrics()`).

---

## 5. ServerRegistry (v4: multiclient e multisite)

### 5.1 Os dois limites

| Limite | Valor | Quem define |
|---|---|---|
| **Teto do grid** | 1 a 8 contas abertas ao mesmo tempo (configurável; padrão 8) | O usuário, em Configurações. O app avisa por RAM (~300–500 MB por view) |
| **Limite por servidor** | Fixo, vem do manifesto do servidor | Regra do jogo. O usuário **não** edita nos servidores embutidos |

O grid só decide quantas views cabem na tela. O limite de cada servidor vale sempre, mesmo que o grid tenha 8 vagas livres. Os dois são checados no main antes de criar a conta.

### 5.2 Servidores como dados, não como código

Em vez do `union GameId` da v3, cada servidor é um **manifesto JSON** carregado em tempo de execução. Adicionar um site novo = adicionar um arquivo, sem recompilar.

```
servers/
├── builtin/                 # embutidos no app, assinados com o build
│   ├── idleworld.json
│   ├── pokeidleio.json
│   ├── idlebr.json
│   └── sigma.json
└── user/                    # em %APPDATA%/idle-grid/servers (o usuário cria/importa)
    └── meu-servidor.json
```

```jsonc
// manifesto de servidor (schema versionado e validado com zod/ajv)
{
  "schema": 1,
  "id": "idleworld",                          // slug único, [a-z0-9-]
  "name": "Poke Idle World",
  "origins": ["https://poke.idleworld.online"], // origens exatas permitidas na view
  "startUrl": "https://poke.idleworld.online/play",
  "limits": { "maxAccounts": 4, "source": "https://poke.idleworld.online/rules", "verifiedAt": "2026-11-27" },
  "offline": { "kind": "sleep", "hoursFree": null, "hoursVip": null },
  "injection": { "default": "login", "max": "assist" },
  "adapter": { "type": "declarative", "file": "idleworld.adapter.json" },
  "currencies": ["gold", "diamante"],
  "rmt": { "allowed": true, "note": "Diego informou em 27/11/2026; confirmar nas regras antes de depender disso" },
  "shinyRate": null
}
```

**Servidores do usuário (não embutidos):**
- `limits.maxAccounts` é **obrigatório** e o app pede ao usuário para informar e linkar a regra. O app não tem como saber.
- `injection.default` começa em `none` e `max` não pode passar de `login` sem uma confirmação explícita ("tenho permissão da staff deste site").
- Só `origins` com `https`. Sem curinga (`*`), sem `http`, sem IP local.
- Aparece um aviso fixo: "servidor adicionado por você; o app não verificou as regras".

### 5.3 Adaptadores: três níveis, do mais seguro ao mais poderoso

| Nível | O que é | Quem pode usar |
|---|---|---|
| **0. Genérico** | Só abre a URL, isola a sessão, organiza no grid, detecta crash/queda. Nenhum código na página | Qualquer servidor, inclusive os do usuário |
| **1. Declarativo** | Arquivo JSON que descreve: como achar o formulário de login (seletores), qual URL indica "login/jogando/manutenção", quais respostas de rede (`/api/...`) mapeiam para quais métricas (JSONPath). Roda num interpretador do app, sem código arbitrário | Servidores do usuário, dentro da política de injeção |
| **2. Módulo (código)** | Arquivo `.ts/.js` com a interface `GameAdapter` (seção 5.4). Roda no **main**, nunca na página | Só **embutidos** ou módulos que o usuário instala conscientemente |

Regra de ouro: **quem decide o que é permitido é a política de injeção do manifesto, não o adaptador.** O código do adaptador não consegue subir o próprio nível.

O nível 1 cobre ~80% dos casos (PokeGrid lê tudo de `fetch`/`WebSocket`; isso é mapeável por JSONPath). O nível 2 fica para o que não cabe em dados (ex.: protocolo WebSocket binário).

### 5.4 Interface do adaptador (nível 2)

```ts
export interface ServerAdapter {
  id: string
  detectState(ctx: PaneContext): Promise<PaneState>        // login | jogando | soneca | manutenção | erro
  fillLogin?(ctx: PaneContext, creds: LoginCreds): Promise<void>
  parseNetwork?(ev: NetworkEvent): Partial<AccountMetrics> | null
  sleep?: { detect(ctx: PaneContext): Promise<SleepInfo | null> }
}
// PaneContext expõe só: webContents readonly de navegação, logger, e um fetch limitado à origem do servidor.
// Sem fs, sem child_process, sem require arbitrário.
```

Módulos de usuário rodam num **utilityProcess** isolado, comunicando por `MessagePort` com um contrato fixo. Se travar, só o adaptador morre.

### 5.5 Validação de limites (no main)

```ts
function canCreateAccount(serverId: string): Result {
  const srv = registry.get(serverId)
  if (!srv) return err('servidor desconhecido')
  const usedServer = accounts.filter(a => a.serverId === serverId).length   // cadastradas
  if (usedServer >= srv.limits.maxAccounts)
    return err(`${srv.name}: limite de ${srv.limits.maxAccounts} conta(s) por pessoa`)
  const usedGrid = accounts.filter(a => a.open).length
  if (usedGrid >= settings.gridCap)                                            // 1..8
    return err(`Grid cheio (${settings.gridCap}). Feche uma conta ou aumente o teto em Configurações`)
  return ok()
}
```

Contas **cadastradas** contam no limite do servidor (fechar a view não libera vaga). Só as **abertas** contam no teto do grid.

### 5.6 Servidores iniciais (5)

| # | Servidor | Limite fixo | Situação |
|---|---|---|---|
| 1 | Poke Idle World | 4 | Embutido |
| 2 | Poke Idle IO | 4 | Embutido |
| 3 | PokeIdle BR | 1 | Embutido |
| 4 | Sigma Project | 2 (confirmado no site oficial: "Up to two per person") | Embutido |
| 5 | **Slot "Servidor personalizado"** | Definido pelo usuário (obrigatório) | Usa o modo genérico/declarativo da 5.3. É o jeito de ter um 5º sem inventar um candidato |

**Sobre um 5º jogo nomeado.** Não achei nenhum com volume comprovado:
- **PokeXGames** é um MMO de **cliente para baixar** (a wiki tem "Downloading and setting up the game"), não um jogo de navegador. Não roda dentro de uma `WebContentsView`. Só entra se você aceitar embutir/janelar um .exe, o que é outro projeto.
- `pokeidle.games` e o repositório open source `M4rdine/pokeidle` apareceram nas buscas, mas **não verifiquei** regras, tamanho nem se o servidor está ativo.

Recomendação: lance com os 4 + o slot personalizado e adicione o 5º nomeado quando tiver regras lidas e jogadores ativos.

### 5.7 Segurança do multisite

- Cada servidor tem seu próprio conjunto de `origins`; a view bloqueia navegação e popups para qualquer origem fora dele.
- Partição por conta: `persist:<serverId>:<accountUuid>`. Cookies nunca cruzam servidores.
- Servidor de usuário não herda permissões: câmera/mic/notificações/downloads seguem negados.
- Importar manifesto de terceiros mostra o conteúdo (origens, política, adaptador) e pede confirmação. Sem auto-atualização de manifesto.
- Credenciais continuam só no `safeStorage`, por conta, e a página nunca as pede de volta.

## 6. Por jogo no grid

**PIW.** Até 4. Base: padrões do PokeGrid. Soneca fecha a view. Liga o Modo Leve nativo no Eco. Dashboard (se `readonly`+): gold/h, XP/h, capturas, shinies, depósito, suprimentos.

**IO.** Até 4. Nunca fecha a view nem entra em soneca; Eco só por `setVisible(false)` e modo leve. Dashboard: Gemas, "pronto pra saque" (≥ 1.000), valor líquido de venda (Gemas × 0,85; Coins × 0,90). Alerta de guerra de guilda 10 min antes das 22h UTC (19h em Brasília).

**BR.** **1 conta.** Avisa 5 min antes do Descanso acabar (6h ou 12h VIP). O Auto-Helper é do jogo; o app não mexe. Escrow/vendas pendentes só se a leitura for permitida.

**Sigma.** Até 2 (confirmar). Política `none`: o app só isola a sessão e organiza a tela. Sem dashboard de números, sem auto-login até ler as regras. Mostra só "aberta / soneca (tempo marcado à mão) / caída".

Os layouts de exemplo da v2 (Lv 120, Diamante 2.400...) eram ilustração; os campos reais saem do que cada adaptador consegue ler.

---

## 7. Dashboard "Modo Simples"

- Uma linha de totais **por moeda** (não somar gold de PIW com gold de BR).
- Um card por conta: apelido, jogo, estado (caçando / soneca Xh / parada / caída / login), e os campos que o adaptador fornece. Campo sem dado não aparece (em vez de "0").
- Ícones: ⏳ soneca, ⚠️ soneca < 1h ou parada, 🔴 caída, 🌟 shiny hoje.
- No Modo Simples as views ficam escondidas (`setVisible(false)`), o que já é economia.

---

## 8. Alertas

| Evento | Jogos | Depende de | Fase |
|---|---|---|---|
| View caiu / travou | Todos | Eventos do Electron | M1 |
| Tela de login fora de soneca | Todos | URL | M1 |
| Soneca acabando | PIW, BR, Sigma | SleepTracker | M3 |
| Shiny | PIW, IO, BR | Leitura de dados | M4 |
| Sem progresso N min | PIW, IO, BR | Leitura de dados | M4 |
| Gemas ≥ 1.000 | IO | Leitura | M4 |
| Guerra de guilda | IO | Relógio (22h UTC) | M3 |
| VIP expirando | BR | Leitura | depois |
| Torneio Sigma / fila PvP | Sigma, IO | Sem fonte confiável | **fora** |

Discord: validar formato do webhook (`discord.com/api/webhooks/...`), confirmar no primeiro envio, limitar envio (1 por evento por conta a cada X min), tentar de novo com backoff. Nunca mandar senha nem token.

---

## 9. API IPC

Mudanças em relação à v2: id de conta é `string` (uuid), tudo que espera resposta é `invoke`, os `on*` devolvem função pra cancelar, e **o renderer nunca recebe senha**.

```ts
interface GridAPI {
  // Contas (persistentes)
  listAccounts(): Promise<Account[]>
  addAccount(serverId: string, nickname: string): Promise<Result<Account>>   // aplica limite
  removeAccount(id: string, wipeSession: boolean): Promise<Result>
  renameAccount(id: string, nickname: string): Promise<Result>
  setCredentials(id: string, user: string, pass: string): Promise<Result>  // vai direto pro safeStorage
  hasCredentials(id: string): Promise<boolean>                              // em vez de getCredentials
  clearCredentials(id: string): Promise<Result>

  // Views
  openView(id: string): Promise<Result>
  closeView(id: string): Promise<Result>
  reloadView(id: string, hard?: boolean): Promise<Result>
  setLayout(rects: Record<string, Rect>): void          // só as visíveis
  setFocus(id: string | null): void
  setOverlayOpen(open: boolean): void                   // esconde views enquanto um modal está aberto

  // Soneca e Eco
  markSleeping(id: string, hours?: number): Promise<Result>   // fecha a view e marca o horário
  wake(id: string): Promise<Result>
  setEco(id: string | 'all', on: boolean): Promise<Result>

  // Jogos
  getServers(): Promise<ServerManifest[]>
  getUsage(): Promise<{ grid: { open: number; cap: number }; servers: Record<string, { used: number; max: number }> }>
  setGridCap(n: number): Promise<Result>                // 1..8
  importServerManifest(path: string): Promise<Result<ServerManifest>>   // mostra e pede confirmação
  setInjectionLevel(serverId: string, level: InjectionLevel): Promise<Result>   // recusa acima do max

  // Eventos
  onPaneState(cb: (id: string, s: PaneState) => void): () => void
  onMetrics(cb: (id: string, m: AccountMetrics) => void): () => void
  onAlert(cb: (a: GameAlert) => void): () => void

  // Alertas e app
  setDiscordWebhook(url: string | null): Promise<Result>
  testDiscordWebhook(): Promise<Result>
  exportConfig(): Promise<Result<string>>               // sem senhas nem webhook
  importConfig(path: string): Promise<Result>
}

type Result<T = void> = { ok: true; value: T } | { ok: false; error: string }

interface AccountMetrics {
  serverId: string
  at: number                       // timestamp da leitura
  level?: number
  balances?: Record<string, number>
  perHour?: Record<string, number> // 'gold', 'xp'...
  capturesToday?: number
  shiniesToday?: number
  sleepEndsAt?: number | null
  extra?: IdleWorldExtra | PokeIdleIoExtra | IdleBrExtra   // específico de cada jogo
}
```

O main valida todo argumento (tipo, tamanho, id existente). Um `id` que não existe é erro, não crash.

---

## 10. Estrutura de arquivos

```
idle-grid/
├── package.json · tsconfig.json · electron-builder.yml · README.md · NOTICE (créditos PokeGrid/MIT)
├── src/
│   ├── main/
│   │   ├── main.ts
│   │   ├── accountStore.ts
│   │   ├── viewManager.ts
│   │   ├── watchdog.ts
│   │   ├── sleepTracker.ts
│   │   ├── security.ts        # trava de origem, permissões, downloads
│   │   ├── alerts.ts
│   │   ├── ipc.ts
│   │   ├── logger.ts
│   │   ├── serverRegistry.ts      # carrega/valida manifestos
│   │   ├── adapterHost.ts         # declarativo + utilityProcess
│   │   └── adapters/              # módulos embutidos (nível 2)
│   │       └── idleworld.ts ...
│   ├── preload/
│   │   ├── ui.ts
│   │   └── game.ts            # só carregado se a política permitir
│   ├── renderer/
│   │   ├── index.html · renderer.ts · style.css
│   │   ├── dashboard.ts
│   │   └── gamePicker.ts
│   └── shared/
│       ├── manifest.schema.ts · types.ts · ipc-contract.ts
├── servers/builtin/*.json         # manifestos embutidos (seção 5.2)
└── test/
    ├── fixtures/<jogo>/       # respostas gravadas da API de cada jogo
    └── *.test.ts              # vitest
```

---

## 11. Roadmap

A v2 dava 16 dias para 4 jogos. O PokeGrid levou 41 versões para fazer um jogo bem. Estimativa honesta, para uma pessoa com ajuda de IA:

| Fase | Escopo | Estimativa |
|---|---|---|
| **M0 Pesquisa** | Ler regras de Sigma e termos do IO; perguntar à staff do PIW e do BR sobre o app; gravar fixtures de rede de cada jogo | 2 a 3 dias (depende de resposta) |
| **M1 Casca** | WebContentsView, layout em grade, contas + partições por uuid, limites, trava de origem, safeStorage, watchdog de crash, modais sobre views. Política `none` em tudo | 1 a 1,5 semana |
| **M2 Login** | Adaptadores com `fillLogin` + detecção de tela de login, por jogo permitido | 3 a 5 dias |
| **M3 Soneca + Eco** | SleepTracker, fechar/recriar view, modo leve nativo, powerSaveBlocker, alerta de guerra IO | 3 a 4 dias |
| **M4 Dados** | `readonly` no IO, depois PIW (portando do PokeGrid) e BR se liberado; dashboard; alertas de shiny/sem progresso | 1,5 a 2 semanas |
| **M5 Entrega** | electron-builder, bandeja, atalhos, export/import, logs, CI | 3 a 4 dias |
| **Total** | | **~6 a 8 semanas** |

**v4:** o M1 inclui o `ServerRegistry` com manifestos e o adaptador genérico (nível 0); o nível 1 (declarativo) entra no M2 junto com o login, e o nível 2 (módulo em utilityProcess) só se algum servidor precisar. Soma ~1 semana ao total (**~6 a 8 semanas**).

Cada fase termina com o app usável. Dá pra parar no M3 e já ter um grid melhor que abas do navegador.

---

## 12. O que NÃO fazer

- ❌ Passar do limite de contas de qualquer servidor (PIW 4, IO 4, **BR 1**, Sigma 2). O limite do manifesto vale mesmo com vagas livres no grid.
- ❌ Aceitar manifesto de servidor sem `maxAccounts` ou com origem curinga/`http`.
- ❌ Proxy ou IP por conta para contornar limite por pessoa (ver 14.2: só estudo futuro, nunca para evasão).
- ❌ Ação de jogo automatizada (clicar, caçar, vender). Use a automação nativa de cada jogo.
- ❌ Tocar em captcha ou 2FA.
- ❌ Injetar qualquer coisa acima da política do jogo; no Sigma, nada.
- ❌ Recarregar ou relogar conta em soneca (cancela a soneca).
- ❌ Fechar a view do IO (não tem offline).
- ❌ Compartilhar sessão entre contas ou jogos.
- ❌ Expor Node ao renderer ou à página do jogo; devolver senha ao renderer.
- ❌ Salvar senha sem `safeStorage`.
- ❌ Raspar DOM com seletor quando dá pra ler a resposta da API que a página já recebe.

---

## 13. Pendências pra fechar antes do código

1. Sigma: regra sobre bots e duração da soneca (limite de 2 já confirmado; os termos bloqueiam leitura automática, abrir à mão).
0. PIW: reconferir /rules; as regras que li em 27/11 ainda proibiam RMT.
2. IO: ler `/terms` (estava fora do ar na conferência).
3. PIW: duração da soneca; mandar mensagem à staff pedindo ok para leitura de dados/CSS.
4. BR: confirmar que "one account" vale mesmo com o app (não há o que negociar no limite, mas vale perguntar sobre leitura de dados).
5. Shiny rate de PIW, BR, Sigma (só se for usar).

## Fontes

- PokeGrid: https://github.com/soufoka/PokeGrid (README, main.js, preload.js, CHANGELOG até 1.5.41)
- IdleBox: https://idlebox.idlermt.com/
- PIW: https://poke.idleworld.online/ e https://poke.idleworld.online/rules
- PokeIdle BR: https://poke.idlebr.com/ , https://poke.idlebr.com/terms , https://www.pokeidlebr.com/wiki/o-que-e-pokeidle
- Poke Idle IO: https://pokeidle.io/ e https://pokeidle.io/app
- Electron: https://electronjs.org/blog/migrate-to-webcontentsview , https://releases.electronjs.org/
- Sigma: só vídeos no YouTube (site não deixou ler)

---

## 14. Extensões futuras (v4.1)

### 14.1 Bot orquestrador de contas (ponto de extensão)

**O que é:** um módulo que **gerencia** as contas e o app: iniciar/parar views, agenda de soneca, alertas e status. **Não joga**: o jogo já caça sozinho com a automação nativa. Isso respeita a seção 12 (nenhuma ação de jogo: clicar, caçar, vender).

**O que fica no M1:** só a abertura, sem implementar nenhum bot.
- `src/main/orchestrator/` com a interface `Orchestrator` e um `NoopOrchestrator`.
- Uma API interna (`ControlApi`) que expõe ao orquestrador **apenas** operações de controle: `listAccounts`, `getStatus`, `openView`, `closeView`, `markSleeping`, `wake`, `setEco`, `notify`. Passa pelas mesmas validações de limite (5.5) e pela política de injeção.
- Eventos de leitura: `pane-state`, `metrics`, `alert`.
- A `ControlApi` **não** oferece clique, digitação, execução de script na página nem leitura de credencial.

**Casos de uso previstos (fases posteriores):** agenda de soneca/descanso por conta, abrir/fechar views por horário, resumo de status diário, alertas (Discord/Windows), reinício com backoff. Cuidados: nunca relogar conta em soneca (2.1/12), respeitar o limite por servidor.

### 14.2 Proxy: item de estudo futuro

Apenas **estudo**, sem design nem código agora. Qualquer uso só seria legítimo para fins como rede corporativa ou privacidade de uma conta **dentro** do limite por pessoa. **Nunca** para multiplicar contas além do limite do servidor (isso é evasão das regras do jogo; ver 3 e 12). Antes de qualquer estudo, confirmar com a staff de cada jogo.
