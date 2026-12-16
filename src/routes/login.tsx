import { useState, type FormEvent } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { authClient, GROK_PROVIDERS, signIn } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Mark } from "@/components/sitr/mark";

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" />;

  async function onEmail(event: FormEvent) {
    event.preventDefault();
    setError("");
    setBusy(true);
    try {
      const result =
        mode === "up"
          ? await authClient.signUp.email({
              name: name.trim() || email.split("@")[0] || "owner",
              email: email.trim(),
              password,
              callbackURL: "/",
            })
          : await authClient.signIn.email({
              email: email.trim(),
              password,
              callbackURL: "/",
            });
      if (result.error) {
        setError(result.error.message || "تعذر الدخول. تأكد من الإيميل والباسورد (٨ حروف على الأقل).");
        return;
      }
      window.location.assign("/");
    } catch {
      setError("تعذر الاتصال. جرّب مرة ثانية.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="sitr-grid grid min-h-screen place-items-center px-4 py-10">
      <div className="w-full max-w-sm rounded-3xl border border-line bg-surface p-6">
        <Mark className="size-10 text-brass" />
        <h1 className="mt-4 text-2xl font-semibold">دخول الخزنة</h1>
        <p className="mt-2 text-sm text-muted">
          سجّل بإيميل وباسورد. ما تحتاج اشتراك. حسابك يشوف سكربتاته بس.
        </p>
        {isPending ? (
          <div className="mt-6 h-40 rounded-xl bg-raised" />
        ) : (
          <>
            <form onSubmit={onEmail} className="mt-6 flex flex-col gap-2">
              {mode === "up" ? (
                <input
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="الاسم"
                  autoComplete="name"
                  className="min-h-11 rounded-xl border border-line bg-raised px-3"
                />
              ) : null}
              <input
                required
                type="email"
                value={email}
                onChange={(event) => setEmail(event.target.value)}
                placeholder="الإيميل"
                autoComplete="email"
                className="min-h-11 rounded-xl border border-line bg-raised px-3"
              />
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="الباسورد (٨ حروف)"
                autoComplete={mode === "up" ? "new-password" : "current-password"}
                className="min-h-11 rounded-xl border border-line bg-raised px-3"
              />
              {error ? <p className="text-sm text-brass">{error}</p> : null}
              <button
                type="submit"
                disabled={busy}
                className="min-h-11 rounded-xl bg-brass px-4 font-semibold text-brass-ink disabled:opacity-60"
              >
                {busy ? "لحظة…" : mode === "up" ? "إنشاء الحساب" : "دخول"}
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode(mode === "up" ? "in" : "up");
                  setError("");
                }}
                className="min-h-11 rounded-xl border border-line bg-raised px-4 text-sm"
              >
                {mode === "up" ? "عندي حساب" : "حساب جديد"}
              </button>
            </form>
            <div className="mt-4 flex flex-col gap-2">
              {GROK_PROVIDERS.map((provider) => (
                <button
                  key={provider.providerId}
                  type="button"
                  onClick={() => signIn(provider.providerId, { callbackURL: "/" })}
                  className="min-h-11 rounded-xl border border-line px-4 text-sm"
                >
                  أو الدخول عبر {provider.label}
                </button>
              ))}
            </div>
          </>
        )}
      </div>
    </main>
  );
}
