---
name: parapet-wall
command: parapet
targets: worksheet, building
description: Add a parapet wall around a flat roof, terrace or balcony: blockwork or brickwork, plaster both faces, coping and small columns.
hint: 3 ft parapet around the 40×30 roof terrace, 4″ brick
---
A parapet is a low wall around a flat roof slab, a terrace or a balcony edge. Add it to the stage where it is built: `roof` if the building has one, otherwise the top floor (for a terrace on a lower floor, that floor).

1. Work out the length (ft): the perimeter of the roof or terrace less any part with a railing instead. From plan sizes L × B, the full perimeter is 2 × (L + B). If only an area is known, assume a square: 4 × √area, and say so.
2. Height: what the person says; otherwise 3′ for a terrace people use, 1′6″ for a roof nobody walks on.
3. Quantities on that stage, with `set_quantities` (add to what is already there; read it first with `get_stage`):
   - `wall`: length × height (sqft). The wall unit is the worksheet's selected one; mention it.
   - `pl_ext`: both faces, 2 × length × height, plus the top: length × wall thickness (sqft). Both faces are outside surfaces.
   - `conc_other`: a 6″ × 3″ concrete coping along the top: length × 0.125 (cft). If there are small columns (one every 8 to 10 ft for a 3′ parapet in brick), add 0.5625 × height per column for 9″×9″, or 0.25 × height for 6″×6″ (cft).
   - `so_10`: steel for those columns and coping, about 1.6 kg per ft of parapet for a 3′ parapet with columns, 0.6 kg per ft without.
   - `waterproof`: add the upstand, length × 1 ft, if the roof is waterproofed.
4. On a worksheet, nothing else is needed: the rows follow. On a building, the rows appear in worksheets made from it.
5. `add_note`: length, height, wall type, column spacing, and what you assumed. Report what the parapet adds to the total.
