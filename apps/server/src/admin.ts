import { clone, compareMasters, defaultMaster, isMasterData, pushPrices, upgradeMaster, type MasterData } from '@house-boq/engine';
import { Hono, type Context } from 'hono';
import { randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { store } from './store.ts';
import type { Profile, Project } from './types.ts';

/*
 * Admin: the standard master data, pushing it to profiles, and the settings that guard master data.
 *
 * There are no logins in this app. An optional admin PIN keeps the Admin area, and (when profiles are locked)
 * changes to a profile's master data, behind one more step. It is a guard against accidental changes on a
 * shared computer, not security against someone with access to the data folder.
 */

type Settings = { locked?: boolean; pinHash?: string; salt?: string };
const settings = (): Settings => store.get<Settings>('settings', 'admin') || {};
const saveSettings = (s: Settings) => store.put('settings', 'admin', null, s);

/** The master data every new profile starts from and "Reset to defaults" restores. Until an admin edits it, the built-in defaults. */
export function standardMaster(): MasterData {
  const m = store.get<MasterData>('standard', 'master');
  if (!m) return defaultMaster();
  return upgradeMaster(m) ? store.put('standard', 'master', null, m) : m;
}
export function profileMaster(profileId: string): MasterData {
  const m = store.get<MasterData>('master', profileId);
  if (!m) return store.put('master', profileId, null, standardMaster());
  // master data saved by an older version: add the materials, rates and mixes it lacks
  return upgradeMaster(m) ? store.put('master', profileId, null, m) : m;
}
/** Saves a profile's master data. An admin change keeps the version it replaces, so it can be undone. */
export function saveProfileMaster(profileId: string, m: MasterData, keepPrevious = false): MasterData {
  if (keepPrevious) { const cur = store.get<MasterData>('master', profileId); if (cur) store.put('masterPrev', profileId, null, { at: Date.now(), master: cur }); }
  return store.put('master', profileId, null, m);
}

/* ---------- PIN and sessions ---------- */
const tokens = new Set<string>();
const hash = (pin: string, salt: string) => scryptSync(pin, salt, 32).toString('hex');
function pinOk(pin: string) {
  const s = settings(); if (!s.pinHash || !s.salt) return true;
  const a = Buffer.from(hash(pin, s.salt), 'hex'), b = Buffer.from(s.pinHash, 'hex');
  return a.length === b.length && timingSafeEqual(a, b);
}
/** True when the request may do admin things: no PIN is set, or it carries a token from a correct PIN. */
export function isAdmin(c: Context) {
  if (!settings().pinHash) return true;
  const tok = c.req.header('x-admin-token'); return !!tok && tokens.has(tok);
}
/** Profiles may change their own master data unless an admin locked it. */
export function mayEditProfileMaster(c: Context) { return !settings().locked || isAdmin(c); }

/** Forgotten PIN: start the app once with BOQ_RESET_ADMIN_PIN=1. */
if (process.env.BOQ_RESET_ADMIN_PIN === '1') {
  const s = settings(); delete s.pinHash; delete s.salt; saveSettings(s);
  console.log('Admin PIN removed (BOQ_RESET_ADMIN_PIN=1).');
}

const bad = (c: Context, msg: string, code: 400 | 401 | 403 | 404 = 400) => c.json({ error: msg }, code);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

export const admin = new Hono();

/* open to everyone: whether a PIN is needed, whether profiles are locked, and signing in */
admin.get('/status', c => { const s = settings(); return c.json({ pinSet: !!s.pinHash, locked: !!s.locked, admin: isAdmin(c) }); });
/* wrong PINs: after 5 in a row, sign-in pauses for 30 seconds, so a short PIN cannot be guessed quickly */
let failures = 0, pausedUntil = 0;
admin.post('/login', async c => {
  const b = await c.req.json().catch(() => ({}));
  if (Date.now() < pausedUntil) return c.json({ error: 'Too many wrong PINs. Wait half a minute and try again.' }, 429);
  if (!pinOk(String(b.pin ?? ''))) {
    if (++failures >= 5) { failures = 0; pausedUntil = Date.now() + 30_000; }
    await wait(600); return bad(c, 'That PIN is not right.', 401);
  }
  failures = 0;
  const tok = randomBytes(24).toString('hex'); tokens.add(tok); return c.json({ token: tok });
});
admin.post('/logout', c => { const tok = c.req.header('x-admin-token'); if (tok) tokens.delete(tok); return c.json({ ok: true }); });

/* everything else needs the PIN, when one is set */
admin.use('*', async (c, next) => { if (!isAdmin(c)) return bad(c, 'Enter the admin PIN first.', 401); await next(); });

admin.put('/settings', async c => {
  const b = await c.req.json().catch(() => ({})), s = settings();
  if (typeof b.locked === 'boolean') s.locked = b.locked;
  if ('pin' in b) {
    const pin = b.pin == null ? '' : String(b.pin).trim();
    if (!pin) { delete s.pinHash; delete s.salt; tokens.clear(); }
    else if (!/^\d{4,12}$/.test(pin)) return bad(c, 'A PIN is 4 to 12 digits.');
    else { s.salt = randomBytes(16).toString('hex'); s.pinHash = hash(pin, s.salt); tokens.clear(); }
  }
  saveSettings(s);
  // a new PIN signs everyone out; sign this browser back in
  const token = s.pinHash && 'pin' in b ? (() => { const t = randomBytes(24).toString('hex'); tokens.add(t); return t; })() : undefined;
  return c.json({ pinSet: !!s.pinHash, locked: !!s.locked, token });
});

/* the standard master data */
admin.get('/master', c => c.json(standardMaster()));
admin.put('/master', async c => {
  const m = await c.req.json().catch(() => null); if (!isMasterData(m)) return bad(c, 'This is not master data.');
  return c.json(store.put('standard', 'master', null, m));
});
admin.post('/master/reset', c => c.json(store.put('standard', 'master', null, defaultMaster())));
admin.post('/master/from/:profileId', c => {
  if (!store.get<Profile>('profiles', c.req.param('profileId'))) return bad(c, 'Profile not found.', 404);
  return c.json(store.put('standard', 'master', null, clone(profileMaster(c.req.param('profileId')))));
});

/* profiles compared with the standard, and pushing it to them */
admin.get('/profiles', c => {
  const std = standardMaster();
  return c.json(store.list<Profile>('profiles').map(p => {
    const d = compareMasters(profileMaster(p.id), std), prev = store.get<{ at: number }>('masterPrev', p.id);
    return { id: p.id, name: p.name, projects: store.list<Project>('projects', p.id).length, prices: d.filter(x => !x.replaceOnly).length, other: d.filter(x => x.replaceOnly).length, previousAt: prev?.at || null };
  }));
});
admin.get('/profiles/:id/diff', c => {
  if (!store.get<Profile>('profiles', c.req.param('id'))) return bad(c, 'Profile not found.', 404);
  return c.json(compareMasters(profileMaster(c.req.param('id')), standardMaster()));
});
admin.post('/push', async c => {
  const b = await c.req.json().catch(() => ({})), ids: string[] = Array.isArray(b.ids) ? b.ids.map(String) : [], mode = b.mode === 'replace' ? 'replace' : 'prices';
  const std = standardMaster(); let updated = 0;
  ids.forEach(id => {
    if (!store.get<Profile>('profiles', id)) return;
    const next = mode === 'replace' ? clone(std) : pushPrices(profileMaster(id), std);
    saveProfileMaster(id, next, true); updated++;
  });
  return c.json({ updated, mode });
});
admin.post('/profiles/:id/undo', c => {
  const id = c.req.param('id'), prev = store.get<{ master: MasterData }>('masterPrev', id);
  if (!prev) return bad(c, 'There is nothing to undo for this profile.', 404);
  store.put('master', id, null, prev.master); store.del('masterPrev', id);
  return c.json({ ok: true });
});
