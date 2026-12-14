---
name: update-prices
command: prices
targets: worksheet
description: Update the worksheet's material prices from an attached quotation, price list, bill or screenshot, or from prices typed in the message.
hint: attach a hardware quotation, or type: cement 2650, sand 18000 a cube
---
Update material prices from what the person gave: attached quotations, price lists, receipts or screenshots, or prices in the message.

1. Call `find_prices` with no search to see every material key, its unit and current price.
2. Read each attachment. For PDFs prefer the `.txt` text; for photos and screenshots read the image (open zoom images if the print is small).
3. Match each quoted item to a material key. Convert to the worksheet's unit before setting:
   - sand or metal quoted per cube → per cft: price ÷ 100;
   - steel quoted per kg → per bar: kg per bar × price. Bar weights (kg/m): 6 mm 0.222, 8 mm 0.395, 10 mm 0.617, 12 mm 0.888, 16 mm 1.578, 20 mm 2.466, 25 mm 3.853; bar length from the overview (6 or 12 m);
   - cement per bag of 50 kg; tiles per sqft (a 2′×2′ tile is 4 sqft); paint per litre or per sqft as the unit says.
   - The selected wall unit's price is the key `brick`.
4. Set all matched prices in one `set_prices` call. Do not change anything that was not quoted.
5. List in your reply: each price changed (old → new, with the source), items quoted that have no matching key (offer to add them as typed rows), and the total before → after.
