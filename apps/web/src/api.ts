import type { BuildingModel, MasterData, Payment, Proposal, StandardDiff, Worksheet } from '@house-boq/engine';

export type Profile = { id: string; name: string; createdAt: number; projects?: number };
export type FilePage = { name: string; w: number; h: number; tiles: string[] };
export type FileRec = { id: string; name: string; kind: 'pdf' | 'image'; size: number; pages: FilePage[]; uploadedAt: number };
export type Project = {
  id: string; profileId: string; name: string; note?: string; createdAt: number; updatedAt: number;
  model: BuildingModel; files: FileRec[]; proposal?: Proposal | null; proposalRun?: string | null; proposalAt?: number | null; payments: Payment[];
};
export type ProjectSummary = { id: string; profileId: string; name: string; note?: string; updatedAt: number; floors: number; kind: 'house' | 'boundary'; length: number; files: number; worksheets: number; total: number; hasProposal: boolean };
export type SheetSummary = { id: string; projectId: string; name: string; createdAt: number; updatedAt: number; total: number };
export type SheetDoc = SheetSummary & { data: Worksheet };
export type RunLog = { t: number; kind: 'info' | 'read' | 'say' | 'error' | 'done'; text: string };
export type Run = { id: string; projectId: string; status: 'preparing' | 'running' | 'done' | 'failed' | 'cancelled'; startedAt: number; endedAt?: number; log: RunLog[]; error?: string; costUsd?: number };

/* The admin session: a token from the admin PIN, kept for this browser tab only. */
const TOKEN_KEY = 'boq.admin';
export function adminToken() { try { return sessionStorage.getItem(TOKEN_KEY) || ''; } catch { return ''; } }
export function setAdminToken(tok: string) { try { if (tok) sessionStorage.setItem(TOKEN_KEY, tok); else sessionStorage.removeItem(TOKEN_KEY); } catch { /* storage may be blocked */ } }

/* the assistant */
export type ChatAttachment = { id: string; name: string; kind: 'pdf' | 'image'; size: number; pages: FilePage[]; text?: string };
export type ChatMessage = {
  id: string; role: 'user' | 'assistant'; text: string; at: number; command?: string; attachments?: string[];
  status?: 'running' | 'done' | 'failed' | 'cancelled'; log?: RunLog[]; changes?: string[];
  totalBefore?: number; totalAfter?: number; result?: Worksheet | BuildingModel | null; applied?: boolean; error?: string;
};
export type Chat = { id: string; target: { kind: 'worksheet' | 'project'; id: string }; title: string; messages: ChatMessage[]; attachments: ChatAttachment[]; running: boolean };
export type Skill = { name: string; command: string; description: string; targets: ('worksheet' | 'building')[]; hint: string; readonly: boolean };

export type AdminStatus = { pinSet: boolean; locked: boolean; admin: boolean };
export type AdminProfile = { id: string; name: string; projects: number; prices: number; other: number; previousAt: number | null };

/** An error answered by the server (status > 0) or a server that could not be reached (status 0). */
export class ApiError extends Error {
  constructor(message: string, readonly status: number) { super(message); this.name = 'ApiError'; }
}

async function req<T>(method: string, url: string, body?: unknown): Promise<T> {
  const init: RequestInit = { method }, headers: Record<string, string> = {}, tok = adminToken();
  if (tok) headers['x-admin-token'] = tok;
  if (body instanceof FormData) init.body = body;
  else if (body !== undefined) { init.body = JSON.stringify(body); headers['content-type'] = 'application/json'; }
  init.headers = headers;
  let res: Response;
  try { res = await fetch('/api' + url, init); }
  catch { throw new ApiError('The House BOQ server is not reachable. Is it still running?', 0); }
  const text = await res.text();
  let data: unknown = null; try { data = text ? JSON.parse(text) : null; } catch { /* not json */ }
  const msg = data && typeof data === 'object' && 'error' in data ? String((data as { error: unknown }).error) : '';
  if (!res.ok) throw new ApiError(msg || `${res.status} ${res.statusText}`, res.status);
  return data as T;
}
const get = <T,>(u: string) => req<T>('GET', u);
/** encodes an id for use in a path */
const e = encodeURIComponent;

export const api = {
  profiles: () => get<Profile[]>('/profiles'),
  createProfile: (name: string, sample: boolean) => req<Profile>('POST', '/profiles', { name, sample }),
  renameProfile: (id: string, name: string) => req<Profile>('PATCH', `/profiles/${e(id)}`, { name }),
  deleteProfile: (id: string) => req('DELETE', `/profiles/${e(id)}`),
  exportProfile: (id: string) => get<unknown>(`/profiles/${e(id)}/export`),
  importProfile: (data: unknown) => req<Profile>('POST', '/import', data),
  master: (id: string) => get<MasterData>(`/profiles/${e(id)}/master`),
  saveMaster: (id: string, m: MasterData) => req<MasterData>('PUT', `/profiles/${e(id)}/master`, m),
  resetMaster: (id: string) => req<MasterData>('POST', `/profiles/${e(id)}/master/reset`),
  projects: (id: string) => get<ProjectSummary[]>(`/profiles/${e(id)}/projects`),
  createProject: (id: string, body: { name?: string; floors?: number; kind?: 'house' | 'boundary'; sample?: boolean | 'boundary' }) => req<Project>('POST', `/profiles/${e(id)}/projects`, body),
  project: (id: string) => get<Project>(`/projects/${e(id)}`),
  patchProject: (id: string, body: Partial<Pick<Project, 'name' | 'note' | 'model' | 'payments' | 'proposal'>>) => req<Project>('PATCH', `/projects/${e(id)}`, body),
  deleteProject: (id: string) => req('DELETE', `/projects/${e(id)}`),
  upload: (id: string, file: File) => { const fd = new FormData(); fd.append('files', file, file.name); return req<{ files: FileRec[]; failed: { name: string; error: string }[] }>('POST', `/projects/${e(id)}/files`, fd); },
  deleteFile: (id: string, fid: string) => req<{ files: FileRec[] }>('DELETE', `/projects/${e(id)}/files/${e(fid)}`),
  pageUrl: (id: string, name: string) => `/api/projects/${e(id)}/pages/${encodeURIComponent(name)}`,
  startRun: (id: string, hint: string) => req<Run>('POST', `/projects/${e(id)}/runs`, { hint }),
  latestRun: (id: string) => get<Run | null>(`/projects/${e(id)}/runs/latest`),
  cancelRun: (id: string) => req('POST', `/runs/${e(id)}/cancel`),
  sheets: (id: string) => get<SheetSummary[]>(`/projects/${e(id)}/worksheets`),
  createSheet: (id: string, body: { name: string; rateCardId?: string; data?: Worksheet }) => req<SheetDoc>('POST', `/projects/${e(id)}/worksheets`, body),
  sheet: (id: string) => get<SheetDoc>(`/worksheets/${e(id)}`),
  saveSheet: (id: string, body: { name?: string; data?: Worksheet }) => req<SheetDoc>('PUT', `/worksheets/${e(id)}`, body),
  deleteSheet: (id: string) => req('DELETE', `/worksheets/${e(id)}`),
  /* admin */
  adminStatus: () => get<AdminStatus>('/admin/status'),
  adminLogin: (pin: string) => req<{ token: string }>('POST', '/admin/login', { pin }),
  adminLogout: () => req('POST', '/admin/logout'),
  adminSettings: (body: { locked?: boolean; pin?: string | null }) => req<AdminStatus & { token?: string }>('PUT', '/admin/settings', body),
  standard: () => get<MasterData>('/admin/master'),
  saveStandard: (m: MasterData) => req<MasterData>('PUT', '/admin/master', m),
  resetStandard: () => req<MasterData>('POST', '/admin/master/reset'),
  standardFrom: (profileId: string) => req<MasterData>('POST', `/admin/master/from/${e(profileId)}`),
  adminProfiles: () => get<AdminProfile[]>('/admin/profiles'),
  adminDiff: (profileId: string) => get<StandardDiff[]>(`/admin/profiles/${e(profileId)}/diff`),
  push: (ids: string[], mode: 'prices' | 'replace') => req<{ updated: number }>('POST', '/admin/push', { ids, mode }),
  undoPush: (profileId: string) => req('POST', `/admin/profiles/${e(profileId)}/undo`),
  skills: () => get<Skill[]>('/assistant/skills'),
  chat: (kind: 'worksheet' | 'project', id: string) => get<Chat>(`/chats?kind=${kind}&id=${e(id)}`),
  newChat: (id: string) => req<Chat>('DELETE', `/chats/${e(id)}`),
  attach: (id: string, files: File[]) => { const fd = new FormData(); files.forEach(f => fd.append('files', f, f.name || 'screenshot.png')); return req<{ chat: Chat; failed: { name: string; error: string }[] }>('POST', `/chats/${e(id)}/attachments`, fd); },
  unattach: (id: string, aid: string) => req<Chat>('DELETE', `/chats/${e(id)}/attachments/${e(aid)}`),
  sendChat: (id: string, body: { text: string; command?: string; base: Worksheet | BuildingModel }) => req<Chat>('POST', `/chats/${e(id)}/messages`, body),
  chatApplied: (id: string, mid: string, applied: boolean) => req('POST', `/chats/${e(id)}/messages/${e(mid)}/applied`, { applied }),
  stopChat: (id: string) => req('POST', `/chats/${e(id)}/cancel`),
};

/** Offers a file made in the page for saving. */
export function saveFile(name: string, data: BlobPart, type: string) {
  const url = URL.createObjectURL(new Blob([data], { type })), a = document.createElement('a');
  a.href = url; a.download = name; document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 2000);
}
