import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { authMiddleware } from "@/lib/auth/middleware";
import { getSql } from "@/lib/db";
import { newId, newToken } from "./seal";

const langSchema = z.enum(["lua", "js"]);
const statusSchema = z.enum(["live", "paused", "killed"]);

export type ScriptSummary = {
  id: string;
  name: string;
  lang: "lua" | "js";
  status: "live" | "paused" | "killed";
  version: number;
  notice: string;
  updatedAt: string;
  liveRunners: number;
  activeKeys: number;
};

export type KeyInfo = {
  id: string;
  label: string;
  token: string;
  revoked: boolean;
  hwid: string;
  notice: string;
  lastUsedAt: string | null;
};

export type RunnerInfo = {
  id: string;
  keyId: string;
  label: string;
  hwid: string;
  hits: number;
  lastSeen: string;
  live: boolean;
};

export type MessageInfo = {
  id: string;
  body: string;
  keyId: string | null;
  createdAt: string;
};

export type ScriptDetail = ScriptSummary & {
  body: string;
  keys: KeyInfo[];
  runners: RunnerInfo[];
  messages: MessageInfo[];
};

function fail(message: string): never {
  throw new Error(message);
}

function parse<T>(schema: z.ZodType<T>, input: unknown): T {
  const result = schema.safeParse(input);
  if (!result.success) fail("البيانات ناقصة أو أطول من المسموح.");
  return result.data;
}

function iso(value: unknown): string {
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "string" && value) {
    const date = new Date(value);
    if (!Number.isNaN(date.getTime())) return date.toISOString();
  }
  return new Date(0).toISOString();
}

function isoOrNull(value: unknown): string | null {
  if (value == null) return null;
  return iso(value);
}

const summarySelect = `
  select s.id, s.name, s.lang, s.status, s.version, s.notice, s.updated_at,
    (select count(*)::int from script_keys k
      where k.script_id = s.id and k.user_id = s.user_id and k.revoked = false) as active_keys,
    (select count(*)::int from runners r
      where r.script_id = s.id and r.user_id = s.user_id
        and r.last_seen > now() - interval '90 seconds') as live_runners
  from scripts s
`;

type SummaryRow = {
  id: string;
  name: string;
  lang: "lua" | "js";
  status: "live" | "paused" | "killed";
  version: number;
  notice: string;
  updated_at: unknown;
  active_keys: number;
  live_runners: number;
};

function toSummary(row: SummaryRow): ScriptSummary {
  return {
    id: row.id,
    name: row.name,
    lang: row.lang,
    status: row.status,
    version: Number(row.version),
    notice: row.notice,
    updatedAt: iso(row.updated_at),
    liveRunners: Number(row.live_runners),
    activeKeys: Number(row.active_keys),
  };
}

export const listScripts = createServerFn({ method: "GET" })
  .middleware([authMiddleware])
  .handler(async ({ context }): Promise<ScriptSummary[]> => {
    const sql = await getSql();
    const rows = await sql.query<SummaryRow>(
      `${summarySelect} where s.user_id = $1 order by s.updated_at desc limit 40`,
      [context.userId],
    );
    return rows.map(toSummary);
  });

const idSchema = z.object({ id: z.string().min(8).max(80) });

export const getScript = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(idSchema, input))
  .handler(async ({ context, data }): Promise<ScriptDetail> => {
    const sql = await getSql();
    const rows = await sql.query<SummaryRow & { body: string }>(
      `${summarySelect.replace("from scripts s", ", s.body from scripts s")} where s.id = $1 and s.user_id = $2 limit 1`,
      [data.id, context.userId],
    );
    const row = rows[0];
    if (!row) fail("ما لقيت السكربت.");

    const keys = await sql<KeyRow>`
      select id, label, token, revoked, hwid, notice, last_used_at
      from script_keys
      where script_id = ${data.id} and user_id = ${context.userId}
      order by created_at asc
    `;
    const runners = await sql<RunnerRow>`
      select r.id, r.key_id, r.hwid, r.hits, r.last_seen,
             (r.last_seen > now() - interval '90 seconds') as live,
             k.label
      from runners r
      join script_keys k on k.id = r.key_id and k.user_id = r.user_id
      where r.script_id = ${data.id} and r.user_id = ${context.userId}
      order by r.last_seen desc
      limit 40
    `;
    const messages = await sql<MsgRow>`
      select id, body, key_id, created_at
      from script_messages
      where script_id = ${data.id} and user_id = ${context.userId}
      order by created_at desc
      limit 12
    `;

    return {
      ...toSummary(row),
      body: row.body,
      keys: keys.map((key) => ({
        id: key.id,
        label: key.label,
        token: key.token,
        revoked: Boolean(key.revoked),
        hwid: key.hwid,
        notice: key.notice,
        lastUsedAt: isoOrNull(key.last_used_at),
      })),
      runners: runners.map((runner) => ({
        id: runner.id,
        keyId: runner.key_id,
        label: runner.label,
        hwid: runner.hwid,
        hits: Number(runner.hits),
        lastSeen: iso(runner.last_seen),
        live: Boolean(runner.live),
      })),
      messages: messages.map((message) => ({
        id: message.id,
        body: message.body,
        keyId: message.key_id,
        createdAt: iso(message.created_at),
      })),
    };
  });

type KeyRow = {
  id: string;
  label: string;
  token: string;
  revoked: boolean;
  hwid: string;
  notice: string;
  last_used_at: unknown;
};

type RunnerRow = {
  id: string;
  key_id: string;
  hwid: string;
  hits: number;
  last_seen: unknown;
  live: boolean;
  label: string;
};

type MsgRow = {
  id: string;
  body: string;
  key_id: string | null;
  created_at: unknown;
};

const createSchema = z.object({
  name: z.string().trim().min(1).max(80),
  lang: langSchema,
  body: z.string().min(1).max(200_000),
});

export const createScript = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(createSchema, input))
  .handler(async ({ context, data }): Promise<{ id: string; token: string }> => {
    const sql = await getSql();
    const count = await sql<{ n: number }>`
      select count(*)::int as n from scripts where user_id = ${context.userId}
    `;
    if (Number(count[0]?.n ?? 0) >= 40) fail("وصلت حد السكربتات.");
    const id = newId();
    const keyId = newId();
    const token = newToken();
    await sql`
      insert into scripts (id, user_id, name, lang, body)
      values (${id}, ${context.userId}, ${data.name}, ${data.lang}, ${data.body})
    `;
    await sql`
      insert into script_keys (id, user_id, script_id, token, label)
      values (${keyId}, ${context.userId}, ${id}, ${token}, ${"الأساسي"})
    `;
    return { id, token };
  });

const updateSchema = z.object({
  id: z.string().min(8).max(80),
  name: z.string().trim().min(1).max(80),
  body: z.string().min(1).max(200_000),
});

export const updateScript = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(updateSchema, input))
  .handler(async ({ context, data }): Promise<{ version: number }> => {
    const sql = await getSql();
    const rows = await sql<{ version: number }>`
      update scripts set
        name = ${data.name},
        body = ${data.body},
        version = case when body is distinct from ${data.body} then version + 1 else version end,
        updated_at = now()
      where id = ${data.id} and user_id = ${context.userId}
      returning version
    `;
    const row = rows[0];
    if (!row) fail("ما لقيت السكربت.");
    return { version: Number(row.version) };
  });

const statusInput = z.object({
  id: z.string().min(8).max(80),
  status: statusSchema,
});

export const setStatus = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(statusInput, input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const sql = await getSql();
    const rows = await sql<{ id: string }>`
      update scripts set status = ${data.status}, updated_at = now()
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows[0]) fail("ما لقيت السكربت.");
    return { ok: true };
  });

export const deleteScript = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(idSchema, input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const sql = await getSql();
    const rows = await sql<{ id: string }>`
      delete from scripts where id = ${data.id} and user_id = ${context.userId} returning id
    `;
    if (!rows[0]) fail("ما لقيت السكربت.");
    return { ok: true };
  });

const keyCreate = z.object({
  scriptId: z.string().min(8).max(80),
  label: z.string().trim().max(40).default(""),
});

export const createKey = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(keyCreate, input))
  .handler(async ({ context, data }): Promise<{ id: string; token: string }> => {
    const sql = await getSql();
    const owned = await sql<{ id: string }>`
      select id from scripts where id = ${data.scriptId} and user_id = ${context.userId} limit 1
    `;
    if (!owned[0]) fail("ما لقيت السكربت.");
    const count = await sql<{ n: number }>`
      select count(*)::int as n from script_keys
      where script_id = ${data.scriptId} and user_id = ${context.userId}
    `;
    if (Number(count[0]?.n ?? 0) >= 20) fail("وصلت حد المفاتيح.");
    const id = newId();
    const token = newToken();
    const label = data.label || `مفتاح ${Number(count[0]?.n ?? 0) + 1}`;
    await sql`
      insert into script_keys (id, user_id, script_id, token, label)
      values (${id}, ${context.userId}, ${data.scriptId}, ${token}, ${label})
    `;
    return { id, token };
  });

const revokeSchema = z.object({
  id: z.string().min(8).max(80),
  revoked: z.boolean(),
});

export const setKeyRevoked = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(revokeSchema, input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const sql = await getSql();
    const rows = await sql<{ id: string }>`
      update script_keys set revoked = ${data.revoked}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows[0]) fail("ما لقيت المفتاح.");
    return { ok: true };
  });

const hwidSchema = z.object({
  id: z.string().min(8).max(80),
  hwid: z.string().max(64),
});

export const setKeyHwid = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(hwidSchema, input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const hwid = data.hwid.replace(/[^A-Za-z0-9_.:-]/g, "").slice(0, 64);
    const sql = await getSql();
    const rows = await sql<{ id: string }>`
      update script_keys set hwid = ${hwid}
      where id = ${data.id} and user_id = ${context.userId}
      returning id
    `;
    if (!rows[0]) fail("ما لقيت المفتاح.");
    return { ok: true };
  });

const messageSchema = z.object({
  scriptId: z.string().min(8).max(80),
  keyId: z.string().min(8).max(80).nullable(),
  body: z.string().max(500),
});

export const sendMessage = createServerFn({ method: "POST" })
  .middleware([authMiddleware])
  .validator((input: unknown) => parse(messageSchema, input))
  .handler(async ({ context, data }): Promise<{ ok: true }> => {
    const body = data.body.replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "").trim();
    const sql = await getSql();
    const owned = await sql<{ id: string }>`
      select id from scripts where id = ${data.scriptId} and user_id = ${context.userId} limit 1
    `;
    if (!owned[0]) fail("ما لقيت السكربت.");
    if (data.keyId) {
      const key = await sql<{ id: string }>`
        update script_keys set notice = ${body}
        where id = ${data.keyId} and script_id = ${data.scriptId} and user_id = ${context.userId}
        returning id
      `;
      if (!key[0]) fail("ما لقيت المفتاح.");
    } else {
      await sql`
        update scripts set notice = ${body}, updated_at = now()
        where id = ${data.scriptId} and user_id = ${context.userId}
      `;
    }
    if (body) {
      await sql`
        insert into script_messages (id, user_id, script_id, key_id, body)
        values (${newId()}, ${context.userId}, ${data.scriptId}, ${data.keyId}, ${body})
      `;
    }
    return { ok: true };
  });
