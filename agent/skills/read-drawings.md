---
name: read-drawings
command: takeoff
targets: building, worksheet
description: Take quantities off attached drawings (or the project's uploaded drawings) and put them into the stages, citing the sheet for each figure.
hint: attach plans or sections, or say which floor to measure
---
Measure from drawings: attached files (see `index.md` in your folder), or the project's uploaded drawings if they are listed in your instructions.

1. Read every page's overview first to know which sheet holds what. For exact dimensions, prefer a PDF's `.txt` text; otherwise open the zoom images. Never guess a dimension you could read.
2. Work floor by floor. Add up lengths from grid dimensions rather than estimating by eye.
   - `wall`: wall length × height, less door and window openings.
   - `pl_int`: both faces of internal walls plus the inner face of external walls, net of openings. `pl_ext`: outer face of external walls including parapets. `pl_ceil`: the slab soffit over the floor.
   - `tile_f`: tiled floor area; `tile_w`: toilet walls to the tiled height; `skirt`: tiled room perimeters less door widths.
   - Doors (`doors`, excluding the main door), windows (`win_area` total area, `win_big`, `win_small` counts), plumbing fixtures, electrical points if there is a layout.
   - Structure: use `upsert_element` for each beam, column, footing and slab type the drawings show (mark and size in the name), then `set_element_quantities`: footings in number, columns as number × height, beams and lintels as total length, slabs as area.
3. Only change what the drawings show. If the person asked about one floor or one item, measure only that.
4. For every figure, `add_note` a short source: file, page and sheet title, e.g. "f1 wall 1,460 sqft: plan.pdf p2, ground floor plan".
5. Report what you measured, what the drawings did not show, and the total before → after.
