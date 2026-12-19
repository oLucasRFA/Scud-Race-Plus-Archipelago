<a name="top"></a>

<img src="readme/divider.svg" width="100%" alt>

<h1 align="center">Scud Race Plus × Archipelago</h1>

<p align="center">
  <b><a href="#english">🇺🇸 English</a></b> &nbsp;·&nbsp; <b><a href="#portugues">🇧🇷 Português (Brasil)</a></b>
</p>

---

<a name="english"></a>

## 🇺🇸 English

Integration of **Scud Race Plus** (Sega Model 3, 1997) with
[Archipelago Multiworld](https://archipelago.gg), using the mobile-touch-layout fork of the web recompilation
[oLucasRFA/scudrace-plus-web](https://github.com/oLucasRFA/scudrace-plus-web)
(commit 8c0e87b) embedded in a desktop executable (Electron/Chromium).

<p align="center">
  <a href="#en-whats-in-here">What's in here</a> ·
  <a href="#en-how-it-works">How it works</a> ·
  <a href="#en-status">Status</a> ·
  <a href="#en-getting-started">Getting started</a> ·
  <a href="#en-playing">Playing</a> ·
  <a href="#en-contributing">Contributing</a> ·
  <a href="#en-licenses">Licenses</a>
</p>

> [!WARNING]
> **No ROM is included.** Every player needs their own dump of the MAME
> `scudplus` set (one non-merged ZIP). Scud Race is a Sega trademark; this is an
> unofficial fan project.

<a name="en-whats-in-here"></a>

### What's in here

| Part | Folder | Purpose |
|---|---|---|
| **APWorld** | `apworld/scudrace/` | Generation logic: items, locations, rules, YAML options |
| **Desktop client** | `client/` | `ScudRaceAP.exe`: web game + AP connection + locks + notifications |
| **Tools** | `tools/` | Build the `.apworld`, check Python × JS names |
| **Docs** | `docs/` | [Architecture](docs/architecture.md), [source analysis](docs/source-analysis.md), [memory mapping guide](docs/memory-mapping.md) |

<a name="en-how-it-works"></a>

### How the randomizer works

- **Start:** 1 random course + 1 random GT car + 1 transmission (Automatic by
  default). Transmission randomization is optional (`randomize_transmission`).
- **Scud Coins:** part of the filler; spend them in the client (Items tab) to
  reveal where your next missing progression item is.
- **In game:** Reverse (the game's "Course direction" option) stays locked until
  you own a Reverse item. Locked courses, cars and
  transmissions are skipped on the selection screen. A notification appears when
  something is unlocked (🔓) or sent to another player (📦).

<details>
<summary><b>Items</b></summary>
<br>

- **Courses:** `Course: Medium`…
- **Reverse mode:** `Reverse Courses` or `Reverse: <course>`
- **GT cars:** `Car: McLaren F1 GTR`…
- **Super Beginner hidden vehicles:** `Hidden Vehicle: Cat`, `Tank`, `AM2 Bus`, `Rocket Car`
- **Transmissions:** `Transmission: Automatic`, `Transmission: Manual`

</details>

<details>
<summary><b>Checks</b> — 12 (minimum) · 37 (default) · 69 (maximum)</summary>
<br>

For each course variant → *Finish the Race*, *Top 3*, *1st Place*; optionally
per-car or per-course × car checks and one check per transmission.

**12** (minimum) · **37** (default; 35 with transmission off) · **69** (maximum).

</details>

<details>
<summary><b>Goals (7)</b></summary>
<br>

| Goal | How to complete it |
|---|---|
| `win_all_courses` (default) | Win every base course |
| `win_count` | Win N different variants |
| `trophy_hunt` | Collect X% of the Trophy Pieces shuffled across the multiworld |
| `grand_slam` | Win every variant, Reverse included |
| `podium` | Finish Top 3 on N different variants |
| `final_boss` | Win N other variants, then win Expert Reverse with the Manual transmission |
| `check_percentage` | Complete X% of your own checks |

</details>

<a name="en-status"></a>

### Project status

| Item | Status |
|---|---|
| APWorld (items, locations, rules, options, 7 goals, tests) | ✅ validated with stubs on 2,016 option combinations; the official Archipelago 0.6.4 test suite runs in CI on every push (`apworld-tests` job) |
| AP client (connection, DataPackage, items, checks, goals, hints, reconnection, offline queue) | ✅ tested against a simulated server |
| Engine integration (memory, RAM pointer, session options from `start`) | ✅ checked with the real game in a headless run: the RAM pointer only becomes valid after the engine's `main()` (the client re-reads it every field), RAM is in guest byte order, the game's own text is visible in it; ⏳ not yet checked on a real screen |
| Reverse lock (menus + engine option) | ✅ implemented and tested (simulated) |
| Scanner, guards, automatic race detection | ✅ tested on simulated shared memory |
| **Memory map (`addresses.json`)** | [Bundled single-player map](docs/memory-mapping.md) for the pinned game build |
| Lap and overtaking checks | Completed laps and estimated passes from position gains |
| DeathLink | 💡 future idea |

> [!NOTE]
> **F9 → Connection** shows live race checks. Compatible saved maps override the bundled map.
> Use **Manual** if you need to report a race by hand.

<a name="en-getting-started"></a>

### Getting started (development)

Requirements: **Node.js 20+**, **Git**, **Python 3.12+** and
[Archipelago 0.6.x](https://github.com/ArchipelagoMW/Archipelago/releases).

```bash
# 1. Client
cd client
npm install
npm run fetch-game     # downloads the web game (no ROM) into client/game
npm test               # rules and finder tests (no game needed)
npm start              # opens ScudRaceAP

# 2. APWorld (from the repository root)
python tools/check_names.py      # ensures identical Python × JS names
python tools/build_apworld.py    # builds dist/scudrace.apworld
```

Install the `.apworld` by double-clicking it (or copy it to
`Archipelago/custom_worlds`), generate the YAML template in the Launcher
(*Generate Template Options*) or use `examples/Scud Race Plus.yaml`.

<details>
<summary><b>Building the .exe</b></summary>
<br>

```bash
cd client
npm run dist           # client/dist/ScudRaceAP-<version>-portable.exe and -setup.exe
```

The `.github/workflows/build.yml` workflow does this automatically on GitHub
Actions; when you push a `v*` tag, it publishes the `.apworld` and the `.exe`
files to a Release.

</details>

<details>
<summary><b>Running the official APWorld tests</b></summary>
<br>

Copy `apworld/scudrace` to `worlds/scudrace` in an Archipelago clone and run:

```bash
python -m pytest worlds/scudrace/test
```

The CI already runs them on every push (`apworld-tests` job).

</details>

<a name="en-playing"></a>

### Playing

1. Open `ScudRaceAP.exe` and choose your `scudplus.zip` on the game page
   (it is stored only on your PC).
2. Press **F9**, enter the server, slot and password, then click **Connect**
   — before starting a Single Player session.
3. Play! Unlocks show up at the top of the screen.

<details>
<summary><b>Useful environment variables</b></summary>
<br>

| Variable | Purpose |
|---|---|
| `SCUDAP_PORT` | Local server port (default 47811) |
| `SCUDAP_UNSAFE_WEBGPU=1` | For GPUs outside Chromium's allowlist |

</details>

<a name="en-contributing"></a>

### Contributing the memory map

Follow the [guide](docs/memory-mapping.md): the **Guided finder** (F9 → Memory) finds
each field from a few captures of the game in known states (no manual scanning),
then export `addresses.json` from the **Memory** tab and open a Pull Request
replacing `client/src/overlay/addresses.json`. Include the `gameRef` (game commit) used.

<a name="en-licenses"></a>

### Licenses

This repository's code: MIT ([`LICENSE`](LICENSE)). The web game bundled in the
`.exe` is Apache-2.0 and keeps its `LICENSE`/`NOTICE` files — see
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

<p align="right"><a href="#top">↑ Back to top</a></p>

---

<a name="portugues"></a>

## 🇧🇷 Português (Brasil)

Integração do **Scud Race Plus** (Sega Model 3, 1997) com o
[Archipelago Multiworld](https://archipelago.gg), usando a fork mobile-touch-layout da recompilação web
[oLucasRFA/scudrace-plus-web](https://github.com/oLucasRFA/scudrace-plus-web)
(commit 8c0e87b) embutida num executável desktop (Electron/Chromium).

<p align="center">
  <a href="#pt-o-que-tem-aqui">O que tem aqui</a> ·
  <a href="#pt-como-funciona">Como funciona</a> ·
  <a href="#pt-status">Status</a> ·
  <a href="#pt-comecando">Começando</a> ·
  <a href="#pt-jogando">Jogando</a> ·
  <a href="#pt-contribuindo">Contribuindo</a> ·
  <a href="#pt-licencas">Licenças</a>
</p>

> [!WARNING]
> **Nenhuma ROM é incluída.** Cada jogador precisa do próprio dump do conjunto
> MAME `scudplus` (um ZIP não-mesclado). Scud Race é marca da Sega; este é um
> projeto de fãs não oficial.

<a name="pt-o-que-tem-aqui"></a>

### O que tem aqui

| Parte | Pasta | Função |
|---|---|---|
| **APWorld** | `apworld/scudrace/` | Lógica de geração: itens, locais, regras, opções do YAML |
| **Cliente desktop** | `client/` | `ScudRaceAP.exe`: jogo web + conexão AP + travas + notificações |
| **Ferramentas** | `tools/` | Empacotar o `.apworld`, checar nomes Python × JS |
| **Docs** | `docs/` | [Arquitetura](docs/architecture.md), [análise do código-fonte](docs/source-analysis.md) e [guia de mapeamento de memória](docs/memory-mapping.md) (em inglês) |

<a name="pt-como-funciona"></a>

### Como o randomizer funciona

- **Início:** 1 pista + 1 carro GT aleatórios + 1 transmissão (automática por
  padrão). A randomização da transmissão é opcional (`randomize_transmission`).
- **Scud Coins:** parte do filler; gaste-as no cliente (aba Items) para
  descobrir onde está o seu próximo item de progressão.
- **No jogo:** o Reverse (opção "Course direction" do próprio jogo) fica
  bloqueado até você ter um item de Reverse. As pistas, carros e transmissões bloqueados são pulados na seleção. Uma
  notificação aparece quando algo é desbloqueado (🔓) ou enviado a outro jogador (📦).

<details>
<summary><b>Itens</b></summary>
<br>

- **Pistas:** `Course: Medium`…
- **Modo invertido:** `Reverse Courses` ou `Reverse: <pista>`
- **Carros GT:** `Car: McLaren F1 GTR`…
- **Veículos secretos do Super Beginner:** `Hidden Vehicle: Cat`, `Tank`, `AM2 Bus`, `Rocket Car`
- **Transmissões:** `Transmission: Automatic`, `Transmission: Manual`

</details>

<details>
<summary><b>Checks</b> — 12 (mínimo) · 37 (padrão) · 69 (máximo)</summary>
<br>

Para cada variante de pista → *Finish the Race*, *Top 3*, *1st Place*;
opcionalmente checks por carro ou por pista × carro e um por transmissão.

**12** (mínimo) · **37** (padrão; 35 sem transmissão) · **69** (máximo).

</details>

<details>
<summary><b>Metas (7)</b></summary>
<br>

| Meta | Como completar |
|---|---|
| `win_all_courses` (padrão) | Vencer todas as pistas base |
| `win_count` | Vencer N variantes diferentes |
| `trophy_hunt` | Juntar X% das Trophy Pieces espalhadas pelo multiworld |
| `grand_slam` | Vencer todas as variantes, incluindo as Reverse |
| `podium` | Chegar ao Top 3 em N variantes diferentes |
| `final_boss` | Vencer N outras variantes e depois o Expert Reverse no câmbio manual |
| `check_percentage` | Completar X% dos seus checks |

</details>

<a name="pt-status"></a>

### Status do projeto

| Item | Status |
|---|---|
| APWorld (itens, locais, regras, opções, 7 metas, testes) | ✅ validado com stubs em 2.016 combinações de opções; a suíte oficial do Archipelago 0.6.4 roda no CI a cada push (job `apworld-tests`) |
| Cliente AP (conexão, DataPackage, itens, checks, metas, dicas, reconexão, fila offline) | ✅ testado com servidor simulado |
| Integração com o motor (memória, ponteiro da RAM, opções da sessão pelo `start`) | ✅ conferida com o jogo real em execução sem tela: o ponteiro da RAM só é válido depois do `main()` do motor (o cliente o relê a cada campo), a RAM está na ordem de bytes do jogo e os textos do próprio jogo aparecem nela; ⏳ ainda não conferida numa tela real |
| Trava do Reverse (menus + opção do motor) | ✅ implementada e testada (simulação) |
| Scanner, travas e detecção automática de corrida | ✅ testados em memória compartilhada simulada |
| **Mapa de memória (`addresses.json`)** | [Mapa incluído para um jogador](docs/memory-mapping.md) na versão do jogo usada pelo cliente |
| Checks de voltas e ultrapassagens | Voltas completas e ultrapassagens estimadas por ganhos de posição |
| DeathLink | 💡 ideia futura |

> [!NOTE]
> **F9 → Connection** mostra os checks durante a corrida. Mapas salvos compatíveis têm prioridade sobre o mapa incluído.
> Use **Manual** se precisar registrar uma corrida à mão.
>
> A interface do cliente, as mensagens e a documentação em `docs/` estão em inglês.

<a name="pt-comecando"></a>

### Começando (desenvolvimento)

Pré-requisitos: **Node.js 20+**, **Git**, **Python 3.12+** e o
[Archipelago 0.6.x](https://github.com/ArchipelagoMW/Archipelago/releases).

```bash
# 1. Cliente
cd client
npm install
npm run fetch-game     # baixa o jogo web (sem ROM) para client/game
npm test               # testes das regras e do finder (sem o jogo)
npm start              # abre o ScudRaceAP

# 2. APWorld (na raiz do repositório)
python tools/check_names.py      # garante nomes idênticos Python × JS
python tools/build_apworld.py    # gera dist/scudrace.apworld
```

Instale o `.apworld` com duplo clique (ou copie para `Archipelago/custom_worlds`),
gere o template do YAML no Launcher (*Generate Template Options*) ou use
`examples/Scud Race Plus.yaml`.

<details>
<summary><b>Gerar o .exe</b></summary>
<br>

```bash
cd client
npm run dist           # client/dist/ScudRaceAP-<versão>-portable.exe e -setup.exe
```

O workflow `.github/workflows/build.yml` faz isso automaticamente no GitHub
Actions; ao criar uma tag `v*`, ele publica o `.apworld` e os `.exe` na Release.

</details>

<details>
<summary><b>Rodar os testes oficiais do APWorld</b></summary>
<br>

Copie `apworld/scudrace` para `worlds/scudrace` num clone do Archipelago e rode:

```bash
python -m pytest worlds/scudrace/test
```

O CI já roda esses testes a cada push (job `apworld-tests`).

</details>

<a name="pt-jogando"></a>

### Jogando

1. Abra o `ScudRaceAP.exe` e escolha seu `scudplus.zip` na página do jogo
   (fica salvo só no seu PC).
2. Pressione **F9**, informe servidor, slot e senha e clique em **Connect** —
   antes de iniciar uma sessão de Single Player.
3. Jogue! Os desbloqueios aparecem no topo da tela.

<details>
<summary><b>Variáveis de ambiente úteis</b></summary>
<br>

| Variável | Função |
|---|---|
| `SCUDAP_PORT` | Porta do servidor local (padrão 47811) |
| `SCUDAP_UNSAFE_WEBGPU=1` | Para GPUs fora da lista do Chromium |

</details>

<a name="pt-contribuindo"></a>

### Contribuindo com o mapa de memória

Siga o [guia](docs/memory-mapping.md): o **Guided finder** (F9 → Memory) acha cada
campo a partir de algumas capturas do jogo em estados conhecidos (sem varredura
manual); depois exporte o `addresses.json` pela aba **Memory** e abra um Pull
Request substituindo `client/src/overlay/addresses.json`. Informe o `gameRef`
(commit do jogo) usado.

<a name="pt-licencas"></a>

### Licenças

Código deste repositório: MIT ([`LICENSE`](LICENSE)). O jogo web embutido no
`.exe` é Apache-2.0 e mantém seus arquivos `LICENSE`/`NOTICE` — veja
[`THIRD_PARTY_NOTICES.md`](THIRD_PARTY_NOTICES.md).

<p align="right"><a href="#top">↑ Voltar ao topo</a></p>
