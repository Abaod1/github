import runtime from "./runtime.lua?raw";
import type { ScriptLang } from "./payload";

function luaQuote(value: string): string {
  return `"${value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\r/g, "\\r").replace(/\n/g, "\\n")}"`;
}

const REASONS = `local REASON = {
  DENY = "المفتاح ما يشتغل.",
  REVOKED = "المفتاح مسحوب.",
  HWID = "هذا الجهاز مو مقفول له.",
}`;

export function buildLuaLoader(base: string, token: string): string {
  return `-- سِتر | لودر
-- ما فيه سورس. يجيب نسخة مختومة ويفكها وقت التشغيل بس.
local KEY = ${luaQuote(token)}
local BASE = ${luaQuote(base.replace(/\/$/, ""))}
${REASONS}
${runtime}
local function sitr_http(url)
  local g = rawget(_G, "game")
  if type(g) == "userdata" or type(g) == "table" then
    if g.HttpGet then
      return g:HttpGet(url, true)
    end
  end
  if type(request) == "function" then
    local res = request({ Url = url, Method = "GET" })
    return res.Body or res.body
  end
  if type(http_request) == "function" then
    local res = http_request({ Url = url, Method = "GET" })
    return res.Body or res.body
  end
  if type(syn) == "table" and type(syn.request) == "function" then
    local res = syn.request({ Url = url, Method = "GET" })
    return res.Body or res.body
  end
  error("ما لقيت طلب HTTP")
end
local function sitr_hwid()
  local id = "anon"
  pcall(function()
    if type(gethwid) == "function" then id = gethwid() end
  end)
  pcall(function()
    if id == "anon" then
      local g = rawget(_G, "game")
      if g and g.GetService then
        id = g:GetService("RbxAnalyticsService"):GetClientId()
      end
    end
  end)
  id = tostring(id or "anon"):gsub("[^%w%._:%-]", ""):sub(1, 64)
  if id == "" then id = "anon" end
  return id
end
local HWID = sitr_hwid()
_G.__SITR_PULL = function()
  return sitr_http(BASE .. "/api/gate/pulse?k=" .. KEY .. "&h=" .. HWID)
end
local ok, body = pcall(function()
  return sitr_http(BASE .. "/api/gate/boot?k=" .. KEY .. "&h=" .. HWID .. "&raw=1")
end)
if not ok or type(body) ~= "string" then
  warn("[سِتر] تعذر الوصول للخزنة")
  return
end
if body:sub(1, 6) ~= "SITR1." then
  local code = body:match("^SITR0%.(%u+)") or "DENY"
  warn("[سِتر] " .. (REASON[code] or REASON.DENY))
  return
end
local opened, src = pcall(unseal, KEY, body:sub(7))
if not opened then
  warn("[سِتر] " .. tostring(src))
  return
end
local loadfn = loadstring or load
local fn, err = loadfn(src)
if not fn then
  warn("[سِتر] " .. tostring(err))
  return
end
fn()
`;
}

export function buildJsLoader(base: string, token: string): string {
  const root = base.replace(/\/$/, "");
  return `// سِتر | لودر
// ما فيه سورس. يجيب نسخة مختومة ويفكها وقت التشغيل بس.
const KEY = ${JSON.stringify(token)};
const BASE = ${JSON.stringify(root)};
const REASON = { DENY: "المفتاح ما يشتغل.", REVOKED: "المفتاح مسحوب.", HWID: "هذا الجهاز مو مقفول له." };
const concat = (parts) => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let o = 0;
  for (const p of parts) { out.set(p, o); o += p.length; }
  return out;
};
const sha256 = async (data) => {
  const copy = new Uint8Array(data.byteLength);
  copy.set(data);
  return new Uint8Array(await crypto.subtle.digest("SHA-256", copy));
};
const b64ToBytes = (value) => {
  const bin = atob(String(value).replace(/\\s/g, ""));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
};
const keystream = async (key, nonce, length) => {
  const keyBytes = new TextEncoder().encode(key);
  const out = new Uint8Array(length);
  let offset = 0;
  let counter = 0;
  while (offset < length) {
    const ctr = new Uint8Array([(counter >>> 24) & 255, (counter >>> 16) & 255, (counter >>> 8) & 255, counter & 255]);
    const block = await sha256(concat([keyBytes, nonce, ctr]));
    const take = Math.min(32, length - offset);
    out.set(block.subarray(0, take), offset);
    offset += take;
    counter += 1;
  }
  return out;
};
const openSeal = async (payload, key) => {
  const raw = b64ToBytes(payload);
  if (raw.length < 17) throw new Error("رد ناقص");
  const nonce = raw.subarray(0, 16);
  const enc = raw.subarray(16);
  const stream = await keystream(key, nonce, enc.length);
  const plain = new Uint8Array(enc.length);
  for (let i = 0; i < enc.length; i++) plain[i] = enc[i] ^ stream[i];
  const mac = plain.subarray(0, 8);
  const body = plain.subarray(8);
  const expect = (await sha256(body)).subarray(0, 8);
  for (let i = 0; i < 8; i++) if (mac[i] !== expect[i]) throw new Error("الختم ما طابق");
  return new TextDecoder().decode(body);
};
const hwid = "web";
globalThis.__SITR_PULL = async () => {
  const res = await fetch(BASE + "/api/gate/pulse?k=" + encodeURIComponent(KEY) + "&h=" + hwid, {
    cache: "no-store",
    headers: { Accept: "text/plain" },
  });
  return res.text();
};
const boot = await fetch(BASE + "/api/gate/boot?k=" + encodeURIComponent(KEY) + "&h=" + hwid + "&raw=1", {
  cache: "no-store",
  headers: { Accept: "text/plain" },
});
const text = await boot.text();
if (!text.startsWith("SITR1.")) {
  const code = (text.match(/^SITR0\\.(\\w+)/) || [])[1] || "DENY";
  console.warn("[سِتر] " + (REASON[code] || REASON.DENY));
} else {
  const src = await openSeal(text.slice(6), KEY);
  const fn = new Function(src);
  fn();
}
`;
}

export function buildLoader(lang: ScriptLang, base: string, token: string): string {
  return lang === "js" ? buildJsLoader(base, token) : buildLuaLoader(base, token);
}
