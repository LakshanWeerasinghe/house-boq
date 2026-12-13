# Use cases

The scope agreed before the build. "v1" is the first version; "later" was set aside deliberately; "skip" is not planned.

Decisions that shaped the list:

- The app runs locally on one computer, with no logins.
- The plan-reading agent is Claude Code in headless mode.
- A profile is a person or a company; house projects sit inside it.
- Worksheets keep their own prices and take master-data changes only on request.
- Houses of 1 to 4 floors.

## Profiles and projects

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 1 | Create, rename, delete and switch profiles | v1 | Done | Profiles page |
| 2 | Several house projects per profile, several worksheets per house | v1 | Done | Projects page, Worksheets tab |
| 3 | Export and import a profile or a worksheet as a file | v1 | Done | Profiles page, Worksheets tab. Drawings are not in the export. |
| 4 | Logins, passwords, sharing between people | skip | – | – |

## Plan intake

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 5 | Upload PDFs and images of the drawings | v1 | Done | Drawings tab |
| 6 | Agent proposes floors, element types, quantities, areas, openings | v1 | Done | `agent/plan-reader.md`, `apps/server/src/agent.ts` |
| 7 | Live log, stop and read again | v1 | Done | Drawings tab. Progress is the log itself; there is no percentage. |
| 8 | Review each value with its source and confidence; accept, correct or leave out | v1 | Done | Drawings tab, "Review what was found" |
| 9 | Step-by-step manual entry when there are no drawings | v1 | Done | Building tab: Floors, Element types, Quantities, Create worksheet |
| 10 | Add drawings later and re-read only what changed | later | – | A new reading replaces the previous proposal. |
| 11 | Agent counts plumbing fixtures and electrical points | later | Partly done | The agent returns these counts, marked low confidence when there is no layout drawing. |
| 12 | Chat with the agent to revise the building | later | – | – |

## Building model and calculation

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 13 | 1 to 4 floors, with foundation and roof stages | v1 | Done | `newModel`, `setFloors` |
| 14 | Element types with sizes and bars; concrete and steel worked out from them | v1 | Done | `elementRecipe`. Slab steel is typed as kg per sqft. |
| 15 | Quantities, stage tables and work costs all linked | v1 | Done | `derive`, `totals`, `workCosts` |
| 16 | Mixes, wall units, wastage | v1 | Done | Worksheet "Wall and mixes"; Master data |
| 17 | Manual rows and typed overrides in any stage | v1 | Done | Stage tables in Edit mode ("Type by hand", "+ Add row") |
| 18 | Boundary walls as their own project | v1 | Done | New project → Boundary wall. A wall-sizes form fills a foundation stage (rubble base, earthwork) and a wall stage (columns, blocks, lintel). Other external works (driveway, paving, gates) are not built. |
| 19 | Roof calculator for timber or steel roofs | later | – | Roof covering is costed per sqft of roof area. |

## Master data

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 20 | Material prices, labour rates, wall units, mixes, element presets | v1 | Done | Master data page |
| 21 | Several labour rate cards, chosen per worksheet | v1 | Done | Master data, "Labour rate cards" |
| 22 | Worksheets keep their prices; "Update from master data" shows the differences first | v1 | Done | Worksheet bar |
| 22a | Admin: standard master data for new profiles, pushed to profiles with a comparison and undo, lock with an optional PIN | v1 | Done | ⚙ Admin |
| 23 | Agent reads a photographed price list into a rate card | later | – | – |
| 24 | Price history by date | later | – | – |

## Worksheets

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 25 | Read-only worksheets with Edit, Save, Discard and Duplicate | v1 | Done | Worksheet page |
| 26 | Compare two worksheets side by side | later | Partly done | The Overview lists the project's worksheets with the difference in grand total. |

## Outputs and tracking

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 27 | PDF with materials-only, labour-only and no-prices options | v1 | Done | "Print / PDF" |
| 28 | Work costs in the PDF | v1 | Done | PDF option "Work costs page" |
| 29 | Payment log with progress and a timeline | v1 | Done | Worksheet "Payments". Payments belong to the project. |
| 30 | Excel export | later | – | CSV export exists. |

## Documentation and quality

| # | Use case | Scope | Status | Where |
|---|---|---|---|---|
| 31 | README, architecture, use cases, user guide with screenshots | v1 | Done | This folder; `pnpm screenshots` regenerates the images |
| 32 | Engine tests against the original estimate | v1 | Done | `packages/engine/test/baseline.test.ts` |
