// Data access and use cases on top of D1. Shared by the REST API and the MCP endpoint.
import {
  DAY_TYPES, MEALS, STATUSES, nutrientsFor, recommend, round1, summarize, targetsFor, toBaseAmount,
} from './logic.js';

export class HttpError extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const bad = (message) => new HttpError(400, message);

function checkDate(date) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw bad('date must look like 2026-10-28');
}

function checkOneOf(value, allowed, field) {
  if (!allowed.includes(value)) throw bad(`${field} must be one of: ${allowed.join(', ')}`);
}

/** Wraps RangeError from the pure logic into a 400. */
function guard(fn) {
  try {
    return fn();
  } catch (e) {
    if (e instanceof RangeError) throw bad(e.message);
    throw e;
  }
}

export function today(timeZone) {
  return new Intl.DateTimeFormat('en-CA', { timeZone, year: 'numeric', month: '2-digit', day: '2-digit' })
    .format(new Date());
}

// ---------- settings ----------

const NUMERIC_SETTINGS = ['protein_target', 'kcal_strength', 'kcal_cardio', 'kcal_rest', 'kcal_maintain', 'kcal_floor'];

export async function getSettings(db) {
  const { results } = await db.prepare('SELECT key, value FROM settings').all();
  return Object.fromEntries(results.map((r) => [r.key, r.value]));
}

export async function updateSettings(db, patch) {
  const statements = [];
  for (const [key, raw] of Object.entries(patch || {})) {
    let value = raw;
    if (NUMERIC_SETTINGS.includes(key)) {
      const n = Number(raw);
      if (!Number.isFinite(n) || n <= 0) throw bad(`${key} must be a positive number`);
      value = String(n);
    } else if (key === 'phase') {
      checkOneOf(raw, ['cut', 'maintain'], 'phase');
    } else if (key === 'default_day_type') {
      checkOneOf(raw, DAY_TYPES, 'default_day_type');
    } else {
      throw bad(`unknown setting: ${key}`);
    }
    statements.push(db.prepare('UPDATE settings SET value = ? WHERE key = ?').bind(value, key));
  }
  if (statements.length) await db.batch(statements);
  return getSettings(db);
}

// ---------- foods ----------

const FOOD_FIELDS = [
  'name', 'category', 'basis', 'kcal', 'protein', 'carbs', 'fat', 'unit_name', 'unit_amount',
  'default_amount', 'cold_ok', 'slots', 'verified', 'source', 'notes', 'track_stock', 'available', 'archived',
];
const NUMBER_FIELDS = ['kcal', 'protein', 'carbs', 'fat', 'unit_amount', 'default_amount'];
const FLAG_FIELDS = ['cold_ok', 'verified', 'track_stock', 'available', 'archived'];

function cleanFood(input, partial) {
  const out = {};
  for (const k of FOOD_FIELDS) if (input[k] !== undefined) out[k] = input[k];
  if (!partial) {
    for (const k of ['name', 'kcal', 'protein']) {
      if (out[k] === undefined || out[k] === null || out[k] === '') throw bad(`${k} is required`);
    }
  }
  if (out.name !== undefined) {
    out.name = String(out.name).trim();
    if (!out.name) throw bad('name is required');
  }
  for (const k of NUMBER_FIELDS) {
    if (out[k] === undefined) continue;
    if (out[k] === null || out[k] === '') {
      if (['kcal', 'protein'].includes(k)) throw bad(`${k} is required`);
      out[k] = k === 'unit_amount' ? null : 0;
      continue;
    }
    const n = Number(out[k]);
    if (!Number.isFinite(n) || n < 0) throw bad(`${k} must be a non-negative number`);
    out[k] = n;
  }
  for (const k of FLAG_FIELDS) if (out[k] !== undefined) out[k] = out[k] ? 1 : 0;
  if (out.basis !== undefined) checkOneOf(out.basis, ['g', 'ml'], 'basis');
  if (out.slots !== undefined) {
    const list = Array.isArray(out.slots) ? out.slots : String(out.slots || '').split(',');
    const slots = list.map((s) => s.trim()).filter(Boolean);
    for (const s of slots) checkOneOf(s, MEALS, 'slots');
    out.slots = slots.length ? slots.join(',') : null;
  }
  if (out.unit_name === '') out.unit_name = null;
  if (out.unit_name && !out.unit_amount && !partial) throw bad('unit_amount is required when unit_name is set');
  return out;
}

export async function listFoods(db, { includeArchived = false } = {}) {
  const { results } = await db
    .prepare(`SELECT * FROM foods WHERE ?1 = 1 OR archived = 0
              ORDER BY CASE category WHEN 'protein' THEN 0 WHEN 'dairy' THEN 1 WHEN 'carb' THEN 2
                WHEN 'fruit' THEN 3 WHEN 'veg' THEN 4 WHEN 'fat' THEN 5 WHEN 'snack' THEN 6 ELSE 7 END, name`)
    .bind(includeArchived ? 1 : 0)
    .all();
  return results;
}

/** Finds a food by id, exact name, or a unique partial name. */
export async function findFood(db, ref) {
  if (ref === undefined || ref === null || String(ref).trim() === '') throw bad('food is required');
  const text = String(ref).trim();
  let row = null;
  if (/^\d+$/.test(text)) row = await db.prepare('SELECT * FROM foods WHERE id = ?').bind(Number(text)).first();
  if (!row) row = await db.prepare('SELECT * FROM foods WHERE name = ?').bind(text).first();
  if (!row) {
    const { results } = await db
      .prepare("SELECT * FROM foods WHERE archived = 0 AND name LIKE ? ESCAPE '\\'")
      .bind(`%${text.replace(/[\\%_]/g, (c) => `\\${c}`)}%`)
      .all();
    if (results.length > 1) throw bad(`"${text}" matches several foods: ${results.map((r) => r.name).join(', ')}`);
    row = results[0] || null;
  }
  if (!row) throw new HttpError(404, `food not found: ${text}`);
  return row;
}

export async function createFood(db, input) {
  const food = cleanFood(input || {}, false);
  const cols = Object.keys(food);
  try {
    return await db
      .prepare(`INSERT INTO foods (${cols.join(', ')}) VALUES (${cols.map(() => '?').join(', ')}) RETURNING *`)
      .bind(...cols.map((c) => food[c]))
      .first();
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, `food already exists: ${food.name}`);
    throw e;
  }
}

export async function updateFood(db, ref, patch) {
  const current = await findFood(db, ref);
  const food = cleanFood(patch || {}, true);
  const cols = Object.keys(food);
  if (!cols.length) return current;
  if ((food.unit_name ?? current.unit_name) && !(food.unit_amount ?? current.unit_amount)) {
    throw bad('unit_amount is required when unit_name is set');
  }
  try {
    return await db
      .prepare(`UPDATE foods SET ${cols.map((c) => `${c} = ?`).join(', ')}, updated_at = datetime('now') WHERE id = ? RETURNING *`)
      .bind(...cols.map((c) => food[c]), current.id)
      .first();
  } catch (e) {
    if (/UNIQUE/i.test(e.message)) throw new HttpError(409, `food already exists: ${food.name}`);
    throw e;
  }
}

/** Creates new foods and updates existing ones (matched by exact name). */
export async function importFoods(db, list) {
  if (!Array.isArray(list) || !list.length) throw bad('expected a non-empty array of foods');
  const created = [];
  const updated = [];
  for (const item of list) {
    const existing = await db.prepare('SELECT id FROM foods WHERE name = ?').bind(String(item?.name || '').trim()).first();
    if (existing) updated.push((await updateFood(db, existing.id, item)).name);
    else created.push((await createFood(db, item)).name);
  }
  return { created, updated };
}

// ---------- stock ----------

async function writeStock(db, foodId, next, delta, reason, entryId) {
  await db.batch([
    db.prepare("UPDATE foods SET stock_amount = ?, updated_at = datetime('now') WHERE id = ?").bind(next, foodId),
    db.prepare('INSERT INTO stock_events (food_id, delta, reason, entry_id) VALUES (?, ?, ?, ?)')
      .bind(foodId, delta, reason, entryId),
  ]);
}

/** Moves stock for an eaten/un-eaten entry. Untracked foods are left alone. */
async function consume(db, foodId, change, entryId, reason) {
  if (!change) return;
  const food = await db.prepare('SELECT track_stock, stock_amount FROM foods WHERE id = ?').bind(foodId).first();
  if (!food?.track_stock) return;
  const next = round1(Math.max(0, food.stock_amount + change));
  const applied = round1(next - food.stock_amount);
  if (applied) await writeStock(db, foodId, next, applied, reason, entryId);
}

/**
 * Sets or changes stock manually (buying, throwing away, correcting).
 * `unit` is 'base' (g/ml) or 'unit' (盒, 包, ...). Turns stock tracking on.
 */
export async function adjustStock(db, ref, { set, delta, unit = 'base', reason } = {}) {
  const food = await findFood(db, ref);
  checkOneOf(unit, ['base', 'unit'], 'unit');
  if (unit === 'unit' && !food.unit_amount) throw bad(`${food.name} has no countable unit`);
  const mult = unit === 'unit' ? food.unit_amount : 1;
  let next;
  if (set !== undefined && set !== null && set !== '') {
    const n = Number(set);
    if (!Number.isFinite(n) || n < 0) throw bad('set must be a non-negative number');
    next = n * mult;
  } else {
    const n = Number(delta);
    if (!Number.isFinite(n) || n === 0) throw bad('give either set or a non-zero delta');
    next = food.stock_amount + n * mult;
  }
  next = round1(Math.max(0, next));
  const applied = round1(next - food.stock_amount);
  await db.prepare("UPDATE foods SET track_stock = 1, updated_at = datetime('now') WHERE id = ?").bind(food.id).run();
  if (applied) await writeStock(db, food.id, next, applied, reason || (applied > 0 ? 'restock' : 'manual'), null);
  return db.prepare('SELECT * FROM foods WHERE id = ?').bind(food.id).first();
}

export async function stockEvents(db, ref, limit = 30) {
  const food = await findFood(db, ref);
  const { results } = await db
    .prepare('SELECT * FROM stock_events WHERE food_id = ? ORDER BY id DESC LIMIT ?')
    .bind(food.id, Math.min(Number(limit) || 30, 200))
    .all();
  return { food: food.name, events: results };
}

// ---------- days & entries ----------

export async function getDay(db, date) {
  checkDate(date);
  const settings = await getSettings(db);
  const day = await db.prepare('SELECT * FROM days WHERE date = ?').bind(date).first();
  const dayType = day?.day_type || settings.default_day_type || 'strength';
  const targets = targetsFor(settings, dayType);
  const { results: entries } = await db
    .prepare(`SELECT e.*, f.name AS food_name, f.basis, f.unit_name, f.unit_amount
              FROM entries e JOIN foods f ON f.id = e.food_id
              WHERE e.date = ? ORDER BY e.id`)
    .bind(date)
    .all();
  return {
    date,
    day_type: dayType,
    day_type_set: Boolean(day),
    phase: settings.phase,
    targets,
    entries,
    summary: summarize(entries, targets),
  };
}

export async function setDayType(db, date, dayType) {
  checkDate(date);
  checkOneOf(dayType, DAY_TYPES, 'day_type');
  await db
    .prepare('INSERT INTO days (date, day_type) VALUES (?, ?) ON CONFLICT (date) DO UPDATE SET day_type = excluded.day_type')
    .bind(date, dayType)
    .run();
  return getDay(db, date);
}

export async function addEntry(db, { date, food, amount, unit = 'base', meal, status = 'planned' } = {}) {
  checkDate(date);
  checkOneOf(meal, MEALS, 'meal');
  checkOneOf(status, STATUSES, 'status');
  const f = await findFood(db, food);
  const base = guard(() => toBaseAmount(f, Number(amount), unit));
  const n = nutrientsFor(f, base);
  const row = await db
    .prepare(`INSERT INTO entries (date, food_id, amount, meal, status, kcal, protein, carbs, fat)
              VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING *`)
    .bind(date, f.id, base, meal, status, n.kcal, n.protein, n.carbs, n.fat)
    .first();
  if (status === 'eaten') await consume(db, f.id, -base, row.id, 'eaten');
  return { ...row, food_name: f.name };
}

async function getEntry(db, id) {
  const entry = await db.prepare('SELECT * FROM entries WHERE id = ?').bind(Number(id)).first();
  if (!entry) throw new HttpError(404, `entry not found: ${id}`);
  return entry;
}

export async function updateEntry(db, id, patch = {}) {
  const entry = await getEntry(db, id);
  const food = await db.prepare('SELECT * FROM foods WHERE id = ?').bind(entry.food_id).first();
  const status = patch.status ?? entry.status;
  const meal = patch.meal ?? entry.meal;
  checkOneOf(status, STATUSES, 'status');
  checkOneOf(meal, MEALS, 'meal');
  const amount = patch.amount !== undefined
    ? guard(() => toBaseAmount(food, Number(patch.amount), patch.unit || 'base'))
    : entry.amount;
  const n = amount === entry.amount
    ? { kcal: entry.kcal, protein: entry.protein, carbs: entry.carbs, fat: entry.fat }
    : nutrientsFor(food, amount);

  // Net stock change: give back what was eaten before, take what is eaten now.
  const before = entry.status === 'eaten' ? entry.amount : 0;
  const after = status === 'eaten' ? amount : 0;
  await consume(db, food.id, before - after, entry.id, after > before ? 'eaten' : 'entry changed');

  const row = await db
    .prepare('UPDATE entries SET status = ?, meal = ?, amount = ?, kcal = ?, protein = ?, carbs = ?, fat = ? WHERE id = ? RETURNING *')
    .bind(status, meal, amount, n.kcal, n.protein, n.carbs, n.fat, entry.id)
    .first();
  return { ...row, food_name: food.name };
}

export async function deleteEntry(db, id) {
  const entry = await getEntry(db, id);
  if (entry.status === 'eaten') await consume(db, entry.food_id, entry.amount, entry.id, 'entry deleted');
  await db.prepare('DELETE FROM entries WHERE id = ?').bind(entry.id).run();
  return { deleted: entry.id };
}

export async function recommendFor(db, { date, meal, coldOnly = false } = {}) {
  if (meal) checkOneOf(meal, MEALS, 'meal');
  const day = await getDay(db, date);
  const foods = await listFoods(db);
  const result = recommend(foods, {
    proteinGap: day.summary.protein_gap,
    kcalBudget: day.summary.kcal_left,
    meal,
    coldOnly,
  });
  return {
    date,
    day_type: day.day_type,
    protein_gap: day.summary.protein_gap,
    kcal_left: day.summary.kcal_left,
    ...result,
  };
}
