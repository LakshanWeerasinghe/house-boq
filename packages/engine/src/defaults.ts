import type { Cat, ElementType, L, MasterData, Material, Mixes, Rate, StageKind, Unit, WallUnit } from './types.ts';

export const CATS: Cat[] = ['core', 'walls', 'finish', 'open', 'roof', 'plumb', 'elec', 'metal'];
export const UNITS: Unit[] = ['nos', 'bags', 'cft', 'cube', 'sqft', 'linft', 'm', 'kg', 'bars', 'lump', 'coil'];
export const DIAS = [6, 8, 10, 12, 16, 20, 25];
/** kg per metre of bar */
export const KGM: Record<number, number> = { 6: 0.222, 8: 0.395, 10: 0.617, 12: 0.888, 16: 1.578, 20: 2.466, 25: 3.853 };
export const MAX_FLOORS = 4;

const m = (key: string, en: string, si: string, unit: Unit, price: number, cat: Cat): Material => ({ key, name: { en, si }, unit, price, cat });
const r = (key: string, en: string, si: string, unit: Unit, rate: number, cat: Cat, flat?: boolean): Rate => (flat ? { key, name: { en, si }, unit, rate, cat, flat } : { key, name: { en, si }, unit, rate, cat });

/** Rough November 2026 market prices, in rupees. */
export const DEFAULT_MATERIALS: Material[] = [
  m('cement', 'Cement 50kg', 'සිමෙන්ති 50kg', 'bags', 2500, 'core'),
  m('sand', 'River sand', 'වැලි', 'cft', 370, 'core'),
  m('metal', '¾″ metal (aggregate)', '¾″ metal (කළු ගල්)', 'cft', 160, 'core'),
  m('t8', 'Steel T8 (6m bar)', 'යකඩ T8 (6m කූරක්)', 'bars', 710, 'core'),
  m('t10', 'Steel T10 (6m bar)', 'යකඩ T10 (6m කූරක්)', 'bars', 1110, 'core'),
  m('t12', 'Steel T12 (6m bar)', 'යකඩ T12 (6m කූරක්)', 'bars', 1600, 'core'),
  m('t16', 'Steel T16 (6m bar)', 'යකඩ T16 (6m කූරක්)', 'bars', 2840, 'core'),
  m('t20', 'Steel T20 (6m bar)', 'යකඩ T20 (6m කූරක්)', 'bars', 4440, 'core'),
  m('t25', 'Steel T25 (6m bar)', 'යකඩ T25 (6m කූරක්)', 'bars', 6935, 'core'),
  m('r6', 'Steel R6 (links)', 'යකඩ R6', 'kg', 320, 'core'),
  m('wire', 'Binding wire', 'Binding wire (බැඳුම් කම්බි)', 'kg', 600, 'core'),
  m('formwork', 'Shuttering / props hire', 'Shuttering/props කුලී', 'sqft', 150, 'core'),
  m('earth', 'Filling earth', 'පිරවුම් පස්', 'cft', 50, 'core'),
  m('rubble', 'Rubble stone', 'රළු ගල් (Rubble)', 'cube', 18000, 'core'),
  m('dpc_mat', 'DPC materials', 'DPC ද්‍රව්‍ය', 'sqft', 60, 'core'),
  m('tile_floor', 'Floor tiles (with adhesive)', 'පොළොව ටයිල් (adhesive සමඟ)', 'sqft', 350, 'finish'),
  m('tile_wall', 'Wall tiles', 'බිත්ති ටයිල්', 'sqft', 300, 'finish'),
  m('paint_int', 'Interior paint materials', 'ඇතුළත තීන්ත ද්‍රව්‍ය', 'sqft', 55, 'finish'),
  m('paint_ext', 'Exterior paint materials', 'පිට තීන්ත ද්‍රව්‍ය', 'sqft', 75, 'finish'),
  m('window', 'Aluminium windows (installed)', 'Aluminium ජනෙල් (සවි කිරීම සමඟ)', 'sqft', 3000, 'open'),
  m('main_door', 'Main door', 'ප්‍රධාන දොර', 'nos', 200000, 'open'),
  m('door', 'Timber door + frame', 'ලී දොර + උළුවහු', 'nos', 75000, 'open'),
  m('commode', 'Commode (WC + cistern)', 'Commode (WC + cistern)', 'nos', 45000, 'plumb'),
  m('basin', 'Wash basin + pedestal + tap', 'Wash basin + pedestal + කරාම', 'nos', 25000, 'plumb'),
  m('shower', 'Shower set (mixer + head)', 'Shower set (mixer + head)', 'nos', 22000, 'plumb'),
  m('toilet_acc', 'Taps and accessories (per toilet)', 'කරාම සහ accessories (වැසිකිළියකට)', 'nos', 18000, 'plumb'),
  m('sink', 'Kitchen sink + tap', 'මුළුතැන්ගෙයි sink + කරාම', 'nos', 50000, 'plumb'),
  m('plumb_supply', 'Water supply pipes and fittings (per toilet or kitchen)', 'ජල සැපයුම් නළ සහ fittings (වැසිකිළියකට/මුළුතැන්ගෙයකට)', 'nos', 30000, 'plumb'),
  m('plumb_waste', 'Waste pipes and fittings (per toilet or kitchen)', 'අපජල නළ සහ fittings (වැසිකිළියකට/මුළුතැන්ගෙයකට)', 'nos', 35000, 'plumb'),
  m('septic', 'Septic tank + soakage pit', 'Septic tank + soakage pit', 'nos', 250000, 'plumb'),
  m('tank', 'Water tank 1000L with fittings', 'ජල ටැංකිය 1000L (fittings සමඟ)', 'nos', 75000, 'plumb'),
  m('elec_point', 'Electrical point', 'විදුලි point එකක්', 'nos', 6000, 'elec'),
  // electrical, bought separately: wire by the coil, sockets and switches by the piece, light point parts, conduit and boxes per point
  m('wire15', 'Wire 1.5 mm², lighting (100 m coil)', 'වයර් 1.5 mm², ලයිට් (මීටර් 100 කොයිලය)', 'coil', 15580, 'elec'),
  m('wire25', 'Wire 2.5 mm², sockets and earth (100 m coil)', 'වයර් 2.5 mm², socket සහ earth (මීටර් 100 කොයිලය)', 'coil', 23925, 'elec'),
  m('wire4', 'Wire 4 mm², 15 A circuits (100 m coil)', 'වයර් 4 mm², 15A පරිපථ (මීටර් 100 කොයිලය)', 'coil', 36250, 'elec'),
  m('conduit_pt', 'Conduit, sunk box and accessories (per point)', 'Conduit, sunk box සහ උපාංග (point එකකට)', 'nos', 800, 'elec'),
  m('socket13', '13 A socket outlet', '13A socket', 'nos', 1500, 'elec'),
  m('socket15', '15 A socket with indicator switch', '15A socket (indicator switch සමඟ)', 'nos', 3500, 'elec'),
  m('switch_plate', 'Switch plate (per switch position)', 'Switch plate (switch ස්ථානයකට)', 'nos', 1100, 'elec'),
  m('light_point', 'Light point parts (ceiling rose, holder, hook)', 'ලයිට් point උපාංග (ceiling rose, holder, hook)', 'nos', 500, 'elec'),
  m('elec_ext', 'Outdoor light run (armoured cable or buried conduit)', 'බාහිර ලයිට් කේබලය (armoured හෝ පොළොව යට conduit)', 'nos', 6000, 'elec'),
  m('elec_lv', 'Bell, network or camera point (cable and outlet)', 'සීනු, network හෝ කැමරා point (කේබලය සහ outlet)', 'nos', 3000, 'elec'),
  m('cable_main', 'Main service cable, 4 core + earth (per m)', 'ප්‍රධාන සැපයුම් කේබලය, core 4 + earth (මීටරයට)', 'm', 4000, 'elec'),
  m('bathtub', 'Bathtub with mixer', 'නාන ටැංකිය (mixer සමඟ)', 'nos', 80000, 'plumb'),
  m('elec_db', 'Main DB, MCB, RCCB, earthing', 'ප්‍රධාන DB, MCB, RCCB, earthing', 'nos', 100000, 'elec'),
  m('elec_subdb', 'Sub distribution board with MCBs and its feed cable', 'උප D/B (MCB සහ සැපයුම් කේබලය සමඟ)', 'nos', 35000, 'elec'),
  m('light_fit', 'LED light or fan (average)', 'LED ලයිට් හෝ පංකාව (සාමාන්‍ය)', 'nos', 3500, 'elec'),
  m('railing', 'Railings and handrails', 'Railings සහ handrail', 'linft', 9000, 'metal'),
  m('waterproof_mat', 'Waterproofing materials', 'Waterproofing ද්‍රව්‍ය', 'sqft', 350, 'roof'),
  m('roof_mat', 'Roof covering with frame', 'වහල ආවරණය (රාමුව සමඟ)', 'sqft', 900, 'roof'),
];

/** Contractor labour rates before the upper-floor uplift. */
export const DEFAULT_RATES: Rate[] = [
  r('excav', 'Excavation', 'කැණීම', 'cft', 90, 'core'),
  r('lean', 'Lean concrete screed 3″', 'Lean කොන්ක්‍රීට් screed 3″', 'sqft', 80, 'core'),
  r('footing', 'Column footing', 'කණු පාදය', 'nos', 8000, 'core'),
  r('rebar', 'Rebar tying (per column)', 'කම්බි බැඳීම (කණුවකට)', 'nos', 1650, 'core'),
  r('col9', 'Columns 9″×9″', 'කණු 9″×9″', 'linft', 385, 'core'),
  r('col11', 'Columns 11″×11″ and larger', 'කණු 11″×11″ සහ ඊට විශාල', 'linft', 490, 'core'),
  r('beam_a', 'Beam 9″×12″', 'Beam 9″×12″', 'linft', 475, 'core'),
  r('beam_b', 'Beam 9″×15″', 'Beam 9″×15″', 'linft', 560, 'core'),
  r('beam_c', 'Beam 9″×20″', 'Beam 9″×20″', 'linft', 560, 'core'),
  r('slab', 'Slab casting', 'Slab ගැසීම', 'sqft', 350, 'core'),
  r('lintel', 'Lintel 6″×6″', 'Lintel 6″×6″', 'linft', 320, 'core'),
  r('col_small', 'Small columns 6″×4″ (boundary wall)', 'කුඩා කණු 6″×4″ (තාප්පය)', 'linft', 265, 'core'),
  r('lintel_small', 'Coping lintel 6″×4″ (boundary wall)', 'තාප්පයේ උඩ lintel 6″×4″', 'linft', 265, 'core'),
  r('stair', 'Staircase (one flight set)', 'පඩිපෙළ', 'lump', 75000, 'core'),
  r('dpc', 'DPC', 'DPC', 'sqft', 135, 'core'),
  r('backfill', 'Foundation backfilling', 'අත්තිවාරම් පිරවීම', 'cft', 85, 'core'),
  r('rubble_l', 'Rubble masonry', 'කළුගල් බැඳීම', 'cft', 120, 'core'),
  r('earthfill', 'Earth filling under ground floor', 'බිම් මහල යට පස් පිරවීම', 'cft', 85, 'core'),
  r('floor_conc', 'Ground floor concrete 2½″', 'පොළොව කොන්ක්‍රීට් 2½″', 'sqft', 90, 'core'),
  r('pl_int', 'Internal plaster', 'ඇතුළත කපරාරුව', 'sqft', 125, 'walls'),
  r('pl_ext', 'External plaster', 'පිට කපරාරුව', 'sqft', 95, 'walls'),
  r('pl_ceil', 'Ceiling plaster', 'සිවිලිම කපරාරුව', 'sqft', 160, 'walls'),
  r('putty', 'Putty (2 coats + filler)', 'පොටි (2 coat + filler)', 'sqft', 50, 'finish'),
  r('paint', 'Painting', 'තීන්ත ගෑම', 'sqft', 35, 'finish'),
  r('tile_floor_l', 'Floor tiling 24″×24″', 'පොළොව ටයිල් 24″×24″', 'sqft', 130, 'finish'),
  r('tile_wall_l', 'Toilet wall tiling 12″×12″', 'වැසිකිළි බිත්ති ටයිල් 12″×12″', 'sqft', 130, 'finish'),
  r('skirting', 'Skirting tiles', 'ස්කර්ටින් ටයිල්', 'linft', 175, 'finish'),
  r('door_fix', 'Fixing door frames', 'දොර උළුවහු තැබීම', 'nos', 3750, 'open'),
  r('win_big', 'Fixing windows (8′ tall)', 'ජනෙල් තැබීම (උස 8′)', 'nos', 4700, 'open'),
  r('win_small', 'Fixing windows (small)', 'ජනෙල් තැබීම (කුඩා)', 'nos', 4200, 'open'),
  r('plumb_l', 'Plumbing labour (per toilet or kitchen)', 'නළ වැඩ ශ්‍රමය (වැසිකිළියකට/මුළුතැන්ගෙයකට)', 'nos', 30000, 'plumb'),
  r('el_light', 'Electrical: light point', 'විදුලි: ලයිට් point', 'nos', 1250, 'elec', true),
  r('el_plug', 'Electrical: 13 Amp plug point', 'විදුලි: 13A plug point', 'nos', 1400, 'elec', true),
  r('el_twoway', 'Electrical: two-way point', 'විදුලි: two-way point', 'nos', 2500, 'elec', true),
  r('el_fan', 'Electrical: fan point', 'විදුලි: පංකා point', 'nos', 1350, 'elec', true),
  r('el_15a', 'Electrical: 15 A point', 'විදුලි: 15A point', 'nos', 2500, 'elec', true),
  r('el_ext', 'Electrical: outdoor light point', 'විදුලි: බාහිර ලයිට් point', 'nos', 2000, 'elec', true),
  r('el_subdb', 'Electrical: sub D/B', 'විදුලි: උප D/B', 'nos', 5000, 'elec', true),
  r('el_db', 'Electrical: main D/B', 'විදුලි: ප්‍රධාන D/B', 'nos', 7000, 'elec', true),
  r('el_main', 'Electrical: main service cable', 'විදුලි: ප්‍රධාන සැපයුම් කේබලය', 'm', 400, 'elec', true),
  r('el_earth', 'Electrical: earth rod fitting', 'විදුලි: earth rod සවි කිරීම', 'nos', 3500, 'elec', true),
  r('el_fit', 'Electrical: light fitting', 'විදුලි: ලයිට් සවි කිරීම', 'nos', 400, 'elec', true),
  r('el_bell', 'Electrical: bell point', 'විදුලි: සීනු point', 'nos', 3000, 'elec', true),
  r('el_sunk', 'Electrical: sunk box fitting', 'විදුලි: sunk box සවි කිරීම', 'nos', 250, 'elec', true),
  r('el_switch', 'Electrical: switch / socket fitting', 'විදුලි: switch / socket සවි කිරීම', 'nos', 250, 'elec', true),
  r('el_conduit', 'Electrical: slab conduit', 'විදුලි: slab conduit දැමීම', 'sqft', 25, 'elec', true),
  r('el_net', 'Electrical: network point', 'විදුලි: network point', 'nos', 1750, 'elec', true),
  r('el_cam', 'Electrical: camera point', 'විදුලි: කැමරා point', 'nos', 4500, 'elec', true),
  r('waterproof_l', 'Waterproofing', 'Waterproofing', 'sqft', 60, 'roof'),
  r('roof_l', 'Roof covering', 'වහල සෙවිලි කිරීම', 'sqft', 150, 'roof'),
];

export const DEFAULT_WALL_UNITS: WallUnit[] = [
  // 7½″ × 4″ × 2″ brick laid flat, one brick thick (a 4″ wall). Mortar per 100 sqft at 1:5: 4″ wall less 7.2 bricks a sqft
  // leaves 8.3 cft of joints, about 12.6 cft of dry mix.
  { id: 'b4', name: { en: 'Brick wall 4″ (7½″×4″×2″ brick, single)', si: 'ගඩොල් බැම්ම 4″ (7½″×4″×2″ ගඩොල්, තනි පේළිය)' }, l: 7.5, h: 2, j: 0.5, f: 1, price: 26, mc: 1.7, ms: 10.5, lab: 115, per: 'sqft' },
  { id: 'c6', name: { en: 'Cement block 6″ (16″×8″)', si: 'සිමෙන්ති block 6″ (16″×8″)' }, l: 15.5, h: 7.5, j: 0.5, f: 1, price: 110, mc: 0.9, ms: 5.5, lab: 110, per: 'unit' },
  { id: 'c4', name: { en: 'Cement block 4″ (16″×8″)', si: 'සිමෙන්ති block 4″ (16″×8″)' }, l: 15.5, h: 7.5, j: 0.5, f: 1, price: 75, mc: 0.6, ms: 3.7, lab: 70, per: 'unit' },
];

export const BAR_LENGTHS = [6, 12] as const;
export const DEFAULT_MIXES: Mixes = { waste: 5, barLen: 6, struct: [1, 1.5, 3], floor: [1, 2, 4], screed: [1, 3, 6], mortar: [1, 5], plaster: [1, 5], tilebed: [1, 3], rubble: [1, 5] };

/** The mix cases shown in Master data: n = number of parts. */
export const MIX_CASES: { k: keyof Omit<Mixes, 'waste' | 'barLen'>; n: 2 | 3; name: L }[] = [
  { k: 'struct', n: 3, name: { en: 'Structural concrete (footings, columns, beams, slabs)', si: 'ව්‍යුහ කොන්ක්‍රීට් (පාද, කණු, beam, slab)' } },
  { k: 'floor', n: 3, name: { en: 'Ground floor concrete', si: 'බිම් මහලේ පොළොව කොන්ක්‍රීට්' } },
  { k: 'screed', n: 3, name: { en: 'Lean concrete under footings', si: 'පාද යට lean කොන්ක්‍රීට්' } },
  { k: 'mortar', n: 2, name: { en: 'Wall mortar', si: 'බැම්මේ බදාම' } },
  { k: 'plaster', n: 2, name: { en: 'Plaster (walls and ceilings)', si: 'කපරාරුව (බිත්ති සහ සිවිලිම)' } },
  { k: 'tilebed', n: 2, name: { en: 'Screed under floor tiles', si: 'පොළොව ටයිල් යට screed' } },
  { k: 'rubble', n: 2, name: { en: 'Rubble masonry mortar', si: 'කළුගල් බැම්මේ බදාම' } },
];

/** Element types a new project starts from. Sizes in inches. */
export const DEFAULT_ELEMENTS: ElementType[] = [
  { id: 'f1', kind: 'footing', name: 'Footing F1 4′×4′×14″', l: 48, b: 48, d: 14, mesh: { dia: 12, spacing: 6 }, rateKey: 'footing' },
  { id: 'stub', kind: 'column', name: 'Column stub 11″×11″', b: 11, d: 11, main: [{ dia: 16, n: 4 }], links: { dia: 6, spacing: 6 }, rateKey: 'col11' },
  { id: 'plinth', kind: 'beam', name: 'Plinth beam 9″×12″', b: 9, d: 12, deduct: 0, main: [{ dia: 12, n: 4 }], links: { dia: 6, spacing: 6 }, rateKey: 'beam_a' },
  { id: 'col', kind: 'column', name: 'Columns 9″×9″', b: 9, d: 9, main: [{ dia: 16, n: 4 }], links: { dia: 6, spacing: 6 }, rateKey: 'col9' },
  { id: 'beam_a', kind: 'beam', name: 'Beam A 9″×12″', b: 9, d: 12, deduct: 5, main: [{ dia: 12, n: 4 }], links: { dia: 6, spacing: 6 }, rateKey: 'beam_a' },
  { id: 'beam_b', kind: 'beam', name: 'Beam B 9″×15″', b: 9, d: 15, deduct: 5, main: [{ dia: 12, n: 3 }, { dia: 16, n: 2 }], links: { dia: 8, spacing: 8 }, rateKey: 'beam_b' },
  { id: 'beam_c', kind: 'beam', name: 'Beam C 9″×20″', b: 9, d: 20, deduct: 5, main: [{ dia: 16, n: 3 }, { dia: 20, n: 4 }], links: { dia: 8, spacing: 6 }, rateKey: 'beam_c' },
  { id: 'slab5', kind: 'slab', name: 'Slab 5″', b: 0, d: 5, kg: { '10': 1 }, rateKey: 'slab' },
  { id: 'slab4', kind: 'slab', name: 'Balcony and canopy slab 4″', b: 0, d: 4, kg: { '10': 0.7 }, rateKey: 'slab' },
  { id: 'lintel', kind: 'lintel', name: 'Lintel 6″×6″', b: 6, d: 6, main: [{ dia: 10, n: 2 }], links: { dia: 6, spacing: 6 }, rateKey: 'lintel' },
];

export function defaultMaster(): MasterData {
  return JSON.parse(JSON.stringify({
    materials: DEFAULT_MATERIALS,
    rateCards: [{ id: 'default', name: 'Standard contractor rates', note: 'Based on a contractor price list and an electrician price list, 2026.', rates: DEFAULT_RATES }],
    wallUnits: DEFAULT_WALL_UNITS,
    mixes: DEFAULT_MIXES,
    contingency: 10,
    elementPresets: DEFAULT_ELEMENTS,
  }));
}

/* ---------- measured quantities other than element types ---------- */
export type TkGroup = 'structure' | 'earth' | 'walls' | 'plaster' | 'tiling' | 'openings' | 'plumbing' | 'electrical' | 'roof' | 'steel';
export type TkDef = { k: string; g: TkGroup; u: Unit; name: L; on: StageKind[]; hint?: string };
const F: StageKind[] = ['foundation'], FL: StageKind[] = ['floor'], ALL: StageKind[] = ['foundation', 'floor', 'roof', 'wall'], UP: StageKind[] = ['floor', 'roof'], UPW: StageKind[] = ['floor', 'roof', 'wall'];
const tk = (k: string, g: TkGroup, u: Unit, en: string, si: string, on: StageKind[], hint?: string): TkDef => ({ k, g, u, name: { en, si }, on, hint });

export const TK_GROUPS: { id: TkGroup; name: L }[] = [
  { id: 'structure', name: { en: 'Structure', si: 'ව්‍යුහය' } },
  { id: 'earth', name: { en: 'Earthwork and ground floor', si: 'පස් වැඩ සහ බිම් මහල' } },
  { id: 'walls', name: { en: 'Walls', si: 'බිත්ති' } },
  { id: 'plaster', name: { en: 'Plaster and painting', si: 'කපරාරු සහ තීන්ත' } },
  { id: 'tiling', name: { en: 'Tiling', si: 'ටයිල්' } },
  { id: 'openings', name: { en: 'Doors and windows', si: 'දොර ජනෙල්' } },
  { id: 'plumbing', name: { en: 'Plumbing', si: 'නළ වැඩ' } },
  { id: 'electrical', name: { en: 'Electrical', si: 'විදුලි වැඩ' } },
  { id: 'roof', name: { en: 'Roof and railings', si: 'වහල සහ railings' } },
  { id: 'steel', name: { en: 'Steel outside the element types', si: 'මූලාංග වර්ගවලට අයත් නැති යකඩ' } },
];

export const TK_DEFS: TkDef[] = [
  tk('conc_other', 'structure', 'cft', 'Other structural concrete (stairs, tank slab, anything not typed above)', 'වෙනත් ව්‍යුහ කොන්ක්‍රීට් (පඩිපෙළ, tank slab ආදිය)', ALL),
  tk('fw_other', 'structure', 'sqft', 'Other shuttering (footings, plinth beams)', 'වෙනත් shuttering (පාද, plinth beam)', ALL),
  tk('col_count', 'structure', 'nos', 'Columns (number, for rebar tying)', 'කණු ගණන (කම්බි බැඳීමට)', ALL),
  tk('stairs', 'structure', 'nos', 'Staircase flights to the next floor', 'ඊළඟ මහලට පඩිපෙළ', FL),
  tk('excav', 'earth', 'cft', 'Excavation', 'කැණීම', F),
  tk('rubble', 'walls', 'cft', 'Rubble masonry (stone in cement mortar)', 'කළුගල් බැම්ම (සිමෙන්ති බදාමයෙන්)', F),
  tk('lean', 'earth', 'sqft', 'Lean concrete 3″ under footings', 'පාද යට lean කොන්ක්‍රීට් 3″', F),
  tk('conc_screed', 'earth', 'cft', 'Lean concrete (volume, if measured in cft)', 'Lean කොන්ක්‍රීට් (cft වලින් මැන්නොත්)', F),
  tk('backfill', 'earth', 'cft', 'Foundation backfilling', 'අත්තිවාරම් පිරවීම', F),
  tk('fill', 'earth', 'cft', 'Earth filling under the ground floor', 'බිම් මහල යට පස් පිරවීම', F),
  tk('dpc', 'earth', 'sqft', 'DPC', 'DPC', F),
  tk('floor_conc_area', 'earth', 'sqft', 'Ground floor concrete 2½″', 'බිම් මහලේ පොළොව කොන්ක්‍රීට් 2½″', F),
  tk('conc_floor', 'earth', 'cft', 'Ground floor concrete (volume, if measured in cft)', 'පොළොව කොන්ක්‍රීට් (cft වලින් මැන්නොත්)', F),
  tk('wall', 'walls', 'sqft', 'Walls, net of doors and windows', 'බිත්ති (දොර ජනෙල් අඩු කර)', UPW),
  tk('pl_int', 'plaster', 'sqft', 'Internal plaster', 'ඇතුළත කපරාරුව', UPW),
  tk('pl_ext', 'plaster', 'sqft', 'External plaster', 'පිට කපරාරුව', UPW),
  tk('pl_ceil', 'plaster', 'sqft', 'Ceiling plaster', 'සිවිලිම කපරාරුව', UP),
  tk('tile_f', 'tiling', 'sqft', 'Floor tiles', 'පොළොව ටයිල්', UP),
  tk('tile_w', 'tiling', 'sqft', 'Toilet wall tiles', 'වැසිකිළි බිත්ති ටයිල්', UP),
  tk('skirt', 'tiling', 'linft', 'Skirting', 'ස්කර්ටින්', UP),
  tk('main_door', 'openings', 'nos', 'Main door', 'ප්‍රධාන දොර', FL),
  tk('doors', 'openings', 'nos', 'Other doors', 'අනෙක් දොර', UP),
  tk('win_area', 'openings', 'sqft', 'Windows (total area)', 'ජනෙල් (මුළු වර්ගඵලය)', UP),
  tk('win_big', 'openings', 'nos', 'Tall windows (about 8′)', 'උස ජනෙල් (අඩි 8 පමණ)', UP),
  tk('win_small', 'openings', 'nos', 'Small windows', 'කුඩා ජනෙල්', UP),
  tk('toilets', 'plumbing', 'nos', 'Toilets / bathrooms', 'වැසිකිළි / නාන කාමර', UP),
  tk('commode', 'plumbing', 'nos', 'Commodes', 'Commode', UP),
  tk('basin', 'plumbing', 'nos', 'Wash basins', 'Wash basin', UP),
  tk('shower', 'plumbing', 'nos', 'Shower sets', 'Shower set', UP),
  tk('sink', 'plumbing', 'nos', 'Kitchen sinks', 'මුළුතැන්ගෙයි sink', UP),
  tk('septic', 'plumbing', 'nos', 'Septic tank + soakage pit', 'Septic tank + soakage pit', FL),
  tk('tank', 'plumbing', 'nos', 'Water tanks', 'ජල ටැංකි', UP),
  tk('el_light', 'electrical', 'nos', 'Light points', 'ලයිට් point', UP),
  tk('el_plug', 'electrical', 'nos', '13 Amp plug points', '13A plug point', UP),
  tk('el_twoway', 'electrical', 'nos', 'Two-way points', 'Two-way point', UP),
  tk('el_fan', 'electrical', 'nos', 'Fan points', 'පංකා point', UP),
  tk('el_15a', 'electrical', 'nos', '15 Amp points (AC, water heater)', '15A point (AC, water heater)', UP),
  tk('el_ext', 'electrical', 'nos', 'Outdoor light points (garden, boundary)', 'බාහිර ලයිට් point (වත්ත, තාප්පය)', UP),
  tk('el_bell', 'electrical', 'nos', 'Bell points', 'සීනු point', UP),
  tk('el_net', 'electrical', 'nos', 'Network points', 'Network point', UP),
  tk('el_cam', 'electrical', 'nos', 'Camera points', 'කැමරා point', UP),
  tk('el_sunk', 'electrical', 'nos', 'Sunk boxes', 'Sunk box', UP),
  tk('el_switch', 'electrical', 'nos', 'Switches and sockets to fit', 'සවි කරන switch / socket', UP),
  tk('el_db', 'electrical', 'nos', 'Main distribution board', 'ප්‍රධාන D/B', UP),
  tk('el_subdb', 'electrical', 'nos', 'Sub distribution boards', 'උප D/B', UP),
  tk('el_main', 'electrical', 'm', 'Main service cable', 'ප්‍රධාන සැපයුම් කේබලය', UP),
  tk('el_earth', 'electrical', 'nos', 'Earth rods', 'Earth rod', UP),
  tk('railing', 'roof', 'linft', 'Railings and handrails', 'Railings සහ handrail', UP),
  tk('waterproof', 'roof', 'sqft', 'Waterproofing (roof slab, terrace, toilets)', 'Waterproofing (වහල slab, terrace, වැසිකිළි)', UP),
  tk('roof_area', 'roof', 'sqft', 'Roof covering (sheets or tiles on a frame)', 'වහල ආවරණය (රාමුවක් මත)', UP),
  tk('so_8', 'steel', 'kg', 'Other steel T8', 'වෙනත් යකඩ T8', ALL),
  tk('so_10', 'steel', 'kg', 'Other steel T10', 'වෙනත් යකඩ T10', ALL),
  tk('so_12', 'steel', 'kg', 'Other steel T12', 'වෙනත් යකඩ T12', ALL),
  tk('so_16', 'steel', 'kg', 'Other steel T16', 'වෙනත් යකඩ T16', ALL),
  tk('so_20', 'steel', 'kg', 'Other steel T20', 'වෙනත් යකඩ T20', ALL),
  tk('so_25', 'steel', 'kg', 'Other steel T25', 'වෙනත් යකඩ T25', ALL),
  tk('so_6', 'steel', 'kg', 'Other steel R6', 'වෙනත් යකඩ R6', ALL),
];

/* ---------- the standard rows a stage gets, each following a calculated quantity ---------- */
export type StdRow = { list: 'mat' | 'lab'; auto: string; link: string; on: StageKind[] };
const sm = (auto: string, link: string, on: StageKind[] = ALL): StdRow => ({ list: 'mat', auto, link, on });
const sl = (auto: string, link: string, on: StageKind[] = ALL): StdRow => ({ list: 'lab', auto, link, on });

export const STD_MAT: StdRow[] = [
  sm('cement', 'cement'), sm('sand', 'sand'), sm('metal', 'metal'), sm('brick', 'brick'), sm('formwork', 'formwork'),
  sm('r6', 'r6'), sm('t8', 't8'), sm('t10', 't10'), sm('t12', 't12'), sm('t16', 't16'), sm('t20', 't20'), sm('t25', 't25'), sm('wire', 'wire'),
  sm('rubble_stone', 'rubble'), sm('tk:fill', 'earth'), sm('tk:dpc', 'dpc_mat'),
  sm('tile_floor', 'tile_floor'), sm('tile_wall', 'tile_wall'), sm('paint_int', 'paint_int'), sm('paint_ext', 'paint_ext'),
  sm('tk:win_area', 'window'), sm('tk:main_door', 'main_door'), sm('tk:doors', 'door'),
  sm('tk:commode', 'commode'), sm('tk:basin', 'basin'), sm('tk:shower', 'shower'), sm('tk:toilets', 'toilet_acc'), sm('tk:sink', 'sink'),
  sm('wet', 'plumb_supply'), sm('wet', 'plumb_waste'), sm('tk:septic', 'septic'), sm('tk:tank', 'tank'),
  sm('wire15', 'wire15'), sm('wire25', 'wire25'), sm('wire4', 'wire4'), sm('el_conduits', 'conduit_pt'),
  sm('tk:el_plug', 'socket13'), sm('tk:el_15a', 'socket15'), sm('el_switches', 'switch_plate'), sm('el_lightpts', 'light_point'),
  sm('tk:el_ext', 'elec_ext'), sm('el_lv', 'elec_lv'), sm('tk:el_db', 'elec_db'), sm('tk:el_subdb', 'elec_subdb'), sm('tk:el_main', 'cable_main'), sm('el_fit', 'light_fit'),
  sm('tk:railing', 'railing'), sm('tk:waterproof', 'waterproof_mat'), sm('tk:roof_area', 'roof_mat'),
];
/** `lab:*` rows for element types are added between `lean` and `rebar`. */
export const STD_LAB_HEAD: StdRow[] = [sl('tk:excav', 'excav'), sl('lean_area', 'lean')];
export const STD_LAB: StdRow[] = [
  sl('tk:col_count', 'rebar'), sl('tk:stairs', 'stair'), sl('tk:dpc', 'dpc'), sl('rubble', 'rubble_l', F), sl('tk:backfill', 'backfill'), sl('tk:fill', 'earthfill'), sl('tk:floor_conc_area', 'floor_conc'),
  sl('wall_l', 'wall'), sl('doors_all', 'door_fix'), sl('tk:win_big', 'win_big'), sl('tk:win_small', 'win_small'),
  sl('pl_int', 'pl_int'), sl('pl_ext', 'pl_ext'), sl('pl_ceil', 'pl_ceil'), sl('putty', 'putty'), sl('paint', 'paint'),
  sl('tile_f', 'tile_floor_l'), sl('tile_w', 'tile_wall_l'), sl('skirt', 'skirting'), sl('wet', 'plumb_l'),
  sl('tk:el_light', 'el_light'), sl('tk:el_plug', 'el_plug'), sl('tk:el_twoway', 'el_twoway'), sl('tk:el_fan', 'el_fan'), sl('tk:el_db', 'el_db'), sl('tk:el_main', 'el_main'),
  sl('tk:el_earth', 'el_earth'), sl('el_fit', 'el_fit'), sl('tk:el_bell', 'el_bell'), sl('tk:el_sunk', 'el_sunk'), sl('tk:el_switch', 'el_switch'), sl('conduit', 'el_conduit'),
  sl('tk:el_net', 'el_net'), sl('tk:el_cam', 'el_cam'), sl('tk:el_15a', 'el_15a'), sl('tk:el_ext', 'el_ext'), sl('tk:el_subdb', 'el_subdb'), sl('tk:waterproof', 'waterproof_l'), sl('tk:roof_area', 'roof_l'),
];
