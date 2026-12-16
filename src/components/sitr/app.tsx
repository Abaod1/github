import { useCallback, useEffect, useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import {
  Copy,
  KeyRound,
  Lock,
  Pause,
  Play,
  Plus,
  Radio,
  Send,
  Shield,
  Square,
  Trash2,
} from "lucide-react";
import { GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { UserButton } from "@/lib/auth/gates";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { buildLoader } from "@/lib/sitr/loader";
import { publicBase } from "@/lib/sitr/origin";
import { openSeal } from "@/lib/sitr/seal";
import {
  createKey,
  createScript,
  deleteScript,
  getScript,
  listScripts,
  sendMessage,
  setKeyHwid,
  setKeyRevoked,
  setStatus,
  updateScript,
  type KeyInfo,
  type ScriptDetail,
  type ScriptSummary,
} from "@/lib/sitr/vault";
import { Mark } from "./mark";

const SAMPLE_LUA = `print("[سِتر] السكربت اشتغل")
pcall(function()
  game:GetService("StarterGui"):SetCore("SendNotification", {
    Title = "سِتر",
    Text = "اللودر اشتغل، والسّورس ما انعرض.",
    Duration = 6,
  })
end)
`;

const SAMPLE_JS = `console.info("[سِتر] السكربت اشتغل");
`;

const STATUS_LABEL = {
  live: "شغّال",
  paused: "واقف",
  killed: "موقوف",
} as const;

function messageOf(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return "صار خطأ. حاول مرة ثانية.";
}

async function copyText(value: string) {
  await navigator.clipboard.writeText(value);
  toast.success("اننسخ");
}

function maskToken(token: string): string {
  if (token.length < 12) return "••••";
  return `${token.slice(0, 4)}····${token.slice(-4)}`;
}

function ago(iso: string): string {
  const seconds = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (seconds < 20) return "الآن";
  if (seconds < 60) return `قبل ${Math.floor(seconds)} ث`;
  if (seconds < 3600) return `قبل ${Math.floor(seconds / 60)} د`;
  if (seconds < 86400) return `قبل ${Math.floor(seconds / 3600)} س`;
  return `قبل ${Math.floor(seconds / 86400)} ي`;
}

export function SitrApp() {
  const { user, isPending } = useCurrentUserState();

  return (
    <div className="sitr-grid min-h-screen">
      <header className="mx-auto flex w-full max-w-6xl flex-wrap items-center gap-3 px-4 py-4">
        <Mark className="size-9 text-brass" />
        <div className="min-w-0">
          <p className="text-xs font-medium tracking-widest text-brass">SITR</p>
          <p className="text-lg font-semibold leading-none">سِتر</p>
        </div>
        <div className="ms-auto flex min-w-0 items-center">{user ? <UserButton /> : null}</div>
      </header>
      <main className="mx-auto w-full max-w-6xl px-4 pb-16">
        {isPending ? <Pending /> : user ? <Vault userId={user.id} /> : <Pitch />}
      </main>
    </div>
  );
}

function Pending() {
  return (
    <div className="space-y-3" aria-busy="true">
      <div className="h-8 w-48 rounded-lg bg-raised" />
      <div className="h-24 rounded-2xl bg-surface" />
      <div className="h-24 rounded-2xl bg-surface" />
    </div>
  );
}

function Pitch() {
  return (
    <div className="sitr-rise mx-auto max-w-xl pt-6 sm:pt-12">
      <h1 className="text-3xl font-semibold leading-tight sm:text-4xl">
        خزّن السكربت. وزّع اللودر. السورس يبقى عندك.
      </h1>
      <p className="mt-4 text-pretty text-base leading-relaxed text-muted">
        تضيف السكربت من اللوحة، وسينسخ لك لودر جاهز. اللي يشغّله ما يشوف السورس في الصفحة ولا في
        الرابط — الرد يجي مختوم. وتقدر توقفه أو ترسل له رسالة بأي وقت.
      </p>
      <ul className="mt-8 space-y-3">
        <Feature icon={<Shield className="size-5" />} title="السورس ما ينعرض">
          الرابط العام يرجّع نص مشفّر. الصفحة ما فيها الكود.
        </Feature>
        <Feature icon={<Radio className="size-5" />} title="تحكم كامل">
          تشغيل، إيقاف مؤقت، إيقاف نهائي، وسحب المفتاح يقطع اللودر.
        </Feature>
        <Feature icon={<Send className="size-5" />} title="رسالة للمنفّذين">
          توصل أول ما يشغّلون، وخلال التشغيل كل عشرين ثانية.
        </Feature>
      </ul>
      <div className="mt-8 flex flex-col gap-2">
        {GROK_PROVIDERS.map((provider, index) => (
          <button
            key={provider.providerId}
            type="button"
            onClick={() => signIn(provider.providerId, { callbackURL: "/" })}
            className={
              index === 0
                ? "min-h-11 rounded-xl bg-brass px-4 font-semibold text-brass-ink"
                : "min-h-11 rounded-xl border border-line bg-raised px-4 font-medium text-fg"
            }
          >
            الدخول عبر {provider.label}
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm text-muted">الدخول يربط الخزنة في حسابك، مو في أي زائر يفتح الصفحة.</p>
    </div>
  );
}

function Feature({
  icon,
  title,
  children,
}: {
  icon: ReactNode;
  title: string;
  children: ReactNode;
}) {
  return (
    <li className="flex gap-3 rounded-2xl border border-line bg-surface p-3">
      <span className="mt-0.5 text-brass">{icon}</span>
      <span>
        <span className="block font-medium">{title}</span>
        <span className="text-sm text-muted">{children}</span>
      </span>
    </li>
  );
}

function Vault({ userId }: { userId: string }) {
  const [scripts, setScripts] = useState<ScriptSummary[] | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [detail, setDetail] = useState<ScriptDetail | null>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [composer, setComposer] = useState(false);

  const reloadList = useCallback(async () => {
    const rows = await listScripts();
    setScripts(rows);
    return rows;
  }, []);

  const openScript = useCallback(async (id: string) => {
    setSelected(id);
    setLoadingDetail(true);
    try {
      const next = await getScript({ data: { id } });
      setDetail(next);
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setLoadingDetail(false);
    }
  }, []);

  useEffect(() => {
    let gone = false;
    reloadList()
      .then((rows) => {
        if (gone) return;
        if (rows[0]) void openScript(rows[0].id);
      })
      .catch((error: unknown) => {
        if (!gone) {
          setScripts([]);
          toast.error(messageOf(error));
        }
      });
    return () => {
      gone = true;
    };
  }, [userId, reloadList, openScript]);

  useEffect(() => {
    if (!selected) return;
    const timer = window.setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void getScript({ data: { id: selected } })
        .then((next) => {
          setDetail((current) => (current && current.id === next.id ? { ...next, body: current.body } : next));
        })
        .catch(() => undefined);
    }, 15000);
    return () => window.clearInterval(timer);
  }, [selected]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold">لوحة التحكم</h1>
          <p className="text-sm text-muted">سكربتاتك، مفاتيحها، واللي شغّالهم الحين.</p>
        </div>
        <button
          type="button"
          onClick={() => setComposer((open) => !open)}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brass px-4 font-semibold text-brass-ink"
        >
          <Plus className="size-4" />
          سكربت جديد
        </button>
      </div>

      {composer ? (
        <Composer
          onClose={() => setComposer(false)}
          onCreated={async (id) => {
            setComposer(false);
            await reloadList();
            await openScript(id);
            toast.success("اللودر جاهز — انسخه من تحت");
          }}
        />
      ) : null}

      <div className="grid items-start gap-4 lg:grid-cols-[18rem_1fr]">
        <div className="space-y-2">
          {scripts === null ? (
            <div className="h-28 rounded-2xl bg-surface" />
          ) : scripts.length === 0 ? (
            <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
              ما عندك سكربتات بعد. أول ما تضيف واحد، يطلع اللودر جاهز.
            </p>
          ) : (
            scripts.map((script) => (
              <button
                key={script.id}
                type="button"
                onClick={() => void openScript(script.id)}
                className={`w-full rounded-2xl border border-line bg-surface p-3 text-start ${
                  script.id === selected ? "is-current" : ""
                }`}
              >
                <span className="flex items-center justify-between gap-2">
                  <span className="truncate font-medium">{script.name}</span>
                  <span className="text-xs text-brass">{STATUS_LABEL[script.status]}</span>
                </span>
                <span className="mt-1 block text-xs tabular-nums text-muted">
                  ن{script.version} · {script.activeKeys} مفاتيح · {script.liveRunners} متصل
                </span>
              </button>
            ))
          )}
        </div>
        <div>
          {loadingDetail && !detail ? (
            <div className="h-64 rounded-3xl bg-surface" />
          ) : detail && detail.id === selected ? (
            <ScriptPanel
              detail={detail}
              onChanged={async () => {
                await reloadList();
                await openScript(detail.id);
              }}
              onDeleted={async () => {
                setDetail(null);
                setSelected(null);
                const rows = await reloadList();
                if (rows[0]) await openScript(rows[0].id);
              }}
            />
          ) : (
            <p className="rounded-2xl border border-line bg-surface p-4 text-sm text-muted">
              اختر سكربت من القائمة، أو أضف واحد جديد.
            </p>
          )}
        </div>
      </div>
    </div>
  );
}

function Composer({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (id: string) => Promise<void>;
}) {
  const [name, setName] = useState("سكربت جديد");
  const [lang, setLang] = useState<"lua" | "js">("lua");
  const [body, setBody] = useState(SAMPLE_LUA);
  const [busy, setBusy] = useState(false);

  return (
    <form
      className="sitr-rise rounded-3xl border border-line bg-surface p-4"
      onSubmit={(event) => {
        event.preventDefault();
        setBusy(true);
        void createScript({ data: { name, lang, body } })
          .then((created) => onCreated(created.id))
          .catch((error: unknown) => toast.error(messageOf(error)))
          .finally(() => setBusy(false));
      }}
    >
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-sm">
          <span className="mb-1 block text-muted">الاسم</span>
          <input
            value={name}
            onChange={(event) => setName(event.target.value)}
            maxLength={80}
            required
            className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg outline-none focus-visible:outline-2 focus-visible:outline-brass"
          />
        </label>
        <label className="block text-sm">
          <span className="mb-1 block text-muted">اللغة</span>
          <select
            value={lang}
            onChange={(event) => {
              const next = event.target.value === "js" ? "js" : "lua";
              setLang(next);
              setBody(next === "js" ? SAMPLE_JS : SAMPLE_LUA);
            }}
            className="min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg outline-none focus-visible:outline-2 focus-visible:outline-brass"
          >
            <option value="lua">Luau / روبلوكس</option>
            <option value="js">JavaScript</option>
          </select>
        </label>
      </div>
      <label className="mt-3 block text-sm">
        <span className="mb-1 block text-muted">السورس — يظهر لك أنت فقط</span>
        <textarea
          value={body}
          onChange={(event) => setBody(event.target.value)}
          dir="ltr"
          required
          spellCheck={false}
          className="min-h-48 w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm text-fg outline-none focus-visible:outline-2 focus-visible:outline-brass"
        />
      </label>
      <div className="mt-3 flex flex-wrap gap-2">
        <button
          type="submit"
          disabled={busy}
          className="min-h-11 rounded-xl bg-brass px-4 font-semibold text-brass-ink disabled:opacity-60"
        >
          {busy ? "نحفظ..." : "احفظ واطلع اللودر"}
        </button>
        <button
          type="button"
          onClick={() => setBody(lang === "js" ? SAMPLE_JS : SAMPLE_LUA)}
          className="min-h-11 rounded-xl border border-line px-4"
        >
          مثال جاهز
        </button>
        <button type="button" onClick={onClose} className="min-h-11 rounded-xl px-4 text-muted">
          إلغاء
        </button>
      </div>
    </form>
  );
}

function ScriptPanel({
  detail,
  onChanged,
  onDeleted,
}: {
  detail: ScriptDetail;
  onChanged: () => Promise<void>;
  onDeleted: () => Promise<void>;
}) {
  const [name, setName] = useState(detail.name);
  const [body, setBody] = useState(detail.body);
  const [showSource, setShowSource] = useState(false);
  const [keyId, setKeyId] = useState<string | null>(null);
  const [notice, setNotice] = useState("");
  const [target, setTarget] = useState<string>("all");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [busy, setBusy] = useState(false);
  const [seen, setSeen] = useState(false);

  useEffect(() => {
    setName(detail.name);
    setBody(detail.body);
    setShowSource(false);
    setConfirmDelete(false);
    setTarget("all");
    setNotice("");
    const first = detail.keys.find((key) => !key.revoked) ?? detail.keys[0];
    setKeyId(first?.id ?? null);
  }, [detail.id, detail.version]);

  useEffect(() => {
    setSeen(true);
  }, []);

  const activeKey: KeyInfo | undefined = useMemo(() => {
    return detail.keys.find((key) => key.id === keyId) ?? detail.keys.find((key) => !key.revoked);
  }, [detail.keys, keyId]);

  const loader = activeKey ? buildLoader(detail.lang, publicBase(), activeKey.token) : "";

  async function act(work: () => Promise<unknown>, ok: string) {
    setBusy(true);
    try {
      await work();
      toast.success(ok);
      await onChanged();
    } catch (error) {
      toast.error(messageOf(error));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="sitr-rise space-y-3">
      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-xl font-semibold">{detail.name}</h2>
            <p className="text-sm tabular-nums text-muted">
              نسخة {detail.version} · {STATUS_LABEL[detail.status]} · {detail.liveRunners} متصل
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <StatusButton
              label="تشغيل"
              icon={<Play className="size-4" />}
              on={detail.status === "live"}
              disabled={busy}
              onClick={() => void act(() => setStatus({ data: { id: detail.id, status: "live" } }), "شغّال")}
            />
            <StatusButton
              label="إيقاف مؤقت"
              icon={<Pause className="size-4" />}
              on={detail.status === "paused"}
              disabled={busy}
              onClick={() =>
                void act(() => setStatus({ data: { id: detail.id, status: "paused" } }), "واقف. التشغيل الجاي يتوقف")
              }
            />
            <StatusButton
              label="إيقاف نهائي"
              icon={<Square className="size-4" />}
              on={detail.status === "killed"}
              disabled={busy}
              onClick={() =>
                void act(() => setStatus({ data: { id: detail.id, status: "killed" } }), "موقوف. السورس ما يرجع")
              }
            />
          </div>
        </div>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-2">
        <div className="flex flex-wrap items-center justify-between gap-2 px-3 py-2">
          <h2 className="font-semibold">اللودر الجاهز</h2>
          <button
            type="button"
            disabled={!loader}
            onClick={() => void copyText(loader)}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brass px-4 font-semibold text-brass-ink disabled:opacity-50"
          >
            <Copy className="size-4" />
            انسخ اللودر
          </button>
        </div>
        {detail.keys.length > 1 ? (
          <label className="block px-3 pb-2 text-sm text-muted">
            المفتاح داخل اللودر
            <select
              value={activeKey?.id ?? ""}
              onChange={(event) => setKeyId(event.target.value)}
              className="mt-1 min-h-11 w-full rounded-xl border border-line bg-bg px-3 text-fg"
            >
              {detail.keys.map((key) => (
                <option key={key.id} value={key.id}>
                  {key.label || "بدون اسم"}
                  {key.revoked ? " — مسحوب" : ""}
                </option>
              ))}
            </select>
          </label>
        ) : null}
        <pre
          dir="ltr"
          className="max-h-72 overflow-auto rounded-2xl bg-bg p-4 font-mono text-xs leading-relaxed text-fg"
        >
          {loader || "أضف مفتاح عشان يطلع اللودر."}
        </pre>
        <div className="flex flex-wrap items-center gap-2 px-3 py-3 text-sm text-muted">
          <Lock className="size-4 text-brass" />
          <p className="max-w-prose text-pretty">
            الرابط ما يرجّع السورس، يرجّع ختم واللودر يفكّه وقت التشغيل. بعد النشر يشتغل عند اللي
            ترسله لهم. سحب المفتاح أو الإيقاف يقطع النسخة الجاية.
          </p>
        </div>
        {activeKey ? (
          <div className="px-3 pb-3">
            <button
              type="button"
              className="min-h-11 rounded-xl border border-line px-4 text-sm"
              onClick={() => {
                const hwid = activeKey.hwid || "panel";
                void fetch(
                  `${publicBase()}/api/gate/boot?k=${encodeURIComponent(activeKey.token)}&h=${encodeURIComponent(hwid)}&raw=1`,
                  { headers: { Accept: "text/plain" }, cache: "no-store" },
                )
                  .then(async (res) => {
                    const raw = await res.text();
                    if (!raw.startsWith("SITR1.")) {
                      toast.error("الختم رفض الطلب");
                      return;
                    }
                    const opened = await openSeal(raw.slice(6), activeKey.token);
                    const leaked = detail.body.length > 20 && raw.includes(detail.body.slice(0, 24));
                    if (leaked) toast.error("السورس ظاهر في الرد الخام");
                    else toast.success(`الختم سليم. الرد مشفّر، وانفك بطول ${opened.length} بدون ما نعرضه.`);
                  })
                  .catch((error: unknown) => toast.error(messageOf(error)));
              }}
            >
              افحص الختم
            </button>
          </div>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">رسالة للمنفّذين</h2>
        <p className="mt-1 text-sm text-muted">
          الرسالة العامة الحالية: {detail.notice ? detail.notice : "ما فيه."}
        </p>
        <label className="mt-3 block text-sm">
          <span className="mb-1 block text-muted">توصل لمين</span>
          <select
            value={target}
            onChange={(event) => setTarget(event.target.value)}
            className="min-h-11 w-full rounded-xl border border-line bg-bg px-3"
          >
            <option value="all">كل اللي يشغّلون هذا السكربت</option>
            {detail.keys.map((key) => (
              <option key={key.id} value={key.id}>
                مفتاح: {key.label || maskToken(key.token)}
              </option>
            ))}
          </select>
        </label>
        <textarea
          value={notice}
          onChange={(event) => setNotice(event.target.value)}
          maxLength={500}
          placeholder="مثال: في تحديث، أعد تشغيل اللودر."
          className="mt-3 min-h-24 w-full rounded-xl border border-line bg-bg p-3 text-fg outline-none focus-visible:outline-2 focus-visible:outline-brass"
        />
        <div className="mt-3 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  sendMessage({
                    data: {
                      scriptId: detail.id,
                      keyId: target === "all" ? null : target,
                      body: notice,
                    },
                  }),
                notice.trim() ? "الرسالة انرسلت" : "الرسالة انمسحت",
              )
            }
            className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-brass px-4 font-semibold text-brass-ink disabled:opacity-60"
          >
            <Send className="size-4" />
            إرسال
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(
                () =>
                  sendMessage({
                    data: { scriptId: detail.id, keyId: target === "all" ? null : target, body: "" },
                  }),
                "انمسحت",
              )
            }
            className="min-h-11 rounded-xl border border-line px-4"
          >
            امسح الرسالة
          </button>
        </div>
        {detail.messages.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm">
            {detail.messages.map((message) => (
              <li key={message.id} className="border-t border-line pt-2 text-muted">
                <span className="text-fg">{message.body}</span>
                <span className="ms-2 tabular-nums">{seen ? ago(message.createdAt) : ""}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex items-center justify-between gap-2">
          <h2 className="inline-flex items-center gap-2 font-semibold">
            <KeyRound className="size-4 text-brass" />
            المفاتيح
          </h2>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              void act(
                () => createKey({ data: { scriptId: detail.id, label: "" } }),
                "مفتاح جديد. انسخ لودره من فوق",
              )
            }
            className="min-h-11 rounded-xl border border-line px-4 text-sm"
          >
            مفتاح جديد
          </button>
        </div>
        <ul className="mt-3 space-y-3">
          {detail.keys.map((key) => (
            <li key={key.id} className="rounded-2xl bg-bg p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-medium">{key.label || "بدون اسم"}</p>
                <p className="text-xs text-muted">{key.revoked ? "مسحوب" : "فعّال"}</p>
              </div>
              <p dir="ltr" className="mt-1 font-mono text-xs text-muted">
                {maskToken(key.token)}
              </p>
              <p className="mt-1 text-xs text-muted">
                {key.hwid ? `مقفول على ${key.hwid}` : "يشتغل من أي جهاز"}
                {key.lastUsedAt && seen ? ` · آخر استخدام ${ago(key.lastUsedAt)}` : ""}
              </p>
              {key.notice ? <p className="mt-1 text-sm">رسالة خاصة: {key.notice}</p> : null}
              <div className="mt-2 flex flex-wrap gap-2">
                <button
                  type="button"
                  className="min-h-11 rounded-xl border border-line px-3 text-sm"
                  onClick={() =>
                    void act(
                      () => setKeyRevoked({ data: { id: key.id, revoked: !key.revoked } }),
                      key.revoked ? "رجع المفتاح" : "انسحب المفتاح",
                    )
                  }
                >
                  {key.revoked ? "تفعيل" : "سحب"}
                </button>
                {key.hwid ? (
                  <button
                    type="button"
                    className="min-h-11 rounded-xl border border-line px-3 text-sm"
                    onClick={() => void act(() => setKeyHwid({ data: { id: key.id, hwid: "" } }), "انفك القفل")}
                  >
                    فك القفل
                  </button>
                ) : null}
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <h2 className="font-semibold">المتصلون</h2>
        {detail.runners.length === 0 ? (
          <p className="mt-2 text-sm text-muted">ما حد شغّل اللودر بعد. أول تشغيل يبان هنا.</p>
        ) : (
          <ul className="mt-3 space-y-2">
            {detail.runners.map((runner) => (
              <li key={runner.id} className="flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-bg px-3 py-3">
                <div>
                  <p className="text-sm font-medium">
                    {runner.live ? "متصل" : "آخر ظهور"} · {runner.label || "مفتاح"}
                  </p>
                  <p dir="ltr" className="font-mono text-xs text-muted">
                    {runner.hwid || "بدون معرّف"} · {runner.hits} تشغيل
                    {seen ? ` · ${ago(runner.lastSeen)}` : ""}
                  </p>
                </div>
                {runner.hwid ? (
                  <button
                    type="button"
                    className="min-h-11 rounded-xl border border-line px-3 text-sm"
                    onClick={() =>
                      void act(
                        () => setKeyHwid({ data: { id: runner.keyId, hwid: runner.hwid } }),
                        "المفتاح تقفل على هذا الجهاز",
                      )
                    }
                  >
                    اقفل عليه
                  </button>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="rounded-3xl border border-line bg-surface p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">السورس</h2>
          <button
            type="button"
            onClick={() => setShowSource((open) => !open)}
            className="min-h-11 rounded-xl border border-line px-4 text-sm"
          >
            {showSource ? "إخفاء" : "عرض للتعديل"}
          </button>
        </div>
        {showSource ? (
          <div className="mt-3 space-y-3">
            <input
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-h-11 w-full rounded-xl border border-line bg-bg px-3"
            />
            <textarea
              value={body}
              onChange={(event) => setBody(event.target.value)}
              dir="ltr"
              spellCheck={false}
              className="min-h-56 w-full rounded-xl border border-line bg-bg p-3 font-mono text-sm outline-none focus-visible:outline-2 focus-visible:outline-brass"
            />
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                void act(
                  () => updateScript({ data: { id: detail.id, name, body } }),
                  "انحفظ. اللودر الجاي ياخذ النسخة الجديدة",
                )
              }
              className="min-h-11 rounded-xl bg-brass px-4 font-semibold text-brass-ink disabled:opacity-60"
            >
              حفظ السورس
            </button>
          </div>
        ) : (
          <p className="mt-2 text-sm text-muted">مخفي. حتى في لوحتك ما يفضل مفتوح إلا إذا تبي تعدّل.</p>
        )}
      </section>

      <div className="flex justify-end">
        {confirmDelete ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              setBusy(true);
              void deleteScript({ data: { id: detail.id } })
                .then(async () => {
                  toast.success("انحذف");
                  await onDeleted();
                })
                .catch((error: unknown) => toast.error(messageOf(error)))
                .finally(() => setBusy(false));
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-xl border border-line px-4 text-sm"
          >
            <Trash2 className="size-4" />
            تأكيد الحذف
          </button>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmDelete(true)}
            className="min-h-11 rounded-xl px-4 text-sm text-muted"
          >
            احذف السكربت
          </button>
        )}
      </div>
    </div>
  );
}

function StatusButton({
  label,
  icon,
  on,
  disabled,
  onClick,
}: {
  label: string;
  icon: ReactNode;
  on: boolean;
  disabled: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      disabled={disabled}
      onClick={onClick}
      className={`inline-flex min-h-11 items-center gap-2 rounded-xl px-3 text-sm ${
        on ? "bg-brass font-semibold text-brass-ink" : "border border-line text-fg"
      }`}
    >
      {icon}
      {label}
    </button>
  );
}
