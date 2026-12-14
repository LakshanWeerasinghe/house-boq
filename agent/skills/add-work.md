---
name: add-work
command: add
targets: worksheet, building
description: Add work to the estimate: an extra room or floor area, a car porch, a pantry, a gate, landscaping, or any item the calculation does not cover.
hint: add a 12×10 store room on the ground floor; add a sliding gate Rs. 180,000
---
Add what the person describes to the right stage.

- **Built area** (a room, an extension, a car porch): work out its quantities like the rest of the floor. For a room of L × B ft with walls of height H (9′6″ if not given): walls 2 × (L + B) × H less openings, internal plaster both faces of new internal walls, floor tiles L × B, ceiling plaster L × B, skirting 2 × (L + B), one door, a window of about 15 sqft, two light points, three plug points; and its share of structure: slab area L × B (element quantity of the main slab type), beams along its edges (linft), columns at new corners (number × floor height). Add these to what the stage already has (read it first with `get_stage`), and increase the stage `area`.
- **An item with a known price** (a gate, a pantry cupboard, a water pump, landscaping, transport): on a worksheet, `add_row` on the stage where it is built, with its unit, quantity and rate, in the right category (`metal` for gates and grills, `finish` for joinery, `plumb`, `elec`, `core` otherwise). On a building model there are no rows: say it should be added on the worksheet.
- `add_note` with the sizes and assumptions. Report what was added and the total before → after.
