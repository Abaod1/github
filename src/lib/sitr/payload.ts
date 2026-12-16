export type ScriptLang = "lua" | "js";
export type ScriptStatus = "live" | "paused" | "killed";

function luaQuote(value: string): string {
  let out = '"';
  for (const ch of value) {
    const code = ch.codePointAt(0) ?? 0;
    if (ch === "\\") out += "\\\\";
    else if (ch === '"') out += '\\"';
    else if (ch === "\n") out += "\\n";
    else if (ch === "\r") out += "\\r";
    else if (code < 32 || code === 127) out += `\\x${code.toString(16).padStart(2, "0")}`;
    else out += ch;
  }
  return `${out}"`;
}

function stoppedLine(status: ScriptStatus, message: string): string {
  if (message.trim()) return message.trim();
  if (status === "paused") return "السكربت واقف مؤقتاً من المالك.";
  return "المالك أوقف هذا اللودر.";
}

/** Wrapper first, owner source only when live — and only as a quoted string so a syntax error still shows the notice. */
export function buildPayload(input: {
  lang: ScriptLang;
  status: ScriptStatus;
  message: string;
  title: string;
  body: string;
}): string {
  const message = input.status === "live" ? input.message.trim() : stoppedLine(input.status, input.message);
  if (input.lang === "js") return buildJs(input.status, message, input.title, input.body);
  return buildLua(input.status, message, input.title, input.body);
}

function buildLua(status: ScriptStatus, message: string, title: string, body: string): string {
  const user =
    status === "live"
      ? `
local __src = ${luaQuote(body)}
local __load = loadstring or load
local __fn, __err = __load(__src)
if not __fn then
  warn("[سِتر] " .. tostring(__err))
  return
end
__fn()
`
      : "\nreturn\n";

  return `local __sitr_status = ${luaQuote(status)}
local __sitr_message = ${luaQuote(message)}
local __sitr_title = ${luaQuote(title)}
local function __sitr_note(text)
  if text == nil or text == "" then return end
  print("[سِتر] " .. tostring(text))
  pcall(function()
    local g = rawget(_G, "game")
    if type(g) == "userdata" or type(g) == "table" then
      local starter = g:GetService("StarterGui")
      starter:SetCore("SendNotification", {
        Title = __sitr_title,
        Text = tostring(text),
        Duration = 8,
      })
    end
  end)
end
if __sitr_status ~= "live" then
  __sitr_note(__sitr_message)
  return
end
if __sitr_message ~= "" then __sitr_note(__sitr_message) end
local __spawn = (task and task.spawn) or rawget(_G, "spawn")
if __spawn then
  __spawn(function()
    while not rawget(_G, "__SITR_STOP") do
      if task and task.wait then task.wait(20) else break end
      local ok, res = pcall(function()
        local pull = rawget(_G, "__SITR_PULL")
        if type(pull) == "function" then return pull() end
      end)
      if ok and type(res) == "string" then
        local nl = string.find(res, "\\n", 1, true)
        local kind = nl and res:sub(1, nl - 1) or res
        local note = nl and res:sub(nl + 1) or ""
        if kind == "KILL" or kind == "PAUSE" then
          __sitr_note(note ~= "" and note or "المالك أوقف التشغيل.")
          _G.__SITR_STOP = true
          break
        elseif kind == "LIVE" and note ~= "" then
          __sitr_note(note)
        end
      end
    end
  end)
end
${user}`;
}

function buildJs(status: ScriptStatus, message: string, title: string, body: string): string {
  const user =
    status === "live"
      ? `
try {
  const __fn = new Function(${JSON.stringify(body)});
  __fn();
} catch (__err) {
  console.warn("[سِتر] " + __err);
}
`
      : "";

  return `const __sitr = ${JSON.stringify({ status, message, title })};
const __sitrNote = (text) => { if (text) console.info("[سِتر] " + text); };
if (__sitr.status !== "live") {
  __sitrNote(__sitr.message);
  throw new Error("SITR_STOPPED");
}
if (__sitr.message) __sitrNote(__sitr.message);
if (typeof globalThis.__SITR_PULL === "function") {
  const __timer = setInterval(async () => {
    try {
      const res = await globalThis.__SITR_PULL();
      if (typeof res !== "string") return;
      const nl = res.indexOf("\\n");
      const kind = nl === -1 ? res : res.slice(0, nl);
      const note = nl === -1 ? "" : res.slice(nl + 1);
      if (kind === "KILL" || kind === "PAUSE") {
        __sitrNote(note || "المالك أوقف التشغيل.");
        clearInterval(__timer);
      } else if (kind === "LIVE" && note) __sitrNote(note);
    } catch (__e) {}
  }, 20000);
}
${user}`;
}
