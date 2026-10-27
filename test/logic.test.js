import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  nutrientsFor, toBaseAmount, targetsFor, summarize, isAvailable, portionOptions, recommend,
} from '../src/logic.js';

const yogurt = {
  id: 1, name: '希腊酸奶', basis: 'g', kcal: 59, protein: 10, carbs: 4.8, fat: 0,
  unit_name: '盒', unit_amount: 400, cold_ok: 1, slots: null, track_stock: 1, stock_amount: 800, available: 1, archived: 0,
};
const beef = {
  id: 2, name: '即食牛肉', basis: 'g', kcal: 129, protein: 24.5, carbs: 1.9, fat: 2.6,
  unit_name: '包', unit_amount: 150, cold_ok: 1, slots: null, track_stock: 0, stock_amount: 0, available: 1, archived: 0,
};
const shrimp = {
  id: 3, name: '虾仁', basis: 'g', kcal: 70, protein: 15, carbs: 0, fat: 1.1,
  unit_name: null, unit_amount: null, cold_ok: 0, slots: null, track_stock: 0, stock_amount: 0, available: 1, archived: 0,
};
const settings = {
  protein_target: '100', phase: 'cut', kcal_strength: '1500', kcal_cardio: '1450', kcal_rest: '1300',
  kcal_maintain: '1800', kcal_floor: '1300',
};

test('nutrientsFor scales per-100 g values', () => {
  assert.deepEqual(nutrientsFor(yogurt, 400), { kcal: 236, protein: 40, carbs: 19.2, fat: 0 });
});

test('toBaseAmount converts units and rejects bad input', () => {
  assert.equal(toBaseAmount(yogurt, 2, 'unit'), 800);
  assert.equal(toBaseAmount(shrimp, 150), 150);
  assert.throws(() => toBaseAmount(shrimp, 1, 'unit'), RangeError);
  assert.throws(() => toBaseAmount(shrimp, 0), RangeError);
});

test('targetsFor follows day type and phase', () => {
  assert.equal(targetsFor(settings, 'cardio').kcal, 1450);
  assert.equal(targetsFor({ ...settings, phase: 'maintain' }, 'rest').kcal, 1800);
});

test('summarize counts planned food in the budget but not in eaten', () => {
  const entries = [
    { status: 'eaten', kcal: 500, protein: 30, carbs: 50, fat: 10 },
    { status: 'planned', kcal: 236, protein: 40, carbs: 19, fat: 0 },
  ];
  const s = summarize(entries, targetsFor(settings, 'cardio'));
  assert.equal(s.eaten.kcal, 500);
  assert.equal(s.total.protein, 70);
  assert.equal(s.protein_gap, 30);
  assert.equal(s.kcal_left, 714);
  assert.equal(s.over_budget, false);
});

test('a tracked food with no stock is unavailable', () => {
  assert.equal(isAvailable({ ...yogurt, stock_amount: 0 }), false);
  assert.equal(isAvailable(beef), true);
  assert.equal(isAvailable({ ...beef, available: 0 }), false);
  assert.equal(isAvailable({ ...beef, archived: 1 }), false);
});

test('portions never exceed stock', () => {
  const labels = portionOptions({ ...yogurt, stock_amount: 400 }).map((p) => p.amount);
  assert.deepEqual(labels, [200, 400]);
  assert.deepEqual(portionOptions({ ...yogurt, stock_amount: 120 }).map((p) => p.amount), [120]);
});

test('recommend closes the gap from available foods only', () => {
  const out = recommend([{ ...yogurt, stock_amount: 0 }, beef, shrimp], { proteinGap: 30, kcalBudget: 400 });
  assert.equal(out.reached, true);
  assert.ok(out.options.length > 0);
  for (const o of out.options) {
    assert.ok(o.protein >= 28);
    assert.ok(o.items.every((i) => i.food_id !== yogurt.id));
  }
});

test('vegetables are never suggested as a protein source', () => {
  const broccoli = { ...shrimp, id: 9, name: '西兰花', category: 'veg', kcal: 35, protein: 2.4, cold_ok: 1 };
  const out = recommend([broccoli, beef], { proteinGap: 4, kcalBudget: 600 });
  assert.ok(out.options.length > 0);
  assert.ok(out.options.every((o) => o.items.every((i) => i.food_id !== broccoli.id)));
});

test('recommend respects the cold-only rule', () => {
  const out = recommend([beef, shrimp], { proteinGap: 20, kcalBudget: 400, coldOnly: true });
  assert.ok(out.options.every((o) => o.items.every((i) => i.food_id === beef.id)));
});

test('recommend reports when the gap cannot be closed', () => {
  const out = recommend([{ ...beef, track_stock: 1, stock_amount: 50 }], { proteinGap: 60, kcalBudget: 500 });
  assert.equal(out.reached, false);
  assert.equal(out.options[0].protein, 12.3);
});

test('nothing to recommend once protein is met', () => {
  assert.deepEqual(recommend([beef], { proteinGap: 0, kcalBudget: 100 }), { met: true, reached: true, options: [] });
});
