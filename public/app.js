const MEALS = ['breakfast', 'lunch', 'snack', 'dinner', 'preworkout'];
const MEAL_LABELS = { breakfast: '早餐', lunch: '午餐', snack: '加餐', dinner: '晚餐', preworkout: '练前' };
const CATEGORY_LABELS = {
  protein: '蛋白质', carb: '碳水', veg: '蔬菜', fruit: '水果', fat: '脂肪', dairy: '奶类', snack: '零食', other: '其他',
};

const state = { date: localToday(), day: null, foods: [], settings: null };
const $ = (sel) => document.querySelector(sel);

// ---------- helpers ----------

function localToday() {
  return new Date().toLocaleDateString('en-CA');
}

function shiftDate(date, days) {
  const d = new Date(`${date}T12:00:00`);
  d.setDate(d.getDate() + days);
  return d.toLocaleDateString('en-CA');
}

const r0 = (n) => Math.round(n);
const r1 = (n) => Math.round(n * 10) / 10;

function h(tag, props = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'text') el.textContent = v;
    else if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

let toastTimer;
function toast(message, isError = false) {
  const el = $('#toast');
  el.textContent = message;
  el.className = `show${isError ? ' error' : ''}`;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { el.className = ''; }, isError ? 4000 : 2000);
}

async function api(path, { method = 'GET', body } = {}) {
  const res = await fetch(path, {
    method,
    headers: body ? { 'content-type': 'application/json' } : undefined,
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `请求失败（${res.status}）`);
  return data;
}

async function run(fn) {
  try {
    return await fn();
  } catch (e) {
    toast(e.message, true);
    return undefined;
  }
}

const isAvailable = (f) => !f.archived && (f.track_stock ? f.stock_amount > 0 : Boolean(f.available));

function amountText(amount, food) {
  const base = `${r1(amount)}${food.basis}`;
  if (!food.unit_amount) return base;
  return `${base} · ${r1(amount / food.unit_amount)} ${food.unit_name}`;
}

function stockText(food) {
  if (!food.track_stock) return food.available ? '有货' : '没货';
  if (food.stock_amount <= 0) return '库存 0';
  return `库存 ${amountText(food.stock_amount, food)}`;
}

function defaultMeal() {
  const hour = new Date().getHours();
  if (hour < 11) return 'breakfast';
  if (hour < 15) return 'lunch';
  if (hour < 17) return 'snack';
  if (hour < 20) return 'dinner';
  return 'preworkout';
}

function fillMealSelect(select, value) {
  select.replaceChildren(...MEALS.map((m) => h('option', { value: m, text: MEAL_LABELS[m] })));
  select.value = value;
}

// ---------- today ----------

function progress(eaten, total, target, solid, soft) {
  const pct = (n) => `${Math.min(100, (n / target) * 100)}%`;
  return h('div', { class: 'bar' },
    h('span', { style: `left:0;width:${pct(total)};background:${soft}` }),
    h('span', { style: `left:0;width:${pct(eaten)};background:${solid}` }));
}

function renderCards() {
  const { targets, summary } = state.day;
  const pEaten = summary.eaten.protein;
  const pTotal = summary.total.protein;
  $('#protein-card').replaceChildren(
    h('div', { class: 'label', text: '蛋白质' }),
    h('div', { class: 'big' }, `${r1(pTotal)}`, h('small', { text: ` / ${targets.protein} g` })),
    progress(pEaten, pTotal, targets.protein, 'var(--protein)', 'var(--protein-soft)'),
    h('div', { class: 'line', text: `已吃 ${r1(pEaten)} g · 准备吃 ${r1(pTotal - pEaten)} g` }),
    summary.protein_met
      ? h('span', { class: 'badge ok', text: '达标' })
      : h('span', { class: 'badge warn', text: `还差 ${r1(summary.protein_gap)} g` }),
  );

  const kEaten = summary.eaten.kcal;
  const kTotal = summary.total.kcal;
  const badges = [
    summary.over_budget
      ? h('span', { class: 'badge danger', text: `超出预算 ${r0(-summary.kcal_left)} kcal` })
      : h('span', { class: 'badge ok', text: `还能吃 ${r0(summary.kcal_left)} kcal` }),
  ];
  if (kTotal > 0 && summary.below_floor) {
    badges.push(' ', h('span', { class: 'badge warn', text: `低于最低线 ${targets.floor}` }));
  }
  $('#kcal-card').replaceChildren(
    h('div', { class: 'label', text: `热量（${state.day.phase === 'maintain' ? '维持期' : '减脂期'}目标）` }),
    h('div', { class: 'big' }, `${r0(kTotal)}`, h('small', { text: ` / ${targets.kcal} kcal` })),
    progress(kEaten, kTotal, targets.kcal, 'var(--kcal)', 'var(--kcal-soft)'),
    h('div', { class: 'line', text: `已吃 ${r0(kEaten)} · 准备吃 ${r0(kTotal - kEaten)}` }),
    ...badges,
  );

  const t = summary.total;
  $('#macros').textContent = `全天（含准备吃）：碳水 ${r0(t.carbs)} g · 脂肪 ${r0(t.fat)} g`;
}

function renderMeals() {
  const byMeal = Object.fromEntries(MEALS.map((m) => [m, []]));
  for (const e of state.day.entries) byMeal[e.meal].push(e);
  const sections = MEALS.filter((m) => byMeal[m].length).map((m) => h('div', { class: 'meal' },
    h('h3', { text: MEAL_LABELS[m] }),
    byMeal[m].map((e) => h('div', { class: `row ${e.status}` },
      h('div', {},
        h('div', { class: 'name', text: e.food_name }),
        h('div', { class: 'meta', text: `${amountText(e.amount, e)} · ${r0(e.kcal)} kcal · 蛋白 ${r1(e.protein)} g` })),
      h('button', {
        class: `chip ${e.status}`,
        type: 'button',
        text: e.status === 'eaten' ? '已吃' : '准备吃',
        title: '点一下切换',
        onclick: () => run(async () => {
          await api(`/api/entries/${e.id}`, { method: 'PATCH', body: { status: e.status === 'eaten' ? 'planned' : 'eaten' } });
          await refresh();
        }),
      }),
      h('button', {
        class: 'del',
        type: 'button',
        'aria-label': `删除 ${e.food_name}`,
        text: '×',
        onclick: () => run(async () => {
          await api(`/api/entries/${e.id}`, { method: 'DELETE' });
          await refresh();
        }),
      }))),
  ));
  $('#meals').replaceChildren(...(sections.length
    ? sections
    : [h('p', { class: 'empty', text: '今天还没有记录。' })]));
}

function renderDayType() {
  for (const b of document.querySelectorAll('#day-type button')) {
    b.setAttribute('role', 'radio');
    b.setAttribute('aria-checked', String(b.dataset.type === state.day.day_type));
  }
}

async function loadDay() {
  state.day = await api(`/api/day?date=${state.date}`);
  $('#date').value = state.date;
  renderDayType();
  renderCards();
  renderMeals();
}

async function loadFoods() {
  state.foods = await api('/api/foods');
  renderFoodSelect();
  renderFoodList();
}

async function refresh() {
  await Promise.all([loadDay(), loadFoods()]);
}

// ---------- add entry ----------

function selectedFood() {
  return state.foods.find((f) => String(f.id) === $('#add-food').value);
}

function renderFoodSelect() {
  const select = $('#add-food');
  const keep = select.value;
  const groups = {};
  for (const f of state.foods) (groups[f.category] ||= []).push(f);
  select.replaceChildren(...Object.entries(groups).map(([cat, foods]) => h('optgroup', { label: CATEGORY_LABELS[cat] || cat },
    foods.map((f) => h('option', { value: f.id, text: isAvailable(f) ? f.name : `${f.name}（没货）` })))));
  if (keep && state.foods.some((f) => String(f.id) === keep)) select.value = keep;
  else select.value = String(state.foods.find(isAvailable)?.id ?? '');
  syncUnit(Boolean(keep));
}

function syncUnit(keepAmount = false) {
  const food = selectedFood();
  const unitSelect = $('#add-unit');
  if (!food) return;
  const options = [h('option', { value: 'base', text: food.basis })];
  if (food.unit_amount) {
    options.push(h('option', { value: 'unit', text: `${food.unit_name}（${r1(food.unit_amount)}${food.basis}）` }));
  }
  const prevUnit = unitSelect.value;
  unitSelect.replaceChildren(...options);
  if (keepAmount && [...unitSelect.options].some((o) => o.value === prevUnit)) {
    unitSelect.value = prevUnit;
  } else if (food.unit_amount && food.default_amount === food.unit_amount) {
    unitSelect.value = 'unit';
    $('#add-amount').value = 1;
  } else {
    unitSelect.value = 'base';
    $('#add-amount').value = food.default_amount;
  }
  updatePreview();
}

function updatePreview() {
  const food = selectedFood();
  const qty = Number($('#add-amount').value);
  if (!food || !(qty > 0)) {
    $('#add-preview').textContent = '';
    return;
  }
  const amount = $('#add-unit').value === 'unit' ? qty * food.unit_amount : qty;
  const f = amount / 100;
  let text = `${amountText(amount, food)}：${r0(food.kcal * f)} kcal · 蛋白 ${r1(food.protein * f)} g · 碳水 ${r1(food.carbs * f)} g · 脂肪 ${r1(food.fat * f)} g`;
  if (state.day) {
    const left = state.day.summary.kcal_left - food.kcal * f;
    text += left < 0 ? `（加上后超预算 ${r0(-left)}）` : `（加上后还剩 ${r0(left)}）`;
  }
  if (food.track_stock && amount > food.stock_amount + 1e-6) text += `　⚠️ 库存只有 ${amountText(food.stock_amount, food)}`;
  if (!food.track_stock && !food.available) text += '　⚠️ 标记为没货';
  $('#add-preview').textContent = text;
}

async function addEntry(event) {
  event.preventDefault();
  const food = selectedFood();
  if (!food) return;
  await run(async () => {
    await api('/api/entries', {
      method: 'POST',
      body: {
        date: state.date,
        food: food.id,
        amount: Number($('#add-amount').value),
        unit: $('#add-unit').value,
        meal: $('#add-meal').value,
        status: $('#add-status').value,
      },
    });
    toast(`已加入：${food.name}`);
    await refresh();
  });
}

// ---------- recommendations ----------

async function recommendNow() {
  const meal = $('#rec-meal').value;
  const cold = $('#rec-cold').checked ? '1' : '0';
  const box = $('#rec-result');
  box.replaceChildren(h('p', { class: 'hint', text: '计算中…' }));
  const data = await run(() => api(`/api/recommend?date=${state.date}&meal=${meal}&cold=${cold}`));
  if (!data) {
    box.replaceChildren();
    return;
  }
  if (data.met) {
    box.replaceChildren(h('p', { class: 'hint', text: '蛋白质已经够了（含准备吃的）。' }));
    return;
  }
  if (!data.options.length) {
    box.replaceChildren(h('p', { class: 'hint', text: '现有库存里没有能补蛋白的食物。去食材库补一下库存或标记有货。' }));
    return;
  }
  const intro = data.reached
    ? `还差 ${r1(data.protein_gap)} g 蛋白，热量还剩 ${r0(data.kcal_left)} kcal。`
    : `还差 ${r1(data.protein_gap)} g，现有库存最多能补到下面这样，补不满。`;
  box.replaceChildren(
    h('p', { class: 'hint', text: intro }),
    ...data.options.map((o, i) => h('div', { class: 'rec-option' },
      h('strong', { text: `方案 ${i + 1}：蛋白 +${r1(o.protein)} g · ${r0(o.kcal)} kcal` }),
      h('ul', {}, o.items.map((it) => h('li', { text: `${it.name} ${it.label}：${r0(it.kcal)} kcal · 蛋白 ${r1(it.protein)} g` }))),
      h('div', { class: 'meta' },
        o.over_budget
          ? h('span', { class: 'badge danger', text: `超预算 ${r0(-o.kcal_left_after)} kcal` })
          : h('span', { class: 'badge ok', text: `之后还剩 ${r0(o.kcal_left_after)} kcal` })),
      h('button', {
        class: 'primary',
        type: 'button',
        style: 'margin-top:8px',
        text: `加入${MEAL_LABELS[meal]}（准备吃）`,
        onclick: () => run(async () => {
          for (const it of o.items) {
            await api('/api/entries', {
              method: 'POST',
              body: { date: state.date, food: it.food_id, amount: it.amount, unit: 'base', meal, status: 'planned' },
            });
          }
          toast('已加入计划');
          box.replaceChildren();
          await refresh();
        }),
      }))),
  );
}

// ---------- food library ----------

function renderFoodList() {
  const q = $('#food-search').value.trim();
  const onlyAvailable = $('#food-available').checked;
  const foods = state.foods
    .filter((f) => !q || f.name.includes(q))
    .filter((f) => !onlyAvailable || isAvailable(f));
  $('#food-list').replaceChildren(...(foods.length ? foods.map(foodCard) : [h('p', { class: 'empty', text: '没有匹配的食材。' })]));
}

function foodCard(food) {
  const step = food.unit_amount ? { qty: 1, unit: 'unit', label: `1${food.unit_name}` } : { qty: 100, unit: 'base', label: `100${food.basis}` };
  const events = h('ul', { class: 'events', hidden: true });
  const stockActions = food.track_stock
    ? [
      h('span', { class: 'stock', text: stockText(food) }),
      h('button', { type: 'button', text: `−${step.label}`, onclick: () => changeStock(food, { delta: -step.qty, unit: step.unit, reason: 'used' }) }),
      h('button', { type: 'button', text: `+${step.label}`, onclick: () => changeStock(food, { delta: step.qty, unit: step.unit, reason: 'bought' }) }),
      h('button', { type: 'button', text: '设定', onclick: () => promptStock(food) }),
      h('button', {
        type: 'button',
        text: '记录',
        onclick: () => run(async () => {
          if (!events.hidden) {
            events.hidden = true;
            return;
          }
          const data = await api(`/api/foods/${food.id}/stock?limit=10`);
          events.replaceChildren(...(data.events.length
            ? data.events.map((ev) => h('li', { text: `${ev.created_at.slice(5, 16)} ${ev.delta > 0 ? '+' : ''}${amountText(ev.delta, food)}（${ev.reason}）` }))
            : [h('li', { text: '还没有记录' })]));
          events.hidden = false;
        }),
      }),
    ]
    : [
      h('span', { class: 'stock', text: stockText(food) }),
      h('button', {
        type: 'button',
        text: food.available ? '标记没货' : '标记有货',
        onclick: () => run(async () => {
          await api(`/api/foods/${food.id}`, { method: 'PATCH', body: { available: !food.available } });
          await loadFoods();
        }),
      }),
      h('button', { type: 'button', text: '开始记库存', onclick: () => promptStock(food) }),
    ];

  return h('div', { class: `food${isAvailable(food) ? '' : ' off'}` },
    h('div', { class: 'head' },
      h('span', { class: 'name', text: food.name }),
      h('span', { class: `badge ${food.verified ? 'ok' : 'warn'}`, text: food.verified ? '已核实' : '估算' })),
    h('div', {
      class: 'meta',
      text: `每100${food.basis}：${r0(food.kcal)} kcal · 蛋白 ${r1(food.protein)} · 碳水 ${r1(food.carbs)} · 脂肪 ${r1(food.fat)}`
        + (food.unit_amount ? `　1${food.unit_name} = ${r1(food.unit_amount)}${food.basis}` : '')
        + (food.cold_ok ? '　可冷吃' : ''),
    }),
    food.notes ? h('div', { class: 'meta', text: food.notes }) : null,
    h('div', { class: 'actions' },
      ...stockActions,
      h('button', { type: 'button', text: '编辑', onclick: () => openEditor(food) })),
    events);
}

async function changeStock(food, body) {
  await run(async () => {
    await api(`/api/foods/${food.id}/stock`, { method: 'POST', body });
    await loadFoods();
  });
}

function promptStock(food) {
  const unitLabel = food.unit_amount ? food.unit_name : food.basis;
  const current = food.track_stock
    ? r1(food.unit_amount ? food.stock_amount / food.unit_amount : food.stock_amount)
    : '';
  const input = prompt(`${food.name} 现在有多少（${unitLabel}）？`, current);
  if (input === null || input.trim() === '') return;
  changeStock(food, { set: Number(input), unit: food.unit_amount ? 'unit' : 'base', reason: 'counted' });
}

function openEditor(food) {
  const form = $('#food-form');
  form.reset();
  $('#food-editor-title').textContent = food ? `编辑：${food.name}` : '新增食材';
  const values = food || { basis: 'g', category: 'protein', default_amount: 100 };
  for (const el of form.elements) {
    if (!el.name || values[el.name] === undefined || values[el.name] === null) continue;
    if (el.type === 'checkbox') el.checked = Boolean(values[el.name]);
    else el.value = values[el.name];
  }
  $('#food-editor').hidden = false;
  $('#food-editor').scrollIntoView({ behavior: 'smooth', block: 'start' });
}

async function saveFood(event) {
  event.preventDefault();
  const form = event.target;
  const body = {};
  for (const el of form.elements) {
    if (!el.name || el.name === 'id') continue;
    if (el.type === 'checkbox') body[el.name] = el.checked;
    else if (el.type === 'number') body[el.name] = el.value === '' ? null : Number(el.value);
    else body[el.name] = el.value.trim();
  }
  if (body.default_amount === null) body.default_amount = body.unit_amount || 100;
  const id = form.elements.id.value;
  await run(async () => {
    await api(id ? `/api/foods/${id}` : '/api/foods', { method: id ? 'PATCH' : 'POST', body });
    toast(id ? '已保存' : `已新增：${body.name}`);
    $('#food-editor').hidden = true;
    await loadFoods();
  });
}

async function importFoods() {
  let list;
  try {
    list = JSON.parse($('#import-text').value);
  } catch {
    toast('不是有效的 JSON', true);
    return;
  }
  await run(async () => {
    const res = await api('/api/foods/import', { method: 'POST', body: list });
    toast(`新增 ${res.created.length} 个，更新 ${res.updated.length} 个`);
    $('#import-text').value = '';
    await loadFoods();
  });
}

// ---------- settings ----------

async function loadSettings() {
  state.settings = await api('/api/settings');
  const form = $('#settings-form');
  for (const el of form.elements) if (el.name && state.settings[el.name] !== undefined) el.value = state.settings[el.name];
}

async function saveSettings(event) {
  event.preventDefault();
  const body = Object.fromEntries(new FormData(event.target));
  await run(async () => {
    state.settings = await api('/api/settings', { method: 'PUT', body });
    toast('已保存');
    await loadDay();
  });
}

// ---------- wiring ----------

function showView(name) {
  for (const b of document.querySelectorAll('.tabs button')) b.setAttribute('aria-selected', String(b.dataset.view === name));
  for (const v of document.querySelectorAll('.view')) v.hidden = v.id !== `view-${name}`;
  if (name === 'settings') run(loadSettings);
}

function setDate(date) {
  state.date = date;
  run(loadDay);
}

document.querySelectorAll('.tabs button').forEach((b) => b.addEventListener('click', () => showView(b.dataset.view)));
$('#prev-day').addEventListener('click', () => setDate(shiftDate(state.date, -1)));
$('#next-day').addEventListener('click', () => setDate(shiftDate(state.date, 1)));
$('#date').addEventListener('change', (e) => e.target.value && setDate(e.target.value));
document.querySelectorAll('#day-type button').forEach((b) => b.addEventListener('click', () => run(async () => {
  state.day = await api('/api/day', { method: 'PUT', body: { date: state.date, day_type: b.dataset.type } });
  renderDayType();
  renderCards();
})));
$('#add-food').addEventListener('change', () => syncUnit(false));
$('#add-unit').addEventListener('change', () => {
  const food = selectedFood();
  if (food?.unit_amount) {
    const qty = Number($('#add-amount').value) || 0;
    $('#add-amount').value = $('#add-unit').value === 'unit' ? r1(qty / food.unit_amount) || 1 : r1(qty * food.unit_amount);
  }
  updatePreview();
});
$('#add-amount').addEventListener('input', updatePreview);
$('#add-form').addEventListener('submit', addEntry);
$('#rec-btn').addEventListener('click', recommendNow);
$('#food-search').addEventListener('input', renderFoodList);
$('#food-available').addEventListener('change', renderFoodList);
$('#new-food-btn').addEventListener('click', () => openEditor(null));
$('#food-cancel').addEventListener('click', () => { $('#food-editor').hidden = true; });
$('#food-form').addEventListener('submit', saveFood);
$('#import-btn').addEventListener('click', importFoods);
$('#settings-form').addEventListener('submit', saveSettings);

fillMealSelect($('#add-meal'), defaultMeal());
fillMealSelect($('#rec-meal'), defaultMeal() === 'breakfast' ? 'lunch' : defaultMeal());
run(refresh);
