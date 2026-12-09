import type { BuildingModel, Payment, Worksheet } from './types.ts';

/*
 * Shape checks for documents that arrive over the API or from an import file. They check the structure the
 * calculation depends on, not every field, so data saved by older versions still passes.
 */
const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);

export function isBuildingModel(x: unknown): x is BuildingModel {
  return isObj(x) && typeof x.floors === 'number' && Array.isArray(x.elements) && Array.isArray(x.stages)
    && x.stages.every(s => isObj(s) && typeof s.id === 'string');
}

export function isWorksheet(x: unknown): x is Worksheet {
  return isBuildingModel(x) && Array.isArray((x as Worksheet).materials) && Array.isArray((x as Worksheet).rates);
}

export function isPayment(x: unknown): x is Payment {
  return isObj(x) && typeof x.id === 'string' && typeof x.amount === 'number' && Number.isFinite(x.amount)
    && (x.type === 'mat' || x.type === 'lab');
}
