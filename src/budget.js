// A tiny Durable Object that keeps today's spend of the free Workers AI allowance and per-visitor counts.
// Everything here is plain arithmetic; no model can talk its way past it.
export class Budget {
  constructor(state) { this.state = state; }

  async fetch(request) {
    const url = new URL(request.url);
    const day = new Date().toISOString().slice(0, 10);
    const s = this.state.storage;
    if (url.pathname === '/read') {
      return Response.json({ day, neurons: (await s.get(`n:${day}`)) ?? 0, calls: (await s.get(`c:${day}`)) ?? 0 });
    }
    if (url.pathname === '/add') {
      const { neurons = 0 } = await request.json();
      const total = ((await s.get(`n:${day}`)) ?? 0) + Number(neurons);
      await s.put(`n:${day}`, total);
      await s.put(`c:${day}`, ((await s.get(`c:${day}`)) ?? 0) + 1);
      return Response.json({ day, neurons: total });
    }
    if (url.pathname === '/floor') {
      // Raise today's total to a figure measured elsewhere (never lowers it).
      const { neurons = 0 } = await request.json();
      const total = Math.max((await s.get(`n:${day}`)) ?? 0, Number(neurons));
      await s.put(`n:${day}`, total);
      return Response.json({ day, neurons: total });
    }
    if (url.pathname === '/visit') {
      // per-visitor daily limit; the visitor key is a hash, never an address
      const { key, limit } = await request.json();
      const k = `v:${day}:${key}`;
      const n = (await s.get(k)) ?? 0;
      if (n >= limit) return Response.json({ allowed: false, used: n });
      await s.put(k, n + 1);
      return Response.json({ allowed: true, used: n + 1 });
    }
    return new Response('not found', { status: 404 });
  }
}
