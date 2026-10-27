// Minimal stateless MCP server over Streamable HTTP (JSON responses only).
// Lets Claude Code, Codex or any MCP client read and update the food library.
import * as core from './core.js';
import { DAY_TYPES, MEALS, isAvailable } from './logic.js';
import { tokenMatches } from './access.js';

const SUPPORTED_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];
const SERVER_INFO = { name: 'diet-dashboard', version: '0.1.0' };

const date = { type: 'string', description: 'YYYY-MM-DD. Defaults to today (Asia/Shanghai).' };
const food = { type: 'string', description: 'Food id or name (exact or a unique part of the name).' };
const unit = {
  type: 'string',
  enum: ['base', 'unit'],
  description: "'base' = grams/ml (default). 'unit' = the food's countable unit, e.g. 盒, 个, 包.",
};

const TOOLS = [
  {
    name: 'get_day',
    description: 'Targets, logged foods and totals for one day. total = eaten + planned; kcal_left and protein_gap are based on total.',
    inputSchema: { type: 'object', properties: { date } },
    run: (db, a, env) => core.getDay(db, a.date || core.today(env.TIMEZONE)),
  },
  {
    name: 'set_day_type',
    description: 'Sets the training type of a day, which decides the kcal target: strength 力量日, cardio 有氧日, rest 休息日.',
    inputSchema: {
      type: 'object',
      properties: { date, day_type: { type: 'string', enum: DAY_TYPES } },
      required: ['day_type'],
    },
    run: (db, a, env) => core.setDayType(db, a.date || core.today(env.TIMEZONE), a.day_type),
  },
  {
    name: 'list_foods',
    description: 'Food library. Nutrition values are per 100 g (or 100 ml when basis = ml). A food is available when track_stock = 1 and stock_amount > 0, or track_stock = 0 and available = 1.',
    inputSchema: {
      type: 'object',
      properties: {
        available_only: { type: 'boolean', description: 'Only foods in stock right now.' },
        query: { type: 'string', description: 'Filter by part of the name.' },
      },
    },
    run: async (db, a) => {
      let foods = await core.listFoods(db);
      if (a.available_only) foods = foods.filter(isAvailable);
      if (a.query) foods = foods.filter((f) => f.name.includes(a.query));
      return foods;
    },
  },
  {
    name: 'log_food',
    description: 'Adds a food to a day. status planned = intends to eat (counts toward the budget); eaten = already eaten (also deducts stock).',
    inputSchema: {
      type: 'object',
      properties: {
        date,
        food,
        amount: { type: 'number', description: 'Quantity in grams/ml, or in units when unit = unit.' },
        unit,
        meal: { type: 'string', enum: MEALS },
        status: { type: 'string', enum: ['planned', 'eaten'] },
      },
      required: ['food', 'amount', 'meal'],
    },
    run: (db, a, env) => core.addEntry(db, { ...a, date: a.date || core.today(env.TIMEZONE) }),
  },
  {
    name: 'update_entry',
    description: 'Changes a logged entry, e.g. mark a planned food as eaten (deducts stock) or change the amount.',
    inputSchema: {
      type: 'object',
      properties: {
        entry_id: { type: 'integer' },
        status: { type: 'string', enum: ['planned', 'eaten'] },
        amount: { type: 'number' },
        unit,
        meal: { type: 'string', enum: MEALS },
      },
      required: ['entry_id'],
    },
    run: (db, a) => core.updateEntry(db, a.entry_id, a),
  },
  {
    name: 'delete_entry',
    description: 'Removes a logged entry. Stock is given back if it was eaten.',
    inputSchema: { type: 'object', properties: { entry_id: { type: 'integer' } }, required: ['entry_id'] },
    run: (db, a) => core.deleteEntry(db, a.entry_id),
  },
  {
    name: 'recommend_protein',
    description: 'Suggests combinations of foods currently in stock that close the remaining protein gap with the fewest calories.',
    inputSchema: {
      type: 'object',
      properties: {
        date,
        meal: { type: 'string', enum: MEALS, description: 'Only foods allowed for this meal.' },
        cold_only: { type: 'boolean', description: 'Only foods that can be eaten cold (dinner rule).' },
      },
    },
    run: (db, a, env) => core.recommendFor(db, {
      date: a.date || core.today(env.TIMEZONE), meal: a.meal, coldOnly: Boolean(a.cold_only),
    }),
  },
  {
    name: 'adjust_stock',
    description: 'Records buying, using up or correcting stock. Give set (new total) or delta (+ bought, - used). Turns stock tracking on for the food.',
    inputSchema: {
      type: 'object',
      properties: {
        food,
        set: { type: 'number' },
        delta: { type: 'number' },
        unit,
        reason: { type: 'string', description: 'e.g. bought, finished, correction' },
      },
      required: ['food'],
    },
    run: (db, a) => core.adjustStock(db, a.food, a),
  },
  {
    name: 'add_food',
    description: 'Adds a food to the library, or updates it when the name already exists. Values per 100 g / 100 ml of the food as eaten (cooked weight for cooked food). Set verified only when the numbers come from a package label.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string' },
        category: { type: 'string', description: 'protein, carb, veg, fruit, fat, dairy, snack, other' },
        basis: { type: 'string', enum: ['g', 'ml'] },
        kcal: { type: 'number' },
        protein: { type: 'number' },
        carbs: { type: 'number' },
        fat: { type: 'number' },
        unit_name: { type: 'string', description: 'Countable unit, e.g. 盒' },
        unit_amount: { type: 'number', description: 'Grams/ml in one unit' },
        default_amount: { type: 'number' },
        cold_ok: { type: 'boolean' },
        verified: { type: 'boolean' },
        source: { type: 'string', description: 'Where the numbers come from (label, URL, estimate)' },
        notes: { type: 'string' },
      },
      required: ['name', 'kcal', 'protein'],
    },
    run: async (db, a) => core.importFoods(db, [a]),
  },
  {
    name: 'update_food',
    description: 'Changes fields of an existing food (nutrition values, unit, availability, archived).',
    inputSchema: {
      type: 'object',
      properties: { food, changes: { type: 'object', description: 'Fields to change, same names as add_food plus available and archived.' } },
      required: ['food', 'changes'],
    },
    run: (db, a) => core.updateFood(db, a.food, a.changes),
  },
  {
    name: 'get_settings',
    description: 'Protein target, kcal targets per day type, phase (cut/maintain) and the kcal floor.',
    inputSchema: { type: 'object', properties: {} },
    run: (db) => core.getSettings(db),
  },
];

const rpcResult = (id, result) => ({ jsonrpc: '2.0', id, result });
const rpcError = (id, code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });

async function handleMessage(msg, env) {
  if (!msg || msg.jsonrpc !== '2.0' || typeof msg.method !== 'string') {
    return rpcError(msg?.id ?? null, -32600, 'invalid request');
  }
  const isNotification = msg.id === undefined || msg.id === null;
  if (isNotification) return null;

  switch (msg.method) {
    case 'initialize': {
      const requested = msg.params?.protocolVersion;
      return rpcResult(msg.id, {
        protocolVersion: SUPPORTED_VERSIONS.includes(requested) ? requested : SUPPORTED_VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: SERVER_INFO,
        instructions: 'Personal diet dashboard. Daily protein target is usually 100 g. Use get_day first, '
          + 'recommend_protein to fill a gap from foods in stock, and log_food / update_entry to record meals. '
          + 'Never invent nutrition values: if a food is missing, look it up and say where the numbers came from.',
      });
    }
    case 'ping':
      return rpcResult(msg.id, {});
    case 'tools/list':
      return rpcResult(msg.id, {
        tools: TOOLS.map(({ name, description, inputSchema }) => ({ name, description, inputSchema })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((t) => t.name === msg.params?.name);
      if (!tool) return rpcError(msg.id, -32602, `unknown tool: ${msg.params?.name}`);
      try {
        const data = await tool.run(env.DB, msg.params.arguments || {}, env);
        return rpcResult(msg.id, { content: [{ type: 'text', text: JSON.stringify(data, null, 2) }] });
      } catch (e) {
        const message = e instanceof core.HttpError ? e.message : 'internal error';
        if (!(e instanceof core.HttpError)) console.error('tool failed', msg.params.name, e);
        return rpcResult(msg.id, { content: [{ type: 'text', text: message }], isError: true });
      }
    }
    default:
      return rpcError(msg.id, -32601, `method not found: ${msg.method}`);
  }
}

export async function handleMcp(request, env) {
  if (!env.MCP_TOKEN) return new Response('MCP is disabled: MCP_TOKEN is not set', { status: 503 });
  const auth = request.headers.get('authorization') || '';
  if (!tokenMatches(auth.replace(/^Bearer\s+/i, ''), env.MCP_TOKEN)) {
    return new Response('unauthorized', { status: 401, headers: { 'www-authenticate': 'Bearer' } });
  }
  if (request.method !== 'POST') return new Response('method not allowed', { status: 405, headers: { allow: 'POST' } });

  let payload;
  try {
    payload = await request.json();
  } catch {
    return Response.json(rpcError(null, -32700, 'parse error'), { status: 400 });
  }
  const messages = Array.isArray(payload) ? payload : [payload];
  const replies = (await Promise.all(messages.map((m) => handleMessage(m, env)))).filter(Boolean);
  if (!replies.length) return new Response(null, { status: 202 });
  return Response.json(Array.isArray(payload) ? replies : replies[0]);
}
