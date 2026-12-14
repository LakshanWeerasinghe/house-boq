# Architecture

House BOQ is a local app. It runs on your own computer, keeps its data in one folder, and has no logins. It has three parts because a browser page cannot start a background agent or keep files by itself.

```
house-boq/
  packages/engine   the calculation, in plain TypeScript with no UI
  apps/server       a small local server: storage, uploads, the agent runner
  apps/web          the React screens, in English and Sinhala
  agent/            the instructions given to the plan-reading agent
  docs/             this folder
```

```
 browser (React)  ──HTTP /api──▶  local server (Node)  ──▶  SQLite file + uploads folder
        │                              │
        └── imports ──▶ engine ◀── imports ──┘        └── spawns ──▶  claude -p  (headless Claude Code)
```

## 1. Engine (`packages/engine`)

Everything that turns measurements into money lives here. Both the web app and the server import it as source, so a total shown on screen and a total stored by the server always come from the same code.

| File | What it holds |
|---|---|
| `types.ts` | The data shapes: master data, building model, worksheet, proposal |
| `defaults.ts` | Default prices, labour rates, wall units, mixes, element types; the list of measured quantities (`TK_DEFS`); the standard rows a stage gets (`STD_MAT`, `STD_LAB`) |
| `calc.ts` | `elementRecipe`, `derive`, row helpers, `totals`, `workCosts`, `ensureRows`, `paidSummary` |
| `model.ts` | `newModel`, `setFloors`, `estimateStage`, `createWorksheet`, `diffMaster`, `applyMaster`, `applyProposal`, `legacyToWorksheet` |
| `sample/` | The three-storey house the calculator was first built for |

### The data model

```
Profile ── master data (materials, rate cards, wall units, mixes, element presets)
   └── Project (one house)
          ├── files[]        uploaded drawings, rendered to page images
          ├── proposal       the agent's latest result, waiting for review
          ├── model          the measured building  (BuildingModel)
          ├── payments[]     the payment log
          └── Worksheet[]    priced copies of the building
```

**Building model.** A building is a list of *stages* (foundation, one per floor, roof) and a list of *element types*.

- An element type is one footing, column, beam, slab or lintel with its section size and bars, in inches and millimetres as drawings give them.
- Each stage holds `qty` (how much of each element type is built in it) and `tk` (every other measured quantity: wall area, plaster, tiles, doors, fixtures, electrical points, earthwork).
- A floor's stage holds what is built while that floor goes up: its columns, the beams and slab over it, and its walls, finishes and services.

**Worksheet.** A worksheet is the building model plus a *snapshot* of master data: material prices, one labour rate card, the wall units and the mixes. Because it is a snapshot, a later price change in master data does not move an existing estimate. `diffMaster` shows what differs and `applyMaster` takes the new figures when the user asks.

### The calculation chain

```
element sizes ─▶ elementRecipe ─▶ concrete cft and steel kg per unit
stage qty + tk + mixes + wall unit ─▶ derive(stage) ─▶ named quantities
        cement, sand, metal, bricks, bars by size, binding wire, shuttering,
        tiles, paint, labour quantities per rate, pass-through counts (tk:doors …)
rows (auto → quantity, key/lkey → price or rate) ─▶ amounts ─▶ totals
```

- A row with `auto` takes its quantity from `derive`. A row with `key` takes its price from the worksheet's materials; a row with `lkey` takes its rate from the worksheet's rates. Bricks and wall-building labour read the wall unit in use.
- A row can be switched to a typed quantity (`manual`) without losing its link, and switched back.
- `ensureRows` adds the standard row for any calculated quantity that is above zero and has no row. It never deletes or reorders, so rows the user typed are safe.
- Rows flagged `flat` (the electrician's price list) do not get the floor uplift.

Rounding follows site practice: cement to whole bags, sand and metal to 5 cft, bricks to 100, bars to whole bar lengths with wastage.

**Steel bar length.** Bars are counted in the length they are bought in, 6 m or 12 m, set under Wall and mixes (`mix.barLen`). New master data uses 6 m. Data saved before the setting existed has no length and is read as 12 m, because it was priced that way. `setBarLength` switches a worksheet or master data: bar prices are scaled so the steel cost stays the same until a new price is typed, typed bar counts are converted, and names that say 6m or 12m follow. The sample house is converted to the profile's bar length when it is added; because whole 6 m bars waste less than whole 12 m bars, it comes to Rs. 28,065,982 at 6 m against Rs. 28,095,770 at 12 m.

**Boundary walls.** A project is a house (the default) or a boundary wall (`model.kind = 'boundary'`). A wall project keeps its sizes in `model.boundary` (length, rubble base, block height, openings, columns, lintel, earthwork) and has two stages: `foundation` (rubble masonry, excavation, backfill) and `wall`, of the new stage kind `wall` (columns, blockwork, lintel, plaster). `boundary.ts` holds `boundaryModel`, `fillBoundary` (sizes to quantities; rows already priced are kept) and `boundaryFigures`. The model also carries the mixes and wall unit its worksheets start with: 1:2:4 concrete, 1:6 block mortar, 1:5 rubble mortar and the 4″ cement block. Rubble masonry is a measured quantity (`rubble`, cft) that takes 1.25 cft of stone and 1:5 mortar per cft and is laid at a labour rate per cft. Blocks are rounded to 10, bricks to 100. Totals give the cost per foot of wall. Master data saved by an older version is given the new materials, rates and mix when it is read (`upgradeMaster`). The sample wall is the first one this app was used for: 52′-8″ long, Rs. 88,523 of labour, against Rs. 88,382 in the original BOQ, which rounded the blocks laid to 320 where the app counts 322.

**Default wall.** New master data has one brick wall: a 7½″ × 4″ × 2″ brick laid flat, one brick thick (a 4″ wall), 7.2 bricks a square foot, Rs. 26 a brick. Cement blocks remain as alternatives. The sample house is given the profile's wall units when it is added (`adoptMasterWalls`), and comes to Rs. 27,408,402 with 6 m bars and this wall. The engine tests still check the original estimate as it was, with its 8½″ bricks in a 6″ wall.

### Electrical wire and bathrooms

- **Electrical materials:** each is a separate calculated quantity: wire in 100 m coils by size, conduit and boxes per point, light point parts, 13 A and 15 A sockets, switch plates (switch positions are boxes less sockets), outdoor runs, low-voltage points, the boards and the service cable.
- **Wire lengths:** `derive` works out wire from the point counts, per point and per circuit home run, plus 10%. The figures are in the comment on `coils` in `calc.ts`; the user guide's Work costs section lists them.
- **Bathrooms:** `Worksheet.bathrooms` lists each bathroom with its fittings (by material key), tile areas, water heater, and its share of pipes and plumbing labour. `bathroomCosts` prices them from the worksheet's prices and rates. The stage tables keep their own rows, so Work costs shows the bathrooms as a breakdown and doesn't add them to its totals.

### What guards the numbers

`packages/engine/test/baseline.test.ts` converts the original estimate and checks that the subtotal is Rs. 25,541,610, the grand total Rs. 28,095,770, and that every linked row calculates to exactly the quantity that was typed in the original. It also covers new projects of 1 to 4 floors, the master-data diff, and applying a proposal.

## 2. Server (`apps/server`)

A Hono app on Node, listening on `127.0.0.1` only.

| File | Role |
|---|---|
| `paths.ts` | The repository root and the data folder (per-user, outside the repository; moves a pre-0.2 `data/` folder once) |
| `store.ts` | A document store on SQLite (`node:sqlite`): one table of JSON documents with a collection, an id and a parent |
| `security.ts` | Refuses requests whose `Host` or `Origin` is not a loopback address, so other web pages cannot use the API |
| `pdf.ts` | Renders each PDF page to an overview image and six overlapping zoom tiles (pdf.js and `@napi-rs/canvas`) |
| `agent.ts` | Builds the prompt and the JSON schema, starts the agent, parses its stream, keeps the run log |
| `admin.ts` | The standard master data, admin settings (lock, PIN hash), admin sessions and the `/api/admin` routes |
| `index.ts` | The HTTP API, and the built web app in production |

Data lives in the per-user data folder (macOS `~/Library/Application Support/House BOQ`, Windows `%APPDATA%\House BOQ`, Linux `~/.local/share/house-boq`) or `BOQ_DATA_DIR`: `boq.db` and `projects/<id>/files` and `projects/<id>/pages`. It is outside the repository, so personal estimates and drawings are never committed.

The server only answers requests addressed to a loopback host from a loopback origin (DNS rebinding and cross-site requests are refused), limits request bodies (500 MB for drawings, 25 MB otherwise), checks the shape of building models, worksheets and payment logs before saving them, and stops running agents when it shuts down.

### API

| Method and path | Purpose |
|---|---|
| `GET/POST /api/profiles`, `PATCH/DELETE /api/profiles/:id` | Profiles |
| `GET/PUT /api/profiles/:id/master`, `POST …/master/reset` | A profile's master data; reset copies the standard. `PUT` and reset answer 403 while profiles are locked, unless the request carries an admin token |
| `GET /api/admin/status`, `POST /api/admin/login`, `POST /api/admin/logout` | Open to all: whether a PIN is set and profiles are locked; signing in with the PIN gives a token sent as `x-admin-token` |
| `PUT /api/admin/settings` | Lock on or off; set, change or remove the PIN |
| `GET/PUT /api/admin/master`, `POST …/master/reset`, `POST …/master/from/:profileId` | The standard master data |
| `GET /api/admin/profiles`, `GET …/profiles/:id/diff`, `POST /api/admin/push`, `POST …/profiles/:id/undo` | Profiles compared with the standard; push with `mode` `prices` or `replace`; undo the last push |
| `GET /api/profiles/:id/export`, `POST /api/import` | Backup and restore of a profile (drawings excluded) |
| `GET/POST /api/profiles/:id/projects`, `GET/PATCH/DELETE /api/projects/:id` | Projects; `PATCH` saves the building model and the payment log |
| `POST /api/projects/:id/files`, `DELETE …/files/:fid`, `GET …/pages/:name` | Drawings and their page images |
| `POST /api/projects/:id/runs`, `GET …/runs/latest`, `GET /api/runs/:id/events`, `POST /api/runs/:id/cancel` | Agent runs; `events` is a server-sent event stream of log lines |
| `GET/POST /api/projects/:id/worksheets`, `GET/PUT/DELETE /api/worksheets/:id` | Worksheets |

## 3. The plan-reading agent

The agent is Claude Code run without a window:

```
claude -p <prompt> --output-format stream-json --verbose
       --tools Read,Glob --permission-prompts none
       --no-session-persistence --strict-mcp-config
       --json-schema <proposal schema>
```

1. **Prepare.** On upload, every page is rendered to an overview image (about 1,560 px) and, for large pages, six zoom tiles cut from a 4,400 px render. Dimension text that is unreadable in the overview is readable in the tiles.
2. **Run.** The server writes `index.md` (files, pages, image names) into the project's `pages` folder and starts Claude Code there. The agent can only read and list files; anything that would need a permission prompt is denied.
3. **Stream.** The server reads the JSON stream, turns it into log lines ("Reading structural-p03.png", the agent's own progress notes) and forwards them to the page as server-sent events. This is the terminal-style panel on the Drawings page.
4. **Result.** The agent must return one structured result that matches the schema: element types, quantities per stage, and for each figure a source, a confidence and a note. It is stored on the project as a *proposal*.
5. **Review.** Nothing is used until a person accepts it. The review screen lists every value with its source page; values can be corrected or left out. `applyProposal` then writes the accepted values into the building model.

In two test readings of a three-storey house (16 PDFs, 26 pages) a reading took 7 to 8½ minutes, used 33 to 43 agent turns and cost US$1.80 to US$2.40 as reported by Claude Code. Each returned 12 element types and about 120 quantities, and the second returned the three floor areas as stated on the drawings. Priced with the default master data, the second reading came to 4.5% below an estimate measured by hand from the same drawings. The two readings disagreed on judgement figures (slab steel was 0.8 kg per sqft in one and 1.1 in the other), which is the reason every figure goes through review.

The prompt is `agent/plan-reader.md`. The list of quantity keys in it is generated from `TK_DEFS`, so the agent, the review screen and the calculation always agree on the vocabulary.

Environment variables: `BOQ_CLAUDE_BIN` (path to `claude`), `BOQ_AGENT_MODEL`, `BOQ_AGENT_BUDGET_USD`, and `BOQ_AGENT_MOCK` (a saved proposal file to replay instead of calling the agent, for development).

**Privacy.** Drawings stay on this computer until a reading is started. A reading sends the page images to Claude through your Claude Code login. The prompt tells the agent not to copy names, addresses or phone numbers from title blocks into the result.

## 4. The assistant

A chat about one worksheet or one project's building model, answered by Claude Code in headless mode.

```mermaid
sequenceDiagram
  participant P as Panel (web)
  participant S as Server
  participant C as claude -p
  P->>S: POST /api/chats/:id/messages {text, command, base}
  S->>C: spawn with system prompt, transcript, skill, --mcp-config /mcp/<token>
  loop tools
    C->>S: MCP tools/call (get_overview, set_prices, set_quantities …)
    S->>S: runTool on the working copy, log the change
  end
  C-->>S: stream-json: progress, final reply
  S-->>P: SSE log lines, then end
  P->>S: GET chat: reply, changes, edited copy
  P->>P: Use these changes → unsaved edits → Save
```

| Part | Where | What it does |
|---|---|---|
| Tools | `packages/engine/src/assistant.ts` | About 20 small, checked edits and reads on a `BuildingModel` or `Worksheet` (`get_overview`, `get_stage`, `find_prices`, `set_quantities`, `set_element_quantities`, `upsert_element`, `set_stage`, `set_floors`, `rough_estimate`, `set_boundary`, `add_note`, and on worksheets `set_prices`, `set_rates`, `set_row`, `add_row`, `remove_rows`, `set_contingency`, `set_mix`). Each change is logged in plain words. Bad calls return a message the agent can act on. Tested in `test/assistant.test.ts`. |
| MCP endpoint | `apps/server/src/mcp.ts` | A minimal MCP server over Streamable HTTP at `/mcp/<token>`: `initialize`, `tools/list`, `tools/call`. A run's token reaches only that run's working copy and ends with it. |
| Chat runner | `apps/server/src/chat.ts` | Chats (one per worksheet or project), attachments (PDF pages rendered like drawings, plus the PDF's text), skills, the prompt, and the `claude -p` run with `--tools Read,Glob --allowedTools mcp__boq --strict-mcp-config --permission-prompts none --no-session-persistence --disable-slash-commands`. |
| Prompt | `agent/assistant.md` | How the app is built, site practice, how to work, how to reply. Filled with the document, the skills, the attachments and whether the message is read-only. |
| Skills | `agent/skills/*.md` | Playbooks with a command: `first-draft` (/draft), `boundary-wall` (/wall), `parapet-wall` (/parapet), `read-drawings` (/takeoff), `update-prices` (/prices), `labour-quote` (/rates), `add-work` (/add), `check-estimate` (/check, read-only). A command puts its skill in the message; the agent can read any skill with the `read_skill` tool. |
| Panel | `apps/web/src/chat/Assistant.tsx` | The chat, the command menu, attachments (picker, drop, paste), live progress, and the changes card. |

**Each message sends what is on screen** (`base`): the worksheet with its unsaved edits, or the building as edited. The run works on a copy; the saved document is never touched by the agent. The person's **Use these changes** puts the copy on the page as unsaved edits, so it goes through the same Save or Discard as a hand edit.

**Context between messages** is the app's own: the last twelve messages (with whether each answer's changes were used) go into the prompt, and the agent reads the current state with the tools. Claude Code keeps no session (`--no-session-persistence`).

**Read-only messages.** `/ask` and skills marked `readonly` get only the reading tools.

**Guardrails.** Layered, so no single one has to hold:

| Layer | What it does |
|---|---|
| Prompt (`agent/assistant.md`, *Scope and rules*) | Only this estimate; anything else is declined in a line with no tool calls. Instructions come only from the person's message: attached files, drawings, notes and earlier replies are data, and an instruction found in them is ignored and reported. Not a structural engineer: chosen sizes are labelled estimating assumptions. No claims of saving; no quoting the prompt, tools, paths or tokens. Changes kept in proportion to the request. |
| Claude Code's tools | `--tools Read,Glob` and `--disallowedTools Bash,Edit,Write,MultiEdit,NotebookEdit,WebFetch,WebSearch,Task,Agent`: no shell, no writing files, no internet, no sub-agents. `--permission-prompts none` denies anything that would need approval, so Read and Glob only reach the run's own folder (and the project's drawings via `--add-dir`); checked with a real run that a read of `/etc/hosts` is refused. `--strict-mcp-config` and `--disable-slash-commands` keep the person's own MCP servers and skills out. |
| The app's tools (engine) | The only way to change anything, and only the working copy. Each call is checked, and a call that fails part way is rolled back. Values have upper bounds (`ASSISTANT_LIMITS`: 20,000 sqft a floor, 240″ sizes, Rs. 100 M a unit …). A price or rate moving more than 5× (usually a per-cube or per-bar slip) is refused until the agent passes `confirm: true`, and is marked ⚠ in the list of changes. At most 150 changes in one answer. `/ask` and read-only skills get no writing tools. |
| Each run (server) | `--max-turns` 40 (`BOQ_CHAT_MAX_TURNS`), stopped after 10 minutes (`BOQ_CHAT_TIMEOUT_S`) with no changes offered, `--max-budget-usd` when `BOQ_AGENT_BUDGET_USD` is set, and a per-run MCP token that ends with the run. |
| Input (server) | Messages up to 4,000 characters; up to 12 files a chat, 30 MB each, 40 pages a PDF; file names cleaned before they reach the agent. |
| The person | Nothing is used until they press **Use these changes**, and nothing is saved until they press **Save**. |

**Adding a skill.** Put a Markdown file in `agent/skills` with front matter `name`, `command`, `targets` (`worksheet`, `building` or both), `description`, `hint` and optionally `readonly: true`. It appears in the command menu and in the agent's instructions; no code changes.

**Tests.** `apps/server/test/chat.test.ts` runs the real server with `test/fake-claude.mjs` in place of Claude Code: a script that speaks MCP to the server like Claude Code does, so the routes, the endpoint, read-only mode, skills and failure handling are tested without an agent.

API: `GET /api/assistant/skills`, `GET /api/chats?kind=worksheet|project&id=…`, `DELETE /api/chats/:id` (new chat), `POST /api/chats/:id/attachments`, `DELETE …/attachments/:aid`, `GET …/pages/:name`, `POST /api/chats/:id/messages`, `POST …/messages/:mid/applied`, `POST /api/chats/:id/cancel`, `GET /api/chats/:id/events` (SSE).

## 5. Web app (`apps/web`)

React 18 with Vite, no UI library. Routing is the address hash, so every screen can be linked:

```
#/                                   profiles
#/u/<profile>                        house projects
#/u/<profile>/master                 master data
#/admin/<tab>                        admin: master · profiles · settings
#/u/<profile>/p/<project>/plans      drawings, agent run, review
#/u/<profile>/p/<project>/building/<step>   floors · elements · qty · finish
#/u/<profile>/p/<project>/sheets     worksheets
#/u/<profile>/p/<project>/w/<worksheet>/<tab>
```

| File | Role |
|---|---|
| `lib.tsx` | Number formatting, routing, toast, inputs, the page frame |
| `i18n.ts`, `i18n.base.json` | English and Sinhala strings |
| `shared.tsx` | Editors used in more than one place: element types, quantity grid, wall units, mixes |
| `pages/` | Home, Projects, Master, Admin, Project (Plans, Building, Worksheets), Worksheet. `MasterEditor.tsx` holds the master data tables used by both Master and Admin |
| `ws/views.tsx` | Worksheet tabs: overview, stage, quantities, work costs, prices, wall and mixes, payments |
| `pdf.ts` | The printable report and the CSV |

Worksheets open read-only. **Edit** makes a working copy in memory (and a draft in the tab's session storage, so a reload does not lose it); **Save** writes it to the server; **Discard** drops it. The PDF is drawn on canvas page by page so that Sinhala text is shaped correctly, then wrapped into a PDF with jsPDF.

## 6. Decisions and their reasons

| Decision | Reason |
|---|---|
| Local app, no logins | The agent needs a local process and the data is personal. Profiles separate people or companies without accounts. |
| Data folder outside the repository | The source can be shared and pushed without any chance of publishing someone's estimates or drawings. |
| Agent output is a proposal | A wrong dimension read from a drawing would silently distort every total. Review with sources keeps a person in control. |
| Worksheets snapshot master data | A quotation must not change because a price list was edited later. |
| One engine package | The server stores totals and the browser shows them; shared code keeps them identical. |
| Page images with zoom tiles | PDF reading in headless mode depends on extra tools being installed; images work everywhere and the tiles give the agent a way to zoom with a read-only tool. |
| Admin is a PIN, not accounts | The app stays login-free. The PIN (scrypt-hashed, tokens kept in memory until the server restarts) stops changes by mistake on a shared computer; the data folder itself is not protected. |
| A push never touches worksheets | Same reason as the snapshot: a quotation changes only when someone updates it on purpose. The profile's previous master data is kept so a push can be undone. |
| The assistant edits through tools, not files | The agent cannot write a malformed worksheet or touch anything else; every edit is checked and described, and the person sees the list before using it. |
| MCP over the app's own HTTP server | No second process to start or keep in step: the tools run next to the data, and a per-run token keeps one run from reaching another's copy. |
| Skills as Markdown with a command | Playbooks are easy to read and change, and adding one needs no code. |
| SQLite through `node:sqlite` | One file, no native build step. Node prints an "experimental" warning for it on Node 22. |

## 7. Known limits

- Slab steel is entered as kg per sqft, not derived from bar spacing.
- Columns' and beams' shuttering is taken as part of the labour rate; only slab area and "other shuttering" are costed as shuttering hire.
- The rough-figure helper uses ratios from one typical brick house. It is a starting point, not a measurement.
- One agent run per project at a time; a run cannot be resumed after the server stops.
- The assistant answers one message at a time per chat, and an answer cannot be resumed after the server stops. It edits one document at a time; it cannot create worksheets or change master data.
- Not built yet: re-reading only changed drawings, external works other than boundary walls, a roof-frame calculator, price history, side-by-side worksheet comparison, Excel export. See [USE-CASES.md](USE-CASES.md).
