// REST API used by the web dashboard.
import * as core from './core.js';

const json = (data, status = 200) => new Response(JSON.stringify(data), {
  status,
  headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
});

async function body(request) {
  try {
    return await request.json();
  } catch {
    throw new core.HttpError(400, 'request body must be JSON');
  }
}

export async function handleApi(request, env, url) {
  const db = env.DB;
  const { pathname, searchParams } = url;
  const method = request.method;
  const date = searchParams.get('date') || core.today(env.TIMEZONE);
  let m;

  if (pathname === '/api/settings') {
    if (method === 'GET') return json(await core.getSettings(db));
    if (method === 'PUT') return json(await core.updateSettings(db, await body(request)));
  }

  if (pathname === '/api/day') {
    if (method === 'GET') return json(await core.getDay(db, date));
    if (method === 'PUT') {
      const b = await body(request);
      return json(await core.setDayType(db, b.date || date, b.day_type));
    }
  }

  if (pathname === '/api/foods') {
    if (method === 'GET') return json(await core.listFoods(db, { includeArchived: searchParams.get('all') === '1' }));
    if (method === 'POST') return json(await core.createFood(db, await body(request)), 201);
  }

  if (pathname === '/api/foods/import' && method === 'POST') {
    return json(await core.importFoods(db, await body(request)));
  }

  if ((m = pathname.match(/^\/api\/foods\/(\d+)$/)) && method === 'PATCH') {
    return json(await core.updateFood(db, m[1], await body(request)));
  }

  if ((m = pathname.match(/^\/api\/foods\/(\d+)\/stock$/))) {
    if (method === 'POST') return json(await core.adjustStock(db, m[1], await body(request)));
    if (method === 'GET') return json(await core.stockEvents(db, m[1], searchParams.get('limit')));
  }

  if (pathname === '/api/entries' && method === 'POST') {
    const b = await body(request);
    return json(await core.addEntry(db, { ...b, date: b.date || date }), 201);
  }

  if ((m = pathname.match(/^\/api\/entries\/(\d+)$/))) {
    if (method === 'PATCH') return json(await core.updateEntry(db, m[1], await body(request)));
    if (method === 'DELETE') return json(await core.deleteEntry(db, m[1]));
  }

  if (pathname === '/api/recommend' && method === 'GET') {
    return json(await core.recommendFor(db, {
      date,
      meal: searchParams.get('meal') || undefined,
      coldOnly: searchParams.get('cold') === '1',
    }));
  }

  return json({ error: 'not found' }, 404);
}

export { json };
