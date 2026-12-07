/** A name in English and (optionally) Sinhala. */
export type L = { en: string; si?: string };
export type Lang = 'en' | 'si';

export type Unit = 'nos' | 'bags' | 'cft' | 'cube' | 'sqft' | 'linft' | 'm' | 'kg' | 'bars' | 'lump' | 'coil';
export type Cat = 'core' | 'walls' | 'finish' | 'open' | 'roof' | 'plumb' | 'elec' | 'metal';

/* ---------- master data ---------- */
export type Material = { key: string; name: L; unit: Unit; price: number; cat: Cat };
export type Rate = { key: string; name: L; unit: Unit; rate: number; cat: Cat; flat?: boolean };
export type RateCard = { id: string; name: string; note?: string; rates: Rate[] };
export type WallUnit = {
  id: string; name: L;
  /** face length, face height and joint, in inches */
  l: number; h: number; j: number;
  /** skins: units across the wall thickness */
  f: number;
  price: number;
  /** cement bags and sand cft per 100 sqft of wall at 1:5 */
  mc: number; ms: number;
  /** labour rate, charged per sqft of wall or per unit laid */
  lab: number; per: 'sqft' | 'unit';
};
export type Mixes = {
  waste: number;
  /** length steel bars are bought in, in metres (6 or 12); missing means 12, as older data was priced */
  barLen?: number;
  struct: number[]; floor: number[]; screed: number[];
  mortar: number[]; plaster: number[]; tilebed: number[];
  /** mortar of rubble masonry; missing means 1:5 */
  rubble?: number[];
};
export type MasterData = {
  materials: Material[];
  rateCards: RateCard[];
  wallUnits: WallUnit[];
  mixes: Mixes;
  contingency: number;
  elementPresets: ElementType[];
};

/* ---------- building model ---------- */
export type ElementKind = 'footing' | 'column' | 'beam' | 'slab' | 'lintel';
export type ElementType = {
  id: string; kind: ElementKind; name: string;
  /** inches. footing: l × b plan and d deep. column, beam, lintel: b wide × d deep. slab: d thick. */
  l?: number; b: number; d: number;
  /** beams: the slab thickness that is already counted in the slab (inches) */
  deduct?: number;
  /** main bars along the member */
  main?: { dia: number; n: number }[];
  /** links / stirrups */
  links?: { dia: number; spacing: number } | null;
  /** footings: bottom mesh, both ways */
  mesh?: { dia: number; spacing: number } | null;
  /** slabs: steel in kg per sqft, by bar size */
  kg?: Record<string, number>;
  /** key of the labour rate that builds it */
  rateKey: string;
};

export type Row = {
  id: string; cat: Cat; name: L; unit: Unit; qty: number; rate: number;
  /** material price link */
  key?: string;
  /** labour rate link */
  lkey?: string;
  /** name of the calculated quantity this row follows */
  auto?: string;
  /** true: the quantity is typed by hand even though the row has `auto` */
  manual?: boolean;
  /** true: no upper-floor uplift (the electrician's price list) */
  flat?: boolean;
};

export type StageKind = 'foundation' | 'floor' | 'roof' | 'wall';
export type Stage = {
  id: string; kind: StageKind; name: L;
  /** labour uplift in percent for work on this stage */
  uplift: number;
  /** floor area in sqft (reference and cost per sqft) */
  area: number;
  /** quantity of each element type built in this stage: lin ft, sqft or nos */
  qty: Record<string, number>;
  /** every other measured quantity (see TK_DEFS) */
  tk: Record<string, number>;
  mat: Row[]; lab: Row[];
  /** calculated rows the user deleted (`mat:auto|key` or `lab:auto|lkey`); they are not added back */
  removed?: string[];
};

/** The measured building: stages, element types and their rows. A project owns one. */
export type BuildingModel = {
  /** what is built: a house (the default) or a boundary wall */
  kind?: 'house' | 'boundary';
  /** a boundary wall's measurements, from which its stages are filled */
  boundary?: BoundaryInput;
  /** mixes a new worksheet of this model uses instead of master data's (a boundary wall uses 1:2:4 concrete and 1:6 block mortar) */
  mixes?: Partial<Mixes>;
  /** wall unit a new worksheet of this model selects */
  wallUnit?: string;
  floors: number;
  elements: ElementType[];
  stages: Stage[];
  seq: number;
  /** free notes: assumptions made while measuring */
  notes?: string;
};

/** A boundary wall: an L-shaped or stepped rubble base with a block wall, small columns and a coping lintel on it. Sizes in inches unless marked ft. */
export type BoundaryInput = {
  /** total length of the wall, ft */
  length: number;
  /** rubble base: bottom course width × depth, then the upper part width × height */
  baseW: number; baseD: number; upperW: number; upperH: number;
  /** block wall height above the rubble, below the lintel */
  blockH: number;
  /** ft of the length with no blockwork: gates, openings */
  openings: number;
  /** sqft of extra blockwork: returns, cross walls, panels over doors */
  extraWall: number;
  /** columns: number, section and height (ft, including the part inside the rubble) */
  cols: number; colB: number; colD: number; colH: number;
  /** coping lintel section */
  linB: number; linD: number;
  /** main bars in each column and in the lintel: size (mm) and number; link spacing */
  bar: number; bars: number; linkCol: number; linkLin: number;
  /** cft; 0 when already done */
  excav: number; backfill: number;
  /** sqft of plaster, both faces counted; 0 for none */
  plaster: number;
};

export type Payment = { id: string; date: string; stage: string; type: 'mat' | 'lab'; amount: number; note?: string };

/** A priced copy of the building model. Prices and rates are a snapshot of master data. */
export type Worksheet = BuildingModel & {
  v: number;
  contingency: number;
  materials: Material[];
  rates: Rate[];
  rateCard: { id: string; name: string };
  wall: { sel: string; types: WallUnit[] };
  mix: Mixes;
  /** each bathroom, for the per-bathroom costs in Work costs; the stage tables keep their own rows */
  bathrooms?: Bathroom[];
};

/**
 * A bathroom: what goes into it, priced from the worksheet's own prices and rates. `fittings` maps a material key
 * (commode, basin, shower, toilet_acc, bathtub…) to a count. `pipes` and `labour` are its share of the floor's
 * plumbing pipes and plumbing labour, in rupees.
 */
export type Bathroom = {
  id: string; name: string; stage: string;
  fittings: Record<string, number>;
  wallTile: number; floorTile: number; heater: boolean;
  pipes: number; labour: number;
};

/* ---------- agent proposal ---------- */
export type Confidence = 'high' | 'medium' | 'low';
export type ProposalValue = { key: string; value: number; source?: string; confidence?: Confidence; note?: string };
export type ProposalElement = {
  id: string; kind: ElementKind; name: string; l?: number; b: number; d: number;
  main?: { dia: number; n: number }[]; links?: { dia: number; spacing: number } | null; mesh?: { dia: number; spacing: number } | null;
  kgPerSqft?: number; steelDia?: number;
  source?: string; confidence?: Confidence; note?: string;
};
export type ProposalStage = {
  id: string; name?: string; area?: number;
  elements: { id: string; qty: number; source?: string; confidence?: Confidence; note?: string }[];
  values: ProposalValue[];
};
export type Proposal = {
  summary: string; floors: number;
  elements: ProposalElement[];
  stages: ProposalStage[];
  assumptions: string[];
  missing: string[];
};
