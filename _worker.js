const KEY = "QUAH5kBueTfaxwxzzNDNRtMUJ4SrJQDB";
const STAFF = new Map([
  ["7duiii", "f"],
  ["cilaniz", "f"],
  ["josethy_y9", "m"],
  ["ghudwq", "m"]
]);
const TTL_USER = 420000;
const TTL_STAFF = 150000;
const MIN_GAP = 8000;
const MAX_LIST = 80;
const MAX_JOBS = 4000;
const MAX_PER_JOB = 200;
const MAX_GAPS = 5000;
const HEADERS = { "content-type": "application/json", "cache-control": "no-store" };

function reply(body, status) {
  return new Response(body, { status: status || 200, headers: HEADERS });
}

class Book {
  constructor() {
    this.jobs = new Map();
    this.bound = new Map();
    this.nextSweep = 0;
  }

  sweep(now) {
    if (now < this.nextSweep) return;
    this.nextSweep = now + 60000;
    for (const [job, members] of this.jobs) {
      for (const [id, entry] of members) {
        if (entry.e <= now) members.delete(id);
      }
      if (members.size === 0) this.jobs.delete(job);
    }
  }

  touch(job, id, name, want) {
    const now = Date.now();
    this.sweep(now);
    const role = STAFF.get(name) || "u";
    if (role !== "u") {
      const owner = this.bound.get(name);
      if (owner === undefined) this.bound.set(name, id);
      else if (owner !== id) return null;
    }
    let members = this.jobs.get(job);
    if (!members) {
      if (this.jobs.size >= MAX_JOBS) return '{"l":[]}';
      members = new Map();
      this.jobs.set(job, members);
    }
    if (members.has(id) || members.size < MAX_PER_JOB) {
      members.set(id, { r: role, e: now + (role === "u" ? TTL_USER : TTL_STAFF) });
    }
    if (!want) return '{"l":[]}';
    const list = [];
    for (const [other, entry] of members) {
      if (other === id || entry.e <= now) continue;
      const visible = role === "u" ? entry.r !== "u" : true;
      if (!visible) continue;
      list.push([other, entry.r]);
      if (list.length >= MAX_LIST) break;
    }
    return JSON.stringify({ l: list });
  }
}

const localBook = new Book();
const gaps = new Map();

function parse(params) {
  const id = params.get("i") || "";
  const name = (params.get("n") || "").toLowerCase();
  const job = params.get("j") || "";
  if (!/^\d{1,12}$/.test(id)) return null;
  if (!/^[a-z0-9_]{3,20}$/.test(name)) return null;
  if (!/^[0-9a-f-]{32,40}$/i.test(job)) return null;
  return { id: Number(id), name, job: job.toLowerCase(), want: params.get("q") === "1" };
}

export class Roster {
  constructor() {
    this.book = new Book();
  }

  async fetch(request) {
    const p = parse(new URL(request.url).searchParams);
    if (!p) return reply('{"e":1}', 400);
    const body = this.book.touch(p.job, p.id, p.name, p.want);
    if (body === null) return reply('{"e":3}', 403);
    return reply(body);
  }
}

export default {
  async fetch(request, env) {
    if (request.method !== "GET") return reply('{"e":1}', 405);
    const url = new URL(request.url);
    if (url.pathname !== "/h") return reply('{"e":1}', 404);
    if (url.searchParams.get("k") !== KEY) return reply('{"e":3}', 403);
    const p = parse(url.searchParams);
    if (!p) return reply('{"e":1}', 400);
    const now = Date.now();
    const last = gaps.get(p.id);
    if (last !== undefined && now - last < MIN_GAP) return reply('{"e":2}', 429);
    if (gaps.size >= MAX_GAPS) gaps.clear();
    gaps.set(p.id, now);
    if (env && env.ROSTER) {
      const stub = env.ROSTER.get(env.ROSTER.idFromName("book"));
      return stub.fetch("https://roster/?" + url.searchParams.toString());
    }
    const body = localBook.touch(p.job, p.id, p.name, p.want);
    if (body === null) return reply('{"e":3}', 403);
    return reply(body);
  }
};
