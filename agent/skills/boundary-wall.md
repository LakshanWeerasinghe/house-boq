---
name: boundary-wall
command: wall
targets: building
description: Size a boundary wall project from a description: length, gates, height, base and columns.
hint: 120 ft wall, 6 ft high, one 12 ft gate, rubble base
---
The project is a boundary wall. Its sizes live in the boundary fields; `set_boundary` fills the stages from them. Call `get_overview` to see the current sizes first.

Fields (inches unless marked): `length` (ft, total run), `baseW`×`baseD` (bottom of the rubble base), `upperW`×`upperH` (upper part of the base), `blockH` (block wall height above the base, below the coping lintel), `openings` (ft of the length with no blockwork: gates, entrances), `extraWall` (sqft of extra blockwork: returns, piers, panels), `cols` (number of columns), `colB`×`colD` (column section), `colH` (ft, including the part in the base), `linB`×`linD` (coping lintel), `bar` (mm) and `bars` (number in each column and the lintel), `linkCol`, `linkLin` (link spacing), `excav`, `backfill` (cft; 0 when done already), `plaster` (sqft, both faces counted; 0 for none).

How to size it from a description:
- Height above ground: the visible wall is about `upperH` above ground plus `blockH` plus the lintel `linD`. For a 6′ wall on a usual base (upperH 12″, lintel 4″): `blockH` ≈ 72 − 12 − 4 = 56″.
- Columns: one at each end and corner, one each side of every gate, and one every 8 to 10 ft along the run. `cols` = that count. `colH` = visible height in ft + 1.5 ft into the base.
- Gates: add each gate's width to `openings`. A gate itself is not in the wall; say the person can add it on the worksheet as a typed row.
- Excavation: length × trench width (`baseW` + 12″) × depth (`baseD` + `upperH` below ground, usually 24″ to 30″) in cft. Backfill about a third of it.
- Plaster: both faces of the visible wall area if the person wants it plastered, else 0.

Set everything in one `set_boundary` call, `add_note` the assumptions (column spacing, heights, depth), and report the total and cost per foot.
