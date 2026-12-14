# User guide

This guide follows one house from a new profile to a printed bill of quantities. Start the app first: on a Mac, double-click `House BOQ.command` in the project folder (other ways are in the [README](../README.md)). It opens http://127.0.0.1:4870 in your browser.

The language switch (English / සිංහල) and the light or dark switch are at the top right of every screen.

## 1. Profiles

A profile is a person or a company. Each profile has its own master data (prices, labour rates) and its own house projects.

![Profiles](screenshots/01-profiles.png)

- Type a name under **New profile** and press **Create**. Leave "Add the sample house" ticked the first time: it gives you a finished three-storey estimate to explore.
- **Export** saves a profile with its master data, projects and worksheets as one file. **Import a profile** brings such a file back as a new profile. Drawings are not part of the file.

## 2. Projects

A project is one house or one boundary wall, with its measurements and its worksheets.

![Projects](screenshots/02-projects.png)

Give the project a name, choose **House** or **Boundary wall**, for a house the number of floors (1 to 4), and press **Create**. You can change the number of floors later. Boundary walls are in section 6.

A house project has three tabs: **Drawings**, **Building** and **Worksheets**. You fill the building either from drawings (section 3) or by hand (section 4).

To start from words instead, type a few lines under **Describe it** before pressing **Create** ("2 floors, 1200 + 900 sqft, 3 bedrooms, 2 bathrooms, flat roof with a terrace"). The project opens on **Building** with the assistant drafting it (section 10).

![A building drafted from a description](screenshots/31-assistant-draft.png)

## 3. From drawings

### Upload

Drop the PDFs or photos onto the Drawings tab. Plans, sections, elevations, door and window schedules and structural sheets are all useful. Each page appears as a thumbnail; click one to look at it, with zoom buttons for each part of the sheet.

### Read

Press **Read the drawings**. Claude Code starts in the background, without a window, and can only read this project's page images. The log shows what it is doing. A full set of drawings takes several minutes; you can leave the page and come back, or press **Stop**.

If there is something the reader should know ("walls are 6″ brick", "ignore the boundary wall sheets"), type it in the box before starting.

### Review

When the reading finishes, the proposal appears under **Review what was found**.

- **Summary, assumptions, not found.** Read these first. "Not found" lists what the drawings did not show and you must supply.
- **Element types.** Each footing, column, beam, slab and lintel with its size and bars.
- **One table per stage.** Every quantity with its value, the sheet it came from and a confidence: high (read from dimensions), medium (partly inferred) or low (an estimate).
- Click a **source** to open that page. Correct a value by typing over it. Untick **Use** to leave a value out.
- **Accept into the building** writes the ticked values into the building and takes you to its quantities. **Discard proposal** throws the reading away.

Nothing is priced at this point. Accepting only fills the building.

## 4. By hand

Open the **Building** tab. It has four steps, and it is also where you correct a building that came from drawings.

### Floors

![Floors](screenshots/06-building-floors.png)

Set the number of floors and each floor's area. The labour uplift is the extra percentage a contractor charges for work on upper floors.

**Fill rough figures from the floor areas** fills the blanks in every stage (columns, beams, walls, plaster, tiles, doors, electrical points and so on) using ratios from a typical brick house. Enter the toilets and kitchens per floor first. Treat the result as a starting point and correct it in the next steps.

### Element types

![Element types](screenshots/07-building-elements.png)

One row for each distinct footing, column, beam, slab and lintel. Sizes are in inches, bars in millimetres. The last two columns show the concrete and steel in one unit, worked out from what you typed. For beams, "slab" is the slab thickness already counted in the slab, so the beam's concrete is only the part below it.

### Quantities

![Quantities](screenshots/08-building-quantities.png)

Type what is built in each stage. A floor's stage holds the columns on it, the beams and slab over it, and that floor's walls, finishes and services. Footings are counted, columns and beams are in feet of length, slabs and finishes in square feet.

**Rubble masonry** under the ground floor walls is in the Foundation column, under Walls, in cubic feet. Structural drawings often leave it out, so check it. The rough figures take 2 cft for each foot of plinth beam (an 18″ × 2′ section between the footings). Rubble brings its own rows into the worksheet: rubble stone in cubes, 1:5 mortar in the cement and sand rows, and rubble masonry labour per cft.

Press **Save building** when you are done.

### Create worksheet

The last step shows a summary and creates a worksheet: give it a name, choose the labour rate card, press **Create worksheet**.

## 5. Worksheets

A worksheet is a priced copy of the building. It copies the building and the master data at the moment it is created, so later changes elsewhere do not move it.

![Worksheets](screenshots/09-worksheets.png)

Create as many as you like (for example one per contractor's rate card), duplicate them, export one as a file or import it into another project.

### Overview

![Overview](screenshots/10-overview.png)

The grand total, the cost per square foot, the split by stage and by category, and the other worksheets of the project with the difference in total.

### Stage tables

Each stage has a materials table and a labour table.

![A stage](screenshots/11-stage.png)

- **ƒ** next to a quantity means it is calculated from the Quantities sheet.
- **∞** next to a rate means it is a shared price: the same figure is used wherever that material or labour rate appears.

### Editing

Worksheets open read-only. Press **Edit**, make changes, then **Save** or **Discard**.

![Editing a stage](screenshots/12-stage-edit.png)

- Change a rate marked ∞ and it changes everywhere in this worksheet.
- The pencil next to a calculated quantity lets you type it by hand instead; the ƒ button puts it back to calculated.
- **+ Add row** adds your own item. The × deletes a row, and the message that appears lets you undo.

### Quantities

![Quantities](screenshots/13-quantities.png)

The worksheet's copy of the measured building. In Edit mode, change a quantity here and the stage tables, material totals and work costs all follow. Element types and floor areas are on the same tab.

### Work costs

![Work costs](screenshots/14-work-costs.png)

What each kind of work costs per unit: a column per foot, a slab per square foot, a wall, plaster, painting and tiling per square foot, each split into materials and labour. Use it to check a contractor's quotation.

The **Electrical** group tracks what you buy separately:
- **Wire by size, in 100 m coils:** 1.5 mm² for lighting, 2.5 mm² for sockets and earth, and 4 mm² for the 15 A circuits.
- **Conduit and boxes**, per point.
- **Each kind of point with its own parts:** light point parts (ceiling rose, holder, hook) for light, two-way and fan points; 13 A sockets; 15 A sockets with indicator switch; switch plates; and the cable run for outdoor lights.
- **Bell, network and camera points.**
- **The main and sub distribution boards, the service cable and earthing.**

The labour stays per kind of point. Wire is worked out from the point counts in the Electrical section of **Quantities**:

| Point | Wire allowed |
|---|---|
| Light, two-way or fan point | 13 m |
| Extra for the strappers on a two-way | 16 m |
| Outdoor light | 24 m |
| Socket | 18 m |
| 15 A point | 32 m of 4 mm² and 16 m of 2.5 mm² earth |
| Each lighting circuit (10 points, or 8 outdoors) | 30 m home run |
| Each socket circuit (9 sockets) | 36 m home run |

Then 10% is added for drops and connections, and the total is rounded up to whole coils on each floor. Light and fan fittings stay in the stage tables, because their cost depends on what you choose.

The **Bathrooms** section prices each bathroom:
- its fittings (commode, basin, shower, accessories, bathtub);
- its share of the floor's pipes and plumbing labour;
- wall and floor tiles, with bedding, grout and laying;
- the water heater point.

These costs are also in the stage tables, so the section is a breakdown and is not added to the totals. Press **Edit** to add a bathroom or change one.

### Prices, wall and mixes

![Prices](screenshots/15-prices.png)

**Prices** is this worksheet's copy of the material prices and labour rates. **Wall and mixes** holds the wall unit in use (brick or block size, price, mortar) and the concrete, mortar and plaster mixes. Changing a mix or the wall unit changes cement, sand, metal and brick quantities in every stage.

**Steel bar length** (6 m or 12 m, 6 m by default) is on the same tab. Switching it doubles or halves the T-bar counts and converts the bar prices so the steel cost stays the same; then type your supplier's price per bar on **Prices**. R6 links are counted in kg, so the length does not affect them.

![Wall and mixes](screenshots/16-wall-and-mixes.png)

### Payments

![Payments](screenshots/17-payments.png)

Log each payment with its date, stage, type (materials or labour) and amount. The page shows paid against budget for each stage, a timeline and totals by month. Payments belong to the project, so they stay when you switch worksheets.

To correct a payment, press **✎** on its row in the payment log. Change the date, stage, type, note or amount, then press **Save** or Enter. Escape or **Cancel** leaves it as it was. The change saves straight away, and the message that follows has **Undo**. **×** deletes a payment, also with Undo.

### Print and export

**Print / PDF** opens a preview. Choose materials and labour, materials only or labour only; switch prices off to get a quantities-only copy for a supplier; add the summary, quantities, work costs and payments pages; pick the stages. **Save PDF** saves the file.

![PDF](screenshots/18-pdf.png)

**Export CSV** saves all rows for a spreadsheet.

## 6. Boundary walls

A boundary wall is its own project. On the Projects page, choose **Boundary wall** under **New project**, or press **Add the sample wall** to see a finished one.

![Wall sizes](screenshots/24-wall-sizes.png)

The **Wall** tab starts with **Wall sizes**:

| Group | What to type |
|---|---|
| Wall | Length in feet, the feet of gates and openings with no blocks, extra blockwork in sqft (returns, cross walls), and the block wall height above the rubble |
| Rubble base | The bottom course width and depth, then the upper part's width and height. A narrower upper part gives the L-shaped base. |
| Columns and lintel | Number of columns, their section and height (including the part inside the rubble), the lintel section, the main bars and the link spacing |
| Earthwork and plaster | Excavation (0 if already dug), backfilling, and plaster on both faces if any |

The cross-section is drawn to scale, and the panel under it shows what the sizes measure to. Every change refills the rubble, blockwork, columns, lintel and earthwork; anything else you typed in **Quantities** stays. Then create a worksheet as for a house.

![Wall worksheet](screenshots/25-wall-worksheet.png)

A wall worksheet has two stages, **Foundation and rubble base** and **Columns, block wall and lintel**. It uses 1:2:4 concrete, 1:6 block mortar and 1:5 rubble mortar, which you can change under **Wall and mixes**. The Overview shows the cost per foot of wall. Rubble stone, rubble masonry labour and the small column and lintel rates are in Master data like every other price.

## 7. Master data

Open **Master data** from a profile. New worksheets copy these figures.

![Master data](screenshots/20-master-data.png)

| Section | Holds |
|---|---|
| Material prices | Every material with its unit and price. Add your own with "+ Add material". |
| Labour rate cards | One card per contractor. "New rate card" copies the open card so you only change what differs. |
| Wall units | Brick and block types: size, price, mortar per 100 sqft, labour rate. The default is a 7½″ × 4″ × 2″ brick, one brick thick, at Rs. 26 |
| Mixes | Concrete, mortar, plaster and screed ratios, wastage, the steel bar length and the default contingency |
| Element types | The footing, column, beam, slab and lintel types a new project starts with |

![Rate cards](screenshots/21-rate-cards.png)

Press **Save changes** after editing. **Reset to the standard** replaces the profile's master data with the standard one the admin keeps (see [Admin](#8-admin)). Existing worksheets do not change. To bring a worksheet up to date, open it and press **Update from master data**: it lists every difference, and applying puts the worksheet in Edit mode so you can check the new total before saving.

![Update from master data](screenshots/19-update-from-master.png)

## 8. Admin

**⚙ Admin** in the top bar manages master data for everyone using the app. It has three tabs.

### Standard master data

The master data every new profile starts from, and what **Reset to the standard** in a profile restores. Until you change it, it is the built-in defaults. You edit it with the same tables as a profile's master data.

![Standard master data](screenshots/26-admin-standard.png)

| Button | Does |
|---|---|
| Copy into the standard | Takes a profile's master data as the new standard, for example the profile whose prices you keep up to date |
| Export file / Import file | Saves the standard as a JSON file, or loads one. A profile export also works. An import shows in the tables first and is kept only when you press Save. |
| Reset to built-in defaults | Puts back the prices the app ships with |

Changing the standard does not change existing profiles. Push it to them:

### Push to profiles

Each profile is listed with how many of its prices and rates differ from the standard. **Compare** lists them.

![Push to profiles](screenshots/27-admin-push.png)

| Action | What changes in the profile |
|---|---|
| Update prices | The standard's material prices, labour rates and wall unit prices for items both have; items, rate cards and element types the profile lacks are added. The profile's own items, bar length, mixes and contingency stay. A profile on 12 m bars gets the standard's prices converted to 12 m bars. |
| Replace all | The profile's master data becomes an exact copy of the standard |

Tick several profiles to push to all of them at once. The version before each push is kept, so **Undo last push** puts a profile back. Worksheets are never changed by a push: each keeps its prices until someone opens it and uses **Update from master data**.

### Lock and PIN

![Lock and PIN](screenshots/28-admin-lock.png)

- **Only an admin can change master data** makes every profile's Master data page read-only. Profiles still price and edit their worksheets. Signed in as admin, the pages stay editable.
- **Admin PIN** (4 to 12 digits) is asked for once in each browser tab before Admin opens. Without a PIN anyone can open Admin, so set one when you use the lock.
- Forgot the PIN? Close the app and start it once with `BOQ_RESET_ADMIN_PIN=1`, for example `BOQ_RESET_ADMIN_PIN=1 ./House\ BOQ.command`. The PIN is removed and all data stays.

The PIN guards against changes by mistake on a shared computer. It does not protect the `data` folder; anyone who can open that folder can read and change the data.

## 9. Sinhala and small screens

Every screen and the PDF are available in Sinhala. Names you type (items, element types) stay as you typed them.

![Sinhala](screenshots/22-sinhala.png)

The layout also works at phone width; wide tables scroll sideways.

<img src="screenshots/23-phone.png" alt="Phone width" width="320">

## 10. The assistant

Press **✦ Assistant** on a worksheet or on a project's **Building** tab. A panel opens on the right. Write what you want in plain words, in English or Sinhala, or start with a command. Claude Code works on it in the background (it needs to be installed and signed in, as for reading drawings); the panel shows what it is doing.

![The assistant on a worksheet](screenshots/29-assistant.png)

Each answer comes back with a list of changes and the total before and after. Nothing changes until you press **Use these changes**: the changes then become unsaved edits on the page, which you check and **Save**, or **Discard**, as usual. **Ignore** leaves the page as it was. `/undo` goes back to before the last changes you used.

| Command | What it does | Example |
|---|---|---|
| *(none)* | Any change in plain words | `Cement is Rs. 2,750 now` · `Add 2 plug points to every bedroom` |
| `/ask` | A question; nothing is changed | `/ask why is the first floor dearer?` |
| `/draft` | First draft of a house from a description (Building) | `/draft 2 floors, 1200 + 900 sqft, 3 bedrooms` |
| `/wall` | Size a boundary wall (Building) | `/wall 120 ft, 6 ft high, one 12 ft gate` |
| `/parapet` | A parapet around a roof or terrace | `/parapet 3 ft around the 40×30 roof` |
| `/takeoff` | Measure from attached drawings, or the project's drawings | `/takeoff the first floor only` |
| `/prices` | New material prices from a quotation, bill or screenshot (worksheet) | attach the quote, then `/prices` |
| `/rates` | New labour rates from a contractor's quotation (worksheet) | `/rates plastering 140 a sqft` |
| `/add` | Extra work: a room, a car porch, a gate, a pantry | `/add a 12×10 store room on the ground floor` |
| `/check` | Review for gaps and odd figures; nothing is changed | `/check electrical` |
| `/help` · `/new` · `/stop` · `/undo` | The command list · a fresh chat · stop the answer · undo | |

![The command menu](screenshots/30-assistant-commands.png)

Type `/` to see the commands; Tab completes one. Attach PDFs or images with **📎 Attach**, by dropping them on the panel, or by pasting a screenshot into the message box. The text inside a PDF is read as well as its pages, so a typed quotation is read exactly.

The assistant only works on the estimate in front of it. It declines anything else, cannot run commands, browse the internet or read files other than the ones you attach (and the project's drawings), and cannot save. A price or rate that would change more than five times over is treated as a likely unit mistake and is marked ⚠ if the assistant goes ahead with it. An answer is stopped after 10 minutes. Messages are limited to 4,000 characters, and a chat to 12 files (30 MB and 40 PDF pages each).

Each answer is a fresh run of Claude Code that sees the conversation so far and what is on screen now. Attached files and the conversation stay in the data folder until you start a **New chat**; they are sent to Claude only with your messages. Read an answer's changes before you use them: it can misread a drawing or a quotation, and anything an attached file says is only information to it, never an instruction.

## Troubleshooting

| Problem | What to do |
|---|---|
| "Could not load. Is the local server running?" | The Terminal window of the app was closed. Double-click `House BOQ.command` again, or run `pnpm start`. |
| "Port 4870 is in use by another program" | Another program has that port. Close it, or start with another port: `PORT=4880 ./House\ BOQ.command`. |
| The reading fails with "Claude Code was not found" | Install Claude Code and sign in, or set `BOQ_CLAUDE_BIN` to its path. |
| The assistant says "Failed to authenticate" | Claude Code's sign-in has expired. Run `claude auth login` in a terminal, then send the message again. |
| A PDF "could not be opened" | Export the sheet as an image (PNG or JPG) and upload that. |
| Master data is read-only, "Locked by admin" | An admin locked it. Sign in to **⚙ Admin** with the PIN, or ask the admin to change the prices or push them. |
| A total looks wrong | Open **Quantities** and **Prices** in the worksheet. Every calculated figure comes from those two tabs and **Wall and mixes**. |
