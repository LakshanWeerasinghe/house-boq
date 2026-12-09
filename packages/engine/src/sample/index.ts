import legacy from './legacy-house.json' with { type: 'json' };
import { legacyToWorksheet } from '../model.ts';
import type { Worksheet } from '../types.ts';

/** The three-storey brick house the calculator was first built for, as a ready-made worksheet. */
export function sampleWorksheet(): Worksheet { return legacyToWorksheet(JSON.parse(JSON.stringify(legacy))); }
export const legacyHouse = legacy;
