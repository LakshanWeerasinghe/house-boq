---
name: first-draft
command: draft
targets: building
description: Draft a house's building model from a description (floors, areas, rooms, finishes) when there are no drawings, or before reading them.
hint: 2 floors, 1200 + 900 sqft, 3 bedrooms, 2 bathrooms, block walls
---
Make a first draft of the house the person describes, good enough to price, which they will refine.

1. From the message, work out: number of floors (1 to 4), each floor's area in sqft, bathrooms/toilets and kitchens per floor, and anything specific (wall type, finishes, a balcony, a car porch, a roof terrace, a pitched roof).
   - Areas given in square metres: × 10.764. Given as a total only: split it, ground floor larger by about 10% when there is a car porch, otherwise equal; say so.
   - No area at all: assume about 400 sqft per bedroom plus 300 sqft for living and kitchen on the ground floor, and say so clearly.
2. `set_floors` if needed, then `set_stage` with each floor's `area`.
3. `rough_estimate` for each stage in order: `foundation`, every floor, then `roof`. Pass `toilets` and `kitchens` for the floor they are on. Do not pass `overwrite` unless the person asked to start again.
4. Adjust the rough figures for what the person said, with `set_quantities` on the right stage:
   - more or fewer doors and windows, toilets, electrical points;
   - a pitched roof: on `roof` set `roof_area` (plan area × 1.15 for the slope) and reduce `waterproof` to the flat part;
   - a flat roof terrace that people walk on: keep `waterproof` and add a parapet (read the `parapet-wall` skill);
   - balconies: `railing` in linft on that floor, and the balcony slab area as `slab4` element quantity if the element exists.
5. Walls: if the person names the wall (cement block, 4″ or 6″, or brick), call `set_mix` with `wall_unit` set to the matching id from `get_overview` → `wall_unit.options`, so the worksheets made from this building use it. Mixes the person names (for example 1:6 block mortar) go in the same call.
6. `add_note` with the assumptions: areas, room counts, roof type, anything you guessed.
7. Finish with `get_overview` and report the rough total and cost per sqft. Say this is a rough first draft from ratios of a typical brick house, and that drawings or measured figures will make it accurate.
