# House BOQ

A local app that turns a house's drawings into a priced bill of quantities, by building stage, in English and Sinhala.

- **Drawings in.** Upload the architect's and structural PDFs or photos. Claude Code reads them in the background and proposes the quantities.
- **You review.** Every proposed figure shows the sheet it came from and how sure the reader was. Nothing is used until you accept it.
- **No drawings?** Type the floors, sizes and quantities yourself, or start from rough figures worked out from the floor areas.
- **Boundary walls too.** A wall project takes the length, rubble base, block height, columns and openings, and prices the rubble, blocks, concrete, steel and labour.
- **Chat to change it.** The ✦ Assistant panel takes plain requests and short commands (`/draft`, `/parapet`, `/prices`, `/check` …) with PDFs, photos or pasted screenshots attached. Claude Code makes the edits in the background through the app's own tools; you see every change before it is used.
- **Worksheets out.** Price the building with your own material prices and a contractor's rate card. Keep several versions, print them as PDF, and log payments against them.

Built for houses of one to four floors and for Sri Lankan site practice: feet and inches, cubes and cft, 50 kg cement bags, steel in 6 m or 12 m bars.

![Worksheet overview](docs/screenshots/10-overview.png)

## Quick start

You need Node 22.13 or newer and pnpm. Reading drawings also needs [Claude Code](https://claude.com/claude-code) installed and signed in; everything else works without it.

**On a Mac, double-click `House BOQ.command`** in this folder. A Terminal window opens, the app installs and builds itself the first time, and your browser opens at http://127.0.0.1:4870. Keep the window open while you work; close it (or press Control-C) to stop the app. Double-clicking again while it is running only opens the browser.

Or from a terminal:

```bash
pnpm install
```

```bash
pnpm build
```

```bash
pnpm start
```

Then open http://127.0.0.1:4870.

Create a profile (tick "Add the sample house" to get a finished example), and follow the [user guide](docs/USER-GUIDE.md).

For development, `pnpm dev` runs the server on port 4870 and the web app with hot reload on http://127.0.0.1:5174.

## How it fits together

```mermaid
flowchart TD
  subgraph measure ["1 · Measure"]
    drawings["Drawings<br/><small>PDF or photos</small>"] --> agent["Plan reader<br/><small>Claude Code, headless</small>"]
    agent --> proposal["Proposal<br/><small>each value with source and confidence</small>"]
    proposal --> review{"You review"}
    typed["Typed measurements<br/><small>or rough figures from floor areas</small>"]
    wall["Boundary wall sizes"]
  end

  review -- accepted values --> building
  typed --> building
  wall --> building
  building["Building<br/><small>floors · element types · quantities per stage</small>"]

  subgraph price ["2 · Price"]
    standard["Standard master data<br/><small>kept in Admin</small>"] -- "new profiles · Update prices · Replace all" --> master["Profile master data<br/><small>prices · rate cards · wall units · mixes</small>"]
  end

  building --> worksheet
  master -- "copied when the worksheet is made" --> worksheet
  worksheet["Worksheet<br/><small>a priced copy; later price changes do not move it</small>"]

  subgraph out ["3 · Use"]
    tables["Stage tables<br/>and work costs"]
    pdf["PDF report<br/>and CSV"]
    pay["Payment log"]
  end
  worksheet --> tables & pdf & pay

  chat["✦ Assistant<br/><small>plain requests and /commands, with PDFs and screenshots</small>"]
  chat -. "changes you choose to use" .-> building
  chat -. "changes you choose to use" .-> worksheet
```

**⚙ Admin** keeps the standard master data that new profiles start from, pushes its prices to existing profiles (with a comparison first and undo after), and can lock profiles' master data behind an optional PIN. See the [user guide](docs/USER-GUIDE.md#8-admin).

| Part | What it is |
|---|---|
| `packages/engine` | The calculation: element sizes to concrete and steel, measured quantities to materials and labour, rows to totals |
| `apps/server` | A local server that stores data in SQLite, renders PDF pages to images and runs the agent |
| `apps/web` | The React screens |
| `agent/` | The instructions the plan-reading agent and the chat assistant follow, and the assistant's skills (`agent/skills`) |

More in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). What is in and out of scope is in [docs/USE-CASES.md](docs/USE-CASES.md).

## The assistant

Press **✦ Assistant** on a worksheet or a building and ask in plain words, or start with a command. Attach a supplier's quotation, a contractor's rate list, a drawing or a screenshot. Claude Code works on a copy in the background, using only the app's own tools, and the answer comes back as a list of changes with the total before and after. Nothing changes until you press **Use these changes**, and nothing is saved until you press **Save**.

![The assistant updating prices from an attached quotation](docs/screenshots/29-assistant.png)

A new project can start from a description: type it under **Describe it**, and the assistant drafts the building.

![A two-storey house drafted from a description](docs/screenshots/31-assistant-draft.png)

| Command | What it does |
|---|---|
| `/draft` · `/wall` | First draft of a house, or the sizes of a boundary wall, from a description |
| `/parapet` · `/add` | A parapet wall; extra work such as a room, a car porch or a gate |
| `/takeoff` | Measure from attached drawings or the project's drawings |
| `/prices` · `/rates` | New material prices or labour rates from a quotation or screenshot |
| `/check` · `/ask` | Review the estimate, or ask a question; nothing is changed |

It keeps to the estimate: it declines anything else, cannot run commands or reach the internet, treats attached files as information rather than instructions, and asks for confirmation before a price moves more than five times. See [the user guide](docs/USER-GUIDE.md#10-the-assistant) and [how it works](docs/ARCHITECTURE.md#4-the-assistant).

## Commands

| Command | Does |
|---|---|
| `pnpm dev` | Server and web app in watch mode |
| `pnpm build` | Builds the web app into `apps/web/dist` |
| `pnpm start` | Serves the API and the built web app on port 4870 |
| `./House\ BOQ.command` | The same from one file: installs and builds when needed, starts the server, opens the browser |
| `pnpm test` | Engine tests (including the check against the original estimate and the assistant's tools) and the server's chat tests |
| `pnpm typecheck` | TypeScript check of all three packages |
| `pnpm screenshots` | Retakes the screenshots in `docs/screenshots` (the app must be running). For the assistant shots, start the app with `BOQ_CLAUDE_BIN=scripts/demo-claude.mjs` and set `ASSISTANT_SHOTS=1`: a scripted stand-in makes the tool calls, so nothing is spent |

## Settings

| Variable | Default | Meaning |
|---|---|---|
| `PORT` | `4870` | Port of the local server |
| `BOQ_DATA_DIR` | your user data folder (see below) | Where the database and uploaded drawings are kept |
| `BOQ_CLAUDE_BIN` | `claude` | Path to the Claude Code program |
| `BOQ_AGENT_MODEL` | Claude Code's default | Model for the plan reader |
| `BOQ_CHAT_MODEL` | `BOQ_AGENT_MODEL` | Model for the chat assistant |
| `BOQ_AGENT_BUDGET_USD` | none | Spending cap for one reading or one chat answer, where Claude Code enforces one |
| `BOQ_RESET_ADMIN_PIN` | unset | `1` removes a forgotten admin PIN at start-up |

## Your data

Everything is kept in one folder outside this repository, so nothing you enter can be committed by mistake: one SQLite file (`boq.db`) and the uploaded drawings.

| System | Folder |
|---|---|
| macOS | `~/Library/Application Support/House BOQ` |
| Windows | `%APPDATA%\House BOQ` |
| Linux | `$XDG_DATA_HOME/house-boq` (usually `~/.local/share/house-boq`) |

Set `BOQ_DATA_DIR` to keep it somewhere else. Versions before 0.2 kept it in `data/` inside the repository; the server moves that folder to the new place the first time it starts. The server prints the folder it uses, and `GET /api/health` reports it.

To back up or move a profile without its drawings, use **Export** on the Profiles page.

Drawings leave this computer only when you press **Read the drawings**; the page images are then sent to Claude through your Claude Code login.

## Accuracy

The figures are estimates. Quantities read from drawings should be checked against the sheets (the review screen links each one to its page), and the default prices and rates are rough 2026 market figures that you should replace with your own in Master data. The rough-figure helper for houses without drawings uses ratios from one typical brick house.

## License

[MIT](LICENSE)
