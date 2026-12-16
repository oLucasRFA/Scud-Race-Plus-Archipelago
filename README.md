<img src="readme/divider.svg" width="100%" alt="">

# Scud Race Plus × Archipelago

🇺🇸 English · 🇧🇷 [Português (Brasil)](#-português-brasil)

---

## 🇺🇸 English

Integration of **Scud Race Plus** (Sega Model 3, 1997) with
[Archipelago Multiworld](https://archipelago.gg), using the web recompilation
[johannruiz/scudrace-plus-web](https://github.com/johannruiz/scudrace-plus-web)
(v0.11.3) embedded in a desktop executable (Electron/Chromium).

> ⚠️ **No ROM is included.** Every player needs their own dump of the MAME
> `scudplus` set (one non-merged ZIP). Scud Race is a Sega trademark; this is an
> unofficial fan project.

### What's in here

| Part | Folder | Purpose |
|---|---|---|
| **APWorld** | `apworld/scudrace/` | Generation logic: items, locations, rules, YAML options |
| **Desktop client** | `client/` | `ScudRaceAP.exe`: web game + AP connection + locks + notifications |
| **Tools** | `tools/` | Build the `.apworld`, check Python × JS names |
| **Docs** | `docs/` | [Architecture](docs/architecture.md), [source analysis](docs/source-analysis.md), [memory mapping guide](docs/memory-mapping.md) |

### How the randomizer works

- **Items:** courses (`Course: Medium`…), reverse mode (`Reverse Courses` or
  `Reverse: <course>`), GT cars (`Car: McLaren F1 GTR`…), the Super Beginner
  hidden vehicles (`Hidden Vehicle: Cat`, `Tank`, `AM2 Bus`, `Rocket Car`) and
  transmissions (`Transmission: Automatic`, `Transmission: Manual`).
- **Start:** 1 random course + 1 random GT car + 1 transmission (Automatic by
  default). Transmission randomization is optional (`randomize_transmission`).
- **Scud Coins:** part of the filler; spend them in the client (Items tab) to
  reveal where your next missing progression item is.
- **Checks:** for each course variant → *Finish the Race*, *Top 3*,
  *1st Place*; optionally per-car or per-course × car checks and one check per
  transmission. **12** (minimum) · **37** (default; 35 with transmission off) · **69** (maximum).
- **Goals (7):**

  | Goal | How to complete it |
  |---|---|
  | `win_all_courses` (default) | Win every base course |
  | `win_count` | Win N different variants |
  | `trophy_hunt` | Collect X% of the Trophy Pieces shuffled across the multiworld |
  | `grand_slam` | Win every variant, Reverse included |
  | `podium` | Finish Top 3 on N different variants |
  | `final_boss` | Win N other variants, then win Expert Reverse with the Manual transmission |
  | `check_percentage` | Complete X% of your own checks |

- **In game:** Reverse (the game's "Course direction" option) stays locked until
  you own a Reverse item; once the memory is mapped, locked courses, cars and
  transmissions are skipped on the selection screen. A notification appears when
  something is unlocked (🔓) or sent to another player (📦).

### Project status

| Item | Status |
|---|---|
| APWorld (items, locations, rules, options, 7 goals, tests) | ✅ validated with stubs on 2,016 option combinations; the official Archipelago test suite has not been run yet |
| AP client (connection, DataPackage, items, checks, goals, hints, reconnection, offline queue) | ✅ tested against a simulated server |
| Engine integration (memory + RAM pointer from the `ready` message, session options from `start`) | ✅ tested against a simulated engine using the game's real message format; ⏳ not yet run with the real game |
| Reverse lock (menus + engine option) | ✅ implemented and tested (simulated) |
| Scanner, guards, automatic race detection | ✅ tested on simulated shared memory |
| **Memory map (`addresses.json`)** | ⏳ **pending** — discover it with the scanner ([guide](docs/memory-mapping.md)) |
| Lap and overtaking checks | 💡 planned (needs the memory map) |
| DeathLink | 💡 future idea |

Until the memory map exists, use the panel's **Manual** tab to report races
(honour system) — everything else works normally.

### Getting started (development)

Requirements: **Node.js 20+**, **Git**, **Python 3.12+** and
[Archipelago 0.6.x](https://github.com/ArchipelagoMW/Archipelago/releases).

```bash
# 1. Client
cd client
npm install
npm run fetch-game     # downloads the web game (no ROM) into client/game
npm start              # opens ScudRaceAP

# 2. APWorld (from the repository root)
python tools/check_names.py      # ensures identical Python × JS names
python tools/build_apworld.py    # builds dist/scudrace.apworld
```

Install the `.apworld` by double-clicking it (or copy it to
`Archipelago/custom_worlds`), generate the YAML template in the Launcher
(*Generate Template Options*) or use `examples/Scud Race Plus.yaml`.

#### Building the .exe

```bash
cd client
npm run dist           # client/dist/ScudRaceAP-<version>-portable.exe and -setup.exe
```

The `.github/workflows/build.yml` workflow does this automatically on GitHub
Actions; when you push a `v*` tag, it publishes the `.apworld` and the `.exe`
files to a Release.

#### Running the official APWorld tests

Copy `apworld/scudrace` to `worlds/scudrace` in an Archipelago clone and run:

```bash
python -m pytest worlds/scudrace/test
```

### Playing

1. Open `ScudRaceAP.exe` and choose your `scudplus.zip` on the game page
   (it is stored only on your PC).
2. Press **F9**, enter the server, slot and password, then click **Connect**
   — before starting a Single Player session.
3. Play! Unlocks show up at the top of the screen.

Useful environment variables: `SCUDAP_PORT` (local server port, default
47811) and `SCUDAP_UNSAFE_WEBGPU=1` (for GPUs outside Chromium's allowlist).

### Contributing the memory map

Follow the [guide](docs/memory-mapping.md), export `addresses.json` from the
**Memory** tab and open a Pull Request replacing
`client/src/overlay/addresses.json`. Include the `gameRef` (game commit) used.

### Licenses

This repository's code: MIT (`LICENSE`). The web game bundled in the `.exe` is
Apache-2.0 and keeps its `LICENSE`/`NOTICE` files — see
`THIRD_PARTY_NOTICES.md`.

---

## 🇧🇷 Português (Brasil)

Integração do **Scud Race Plus** (Sega Model 3, 1997) com o
[Archipelago Multiworld](https://archipelago.gg), usando a recompilação web
[johannruiz/scudrace-plus-web](https://github.com/johannruiz/scudrace-plus-web)
(v0.11.3) embutida num executável desktop (Electron/Chromium).

> ⚠️ **Nenhuma ROM é incluída.** Cada jogador precisa do próprio dump do conjunto
> MAME `scudplus` (um ZIP não-mesclado). Scud Race é marca da Sega; este é um
> projeto de fãs não oficial.

### O que tem aqui

| Parte | Pasta | Função |
|---|---|---|
| **APWorld** | `apworld/scudrace/` | Lógica de geração: itens, locais, regras, opções do YAML |
| **Cliente desktop** | `client/` | `ScudRaceAP.exe`: jogo web + conexão AP + travas + notificações |
| **Ferramentas** | `tools/` | Empacotar o `.apworld`, checar nomes Python × JS |
| **Docs** | `docs/` | [Arquitetura](docs/architecture.md), [análise do código-fonte](docs/source-analysis.md) e [guia de mapeamento de memória](docs/memory-mapping.md) (em inglês) |

### Como o randomizer funciona

- **Itens:** pistas (`Course: Medium`…), modo invertido (`Reverse Courses` ou
  `Reverse: <pista>`), carros GT (`Car: McLaren F1 GTR`…), veículos secretos do
  Super Beginner (`Hidden Vehicle: Cat`, `Tank`, `AM2 Bus`, `Rocket Car`) e
  transmissões (`Transmission: Automatic`, `Transmission: Manual`).
- **Início:** 1 pista + 1 carro GT aleatórios + 1 transmissão (automática por
  padrão). A randomização da transmissão é opcional (`randomize_transmission`).
- **Scud Coins:** parte do filler; gaste-as no cliente (aba Items) para
  descobrir onde está o seu próximo item de progressão.
- **Checks:** para cada variante de pista → *Finish the Race*, *Top 3*,
  *1st Place*; opcionalmente checks por carro ou por pista × carro e um por
  transmissão. **12** (mínimo) · **37** (padrão; 35 sem transmissão) · **69** (máximo).
- **Metas (7):**

  | Meta | Como completar |
  |---|---|
  | `win_all_courses` (padrão) | Vencer todas as pistas base |
  | `win_count` | Vencer N variantes diferentes |
  | `trophy_hunt` | Juntar X% das Trophy Pieces espalhadas pelo multiworld |
  | `grand_slam` | Vencer todas as variantes, incluindo as Reverse |
  | `podium` | Chegar ao Top 3 em N variantes diferentes |
  | `final_boss` | Vencer N outras variantes e depois o Expert Reverse no câmbio manual |
  | `check_percentage` | Completar X% dos seus checks |

- **No jogo:** o Reverse (opção "Course direction" do próprio jogo) fica
  bloqueado até você ter um item de Reverse; depois do mapeamento da memória,
  pistas, carros e transmissões bloqueados são pulados na seleção. Uma
  notificação aparece quando algo é desbloqueado (🔓) ou enviado a outro jogador (📦).

### Status do projeto

| Item | Status |
|---|---|
| APWorld (itens, locais, regras, opções, 7 metas, testes) | ✅ validado com stubs em 2.016 combinações de opções; falta rodar a suíte oficial do Archipelago |
| Cliente AP (conexão, DataPackage, itens, checks, metas, dicas, reconexão, fila offline) | ✅ testado com servidor simulado |
| Integração com o motor (memória + ponteiro da RAM pela mensagem `ready`, opções da sessão pelo `start`) | ✅ testada com motor simulado no formato real de mensagens do jogo; ⏳ ainda não rodou com o jogo real |
| Trava do Reverse (menus + opção do motor) | ✅ implementada e testada (simulação) |
| Scanner, travas e detecção automática de corrida | ✅ testados em memória compartilhada simulada |
| **Mapa de memória (`addresses.json`)** | ⏳ **pendente** — descubra com o scanner ([guia](docs/memory-mapping.md)) |
| Checks de voltas e ultrapassagens | 💡 planejado (depende do mapa de memória) |
| DeathLink | 💡 ideia futura |

Enquanto o mapa de memória não existir, use a aba **Manual** do painel para
registrar corridas (sistema de honra) — todo o resto funciona normalmente.

> ℹ️ A interface do cliente, as mensagens e a documentação em `docs/` estão em inglês.

### Começando (desenvolvimento)

Pré-requisitos: **Node.js 20+**, **Git**, **Python 3.12+** e o
[Archipelago 0.6.x](https://github.com/ArchipelagoMW/Archipelago/releases).

```bash
# 1. Cliente
cd client
npm install
npm run fetch-game     # baixa o jogo web (sem ROM) para client/game
npm start              # abre o ScudRaceAP

# 2. APWorld (na raiz do repositório)
python tools/check_names.py      # garante nomes idênticos Python × JS
python tools/build_apworld.py    # gera dist/scudrace.apworld
```

Instale o `.apworld` com duplo clique (ou copie para `Archipelago/custom_worlds`),
gere o template do YAML no Launcher (*Generate Template Options*) ou use
`examples/Scud Race Plus.yaml`.

#### Gerar o .exe

```bash
cd client
npm run dist           # client/dist/ScudRaceAP-<versão>-portable.exe e -setup.exe
```

O workflow `.github/workflows/build.yml` faz isso automaticamente no GitHub
Actions; ao criar uma tag `v*`, ele publica o `.apworld` e os `.exe` na Release.

#### Rodar os testes oficiais do APWorld

Copie `apworld/scudrace` para `worlds/scudrace` num clone do Archipelago e rode:

```bash
python -m pytest worlds/scudrace/test
```

### Jogando

1. Abra o `ScudRaceAP.exe` e escolha seu `scudplus.zip` na página do jogo
   (fica salvo só no seu PC).
2. Pressione **F9**, informe servidor, slot e senha e clique em **Connect** —
   antes de iniciar uma sessão de Single Player.
3. Jogue! Os desbloqueios aparecem no topo da tela.

Variáveis de ambiente úteis: `SCUDAP_PORT` (porta do servidor local, padrão
47811) e `SCUDAP_UNSAFE_WEBGPU=1` (para GPUs fora da lista do Chromium).

### Contribuindo com o mapa de memória

Siga o [guia](docs/memory-mapping.md), exporte o `addresses.json` pela aba
**Memory** e abra um Pull Request substituindo `client/src/overlay/addresses.json`.
Informe o `gameRef` (commit do jogo) usado.

### Licenças

Código deste repositório: MIT (`LICENSE`). O jogo web embutido no `.exe` é
Apache-2.0 e mantém seus arquivos `LICENSE`/`NOTICE` — veja
`THIRD_PARTY_NOTICES.md`.
