import { getSql } from "@/lib/db";
import { buildPayload, type ScriptLang, type ScriptStatus } from "./payload";
import { seal } from "./seal";

const TOKEN = /^[A-Za-z0-9_-]{20,80}$/;

type GateRow = {
  key_id: string;
  user_id: string;
  script_id: string;
  revoked: boolean;
  hwid_lock: string;
  key_notice: string;
  name: string;
  lang: ScriptLang;
  body: string;
  status: ScriptStatus;
  notice: string;
};

const hits = new Map<string, { n: number; reset: number }>();

function limited(token: string): boolean {
  const now = Date.now();
  const row = hits.get(token);
  if (!row || now > row.reset) {
    hits.set(token, { n: 1, reset: now + 60_000 });
    return false;
  }
  row.n += 1;
  return row.n > 60;
}

function cleanHwid(value: string | null): string {
  return (value ?? "").replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 64);
}

function text(body: string, status = 200, type = "text/plain; charset=utf-8"): Response {
  return new Response(body, {
    status,
    headers: { "content-type": type, "cache-control": "no-store" },
  });
}

function sealedPage(): Response {
  const html = `<!doctype html>
<html lang="ar" dir="rtl">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>سِتر — الرابط مختوم</title>
<style>
  :root { color-scheme: dark; }
  body { margin: 0; min-height: 100vh; display: grid; place-items: center; background: #10140f; color: #ece6d6; font-family: "IBM Plex Sans Arabic", Tahoma, sans-serif; }
  main { max-width: 28rem; padding: 2rem 1.25rem; text-align: center; }
  .seal { width: 3.5rem; height: 3.5rem; margin: 0 auto 1rem; border: 1.5px solid #e0a24a; border-radius: 1rem; display: grid; place-items: center; }
  .seal span { width: 0.45rem; height: 1.6rem; background: #e0a24a; border-radius: 999px; }
  h1 { font-size: 1.6rem; margin: 0 0 0.5rem; font-weight: 600; }
  p { margin: 0; color: #8f8a7c; line-height: 1.6; }
</style>
</head>
<body>
<main>
  <div class="seal" aria-hidden="true"><span></span></div>
  <h1>الرابط مختوم</h1>
  <p>سورس السكربت ما ينعرض هنا. التشغيل يصير من اللودر فقط، والنص اللي يرجعه الخادم مشفّر.</p>
</main>
</body>
</html>`;
  return text(html, 200, "text/html; charset=utf-8");
}

function browserDocument(request: Request, url: URL): boolean {
  if (url.searchParams.get("raw") === "1") return false;
  if (request.headers.get("sec-fetch-dest") === "document") return true;
  return (request.headers.get("accept") ?? "").includes("text/html");
}

async function lookup(token: string): Promise<GateRow | null> {
  const sql = await getSql();
  const rows = await sql<GateRow>`
    select k.id as key_id, k.user_id, k.script_id, k.revoked,
           k.hwid as hwid_lock, k.notice as key_notice,
           s.name, s.lang, s.body, s.status, s.notice
    from script_keys k
    join scripts s on s.id = k.script_id and s.user_id = k.user_id
    where k.token = ${token}
    limit 1
  `;
  return rows[0] ?? null;
}

async function touch(row: GateRow, hwid: string) {
  const sql = await getSql();
  const runnerId = crypto.randomUUID();
  await sql`
    update script_keys set last_used_at = now()
    where id = ${row.key_id} and user_id = ${row.user_id}
  `;
  await sql`
    insert into runners (id, user_id, script_id, key_id, hwid, hits, last_seen)
    values (${runnerId}, ${row.user_id}, ${row.script_id}, ${row.key_id}, ${hwid}, 1, now())
    on conflict (key_id, hwid) do update
      set hits = runners.hits + 1, last_seen = now()
  `;
}

function noticeFor(row: GateRow): string {
  const own = row.key_notice.trim();
  if (own) return own;
  return row.notice.trim();
}

export async function handleBoot(request: Request): Promise<Response> {
  const url = new URL(request.url);
  if (browserDocument(request, url)) return sealedPage();
  const token = url.searchParams.get("k") ?? "";
  if (!TOKEN.test(token)) return text("SITR0.DENY");
  if (limited(token)) return text("SITR0.DENY");
  try {
    const row = await lookup(token);
    if (!row || row.revoked) return text(row?.revoked ? "SITR0.REVOKED" : "SITR0.DENY");
    const hwid = cleanHwid(url.searchParams.get("h"));
    if (row.hwid_lock && row.hwid_lock !== hwid) return text("SITR0.HWID");
    await touch(row, hwid);
    const payload = buildPayload({
      lang: row.lang,
      status: row.status,
      message: noticeFor(row),
      title: row.name,
      body: row.status === "live" ? row.body : "",
    });
    const cipher = await seal(payload, token);
    return text(`SITR1.${cipher}`);
  } catch {
    console.error("[sitr] boot failed");
    return text("SITR0.DENY");
  }
}

export async function handlePulse(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const token = url.searchParams.get("k") ?? "";
  if (!TOKEN.test(token) || limited(token)) return text("DENY");
  try {
    const row = await lookup(token);
    if (!row || row.revoked) return text("DENY");
    const hwid = cleanHwid(url.searchParams.get("h"));
    if (row.hwid_lock && row.hwid_lock !== hwid) return text("HWID");
    await touch(row, hwid);
    const message = noticeFor(row);
    if (row.status === "killed") return text(`KILL\n${message || "المالك أوقف هذا اللودر."}`);
    if (row.status === "paused") return text(`PAUSE\n${message || "السكربت واقف مؤقتاً."}`);
    return text(message ? `LIVE\n${message}` : "LIVE");
  } catch {
    return text("DENY");
  }
}
