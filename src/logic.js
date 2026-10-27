// Pure nutrition logic. No I/O, so it can be unit-tested with node --test.

export const DAY_TYPES = ['strength', 'cardio', 'rest'];
export const MEALS = ['breakfast', 'lunch', 'snack', 'dinner', 'preworkout'];
export const STATUSES = ['planned', 'eaten'];

export const round1 = (n) => Math.round(n * 10) / 10;

const ZERO = Object.freeze({ kcal: 0, protein: 0, carbs: 0, fat: 0 });

/** Nutrients for `amount` grams (or ml) of a food stored per 100 g / 100 ml. */
export function nutrientsFor(food, amount) {
  const f = amount / 100;
  return {
    kcal: round1(food.kcal * f),
    protein: round1(food.protein * f),
    carbs: round1((food.carbs || 0) * f),
    fat: round1((food.fat || 0) * f),
  };
}

/** Converts a quantity to grams/ml. `unit` is 'base' (g/ml) or 'unit' (盒, 个, ...). */
export function toBaseAmount(food, qty, unit = 'base') {
  if (!(Number.isFinite(qty) && qty > 0)) throw new RangeError('amount must be a positive number');
  if (unit === 'unit') {
    if (!food.unit_amount) throw new RangeError(`${food.name} has no countable unit`);
    return qty * food.unit_amount;
  }
  if (unit !== 'base') throw new RangeError(`unknown unit: ${unit}`);
  return qty;
}

export function targetsFor(settings, dayType) {
  const kcal = settings.phase === 'maintain'
    ? Number(settings.kcal_maintain)
    : Number(settings[`kcal_${dayType}`]);
  return {
    kcal,
    protein: Number(settings.protein_target),
    floor: Number(settings.kcal_floor),
  };
}

function total(entries) {
  const t = entries.reduce((a, e) => ({
    kcal: a.kcal + e.kcal,
    protein: a.protein + e.protein,
    carbs: a.carbs + e.carbs,
    fat: a.fat + e.fat,
  }), ZERO);
  return { kcal: round1(t.kcal), protein: round1(t.protein), carbs: round1(t.carbs), fat: round1(t.fat) };
}

/** `eaten` counts only eaten entries; `total` adds planned ones (the budget check). */
export function summarize(entries, targets) {
  const eaten = total(entries.filter((e) => e.status === 'eaten'));
  const all = total(entries);
  return {
    eaten,
    total: all,
    kcal_left: round1(targets.kcal - all.kcal),
    protein_gap: round1(Math.max(0, targets.protein - all.protein)),
    over_budget: all.kcal > targets.kcal,
    below_floor: all.kcal < targets.floor,
    protein_met: all.protein >= targets.protein,
  };
}

export function isAvailable(food) {
  if (food.archived) return false;
  return food.track_stock ? food.stock_amount > 0 : Boolean(food.available);
}

/** Sensible serving sizes, never more than what is in stock. */
export function portionOptions(food) {
  const cap = food.track_stock ? food.stock_amount : Infinity;
  const fits = (amount) => amount <= cap + 1e-6;
  const out = [];
  if (food.unit_amount) {
    if (food.unit_amount >= 200 && fits(food.unit_amount / 2)) {
      out.push({ amount: food.unit_amount / 2, label: `半${food.unit_name}` });
    }
    for (let n = 1; n <= 4; n++) {
      const amount = n * food.unit_amount;
      if (fits(amount)) out.push({ amount, label: `${n} ${food.unit_name}` });
    }
  } else {
    // A 50 ml splash of a drink is never a real serving.
    const sizes = food.basis === 'ml' ? [100, 150, 200, 250] : [50, 100, 150, 200, 250];
    for (const g of sizes) {
      if (fits(g)) out.push({ amount: g, label: `${g}${food.basis}` });
    }
  }
  if (!out.length && Number.isFinite(cap) && cap > 0) {
    out.push({ amount: round1(cap), label: `剩余 ${round1(cap)}${food.basis}` });
  }
  return out;
}

const density = (f) => f.protein / Math.max(f.kcal, 1);

// Their protein density looks high only because they have almost no calories.
const NOT_PROTEIN_SOURCES = ['veg', 'fruit'];

function evaluate(picked) {
  const items = picked.map(({ food, amount, label }) => ({
    food_id: food.id,
    name: food.name,
    amount,
    label,
    ...nutrientsFor(food, amount),
  }));
  return {
    items,
    kcal: round1(items.reduce((s, i) => s + i.kcal, 0)),
    protein: round1(items.reduce((s, i) => s + i.protein, 0)),
  };
}

/**
 * Suggests up to `limit` combinations of 1..maxItems available foods that close
 * the protein gap with as few calories as possible. If nothing closes the gap,
 * returns the combinations that get closest (`reached: false`).
 */
export function recommend(foods, {
  proteinGap, kcalBudget, meal, coldOnly = false, maxItems = 3, limit = 3,
}) {
  if (proteinGap <= 0) return { met: true, reached: true, options: [] };

  const pool = foods
    .filter(isAvailable)
    .filter((f) => f.protein > 0 && !NOT_PROTEIN_SOURCES.includes(f.category))
    .filter((f) => !coldOnly || f.cold_ok)
    .filter((f) => !meal || !f.slots || f.slots.split(',').includes(meal))
    .sort((a, b) => density(b) - density(a))
    .slice(0, 12)
    .map((food) => ({ food, portions: portionOptions(food) }))
    .filter((c) => c.portions.length);

  const combos = [];
  const walk = (start, picked) => {
    if (picked.length) combos.push(evaluate(picked));
    if (picked.length === maxItems) return;
    for (let i = start; i < pool.length; i++) {
      for (const p of pool[i].portions) walk(i + 1, [...picked, { food: pool[i].food, ...p }]);
    }
  };
  walk(0, []);

  const tolerance = Math.min(2, proteinGap * 0.1);
  const reaching = combos.filter((c) => c.protein >= proteinGap - tolerance);
  const reached = reaching.length > 0;
  const score = (c) => c.kcal
    + (c.items.length - 1) * 40
    + Math.max(0, c.kcal - kcalBudget) * 5
    + Math.max(0, c.protein - proteinGap) * 2;
  const ranked = reached
    ? reaching.sort((a, b) => score(a) - score(b))
    : combos.sort((a, b) => b.protein - a.protein || a.kcal - b.kcal);

  // Keep only the best portion mix for each set of foods.
  const seen = new Set();
  const options = [];
  for (const c of ranked) {
    const key = c.items.map((i) => i.food_id).sort((a, b) => a - b).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    options.push({ ...c, over_budget: c.kcal > kcalBudget, kcal_left_after: round1(kcalBudget - c.kcal) });
    if (options.length === limit) break;
  }
  return { met: false, reached, options };
}
