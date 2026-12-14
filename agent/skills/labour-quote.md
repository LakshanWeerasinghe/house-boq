---
name: labour-quote
command: rates
targets: worksheet
description: Update labour rates from a contractor's quotation (attached or typed), including the upper-floor uplift.
hint: attach the contractor's rate list, or type: plastering 140 per sqft
---
Update the worksheet's labour rates from a contractor's quotation.

1. `find_prices` to see every labour rate key, its unit and current rate. The selected wall unit's laying labour is the key `wall`.
2. Read the quotation. Match each item to a rate key, converting units (per cube → per cft ÷ 100; per square (100 sqft) → per sqft ÷ 100; per day items need a quantity, so add them as typed labour rows instead).
3. If the quotation says upper floors cost more, set each upper floor stage's `uplift` with `set_stage`.
4. Set all matched rates in one `set_rates` call. Quoted lump sums (for example "electrical complete Rs. 450,000") become typed labour rows with `add_row` on the right stage, and say which calculated rows they replace; do not delete those rows unless asked.
5. Reply with each rate changed (old → new), unmatched items, and the total before → after.
