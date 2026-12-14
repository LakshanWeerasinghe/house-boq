---
name: check-estimate
command: check
targets: worksheet, building
readonly: true
description: Review the estimate for gaps and figures that look wrong, without changing anything.
hint: optionally say what to focus on, e.g. electrical, or the first floor
---
Review the estimate and report problems. Change nothing.

1. `get_overview`, then `get_stage` for each stage.
2. Check, per floor stage with an area A (sqft), against usual ranges for Sri Lankan brick or block houses:
   - walls `wall` 1.2–1.9 × A; internal plaster `pl_int` 1.8–2.8 × A; external plaster `pl_ext` 0.6–1.2 × A; floor tiles `tile_f` 0.7–0.95 × A;
   - light points about A/60, plug points about A/55; doors about A/200; window area 0.15–0.3 × A;
   - slab element quantity close to A on floors with a slab over them; columns about A/60 in number.
   - Cost per sqft for a finished house is typically Rs. 9,000 to 16,000 at 2026 prices; well outside that needs a reason.
3. Look for gaps: a toilet with no tiles, commode or plumbing; a floor with no electrical points; no excavation or footings in the foundation; no roof covering or waterproofing on the top; a stage with labour but no materials, or the reverse; prices or rates of 0 on rows with a quantity.
4. Look for typed quantities that override a calculation (`qty_from: typed (calculation switched off)`) and say which ones.
5. Reply with the findings, most important first, each with the figure, why it looks wrong, and what to do (for example "/add …" or "set the f2 wall area"). If all is reasonable, say so briefly.
