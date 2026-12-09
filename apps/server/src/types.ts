import type { BuildingModel, MasterData, Payment, Proposal, Worksheet } from '@house-boq/engine';

export type Profile = { id: string; name: string; createdAt: number };
export type FilePage = { name: string; w: number; h: number; tiles: string[] };
export type FileRec = { id: string; name: string; kind: 'pdf' | 'image'; size: number; stored: string; pages: FilePage[]; uploadedAt: number };
export type Project = {
  id: string; profileId: string; name: string; note?: string; createdAt: number; updatedAt: number;
  model: BuildingModel; files: FileRec[];
  /** the agent's latest proposal, waiting for review */
  proposal?: Proposal | null; proposalRun?: string | null; proposalAt?: number | null;
  payments: Payment[];
};
export type WorksheetDoc = { id: string; projectId: string; name: string; createdAt: number; updatedAt: number; total: number; data: Worksheet };
export type RunLog = { t: number; kind: 'info' | 'read' | 'say' | 'error' | 'done'; text: string };
export type Run = {
  id: string; projectId: string; status: 'preparing' | 'running' | 'done' | 'failed' | 'cancelled';
  startedAt: number; endedAt?: number; log: RunLog[]; proposal?: Proposal | null; error?: string; costUsd?: number; turns?: number; hint?: string;
};
export type { MasterData };
