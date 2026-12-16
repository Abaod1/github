import { useState, type FormEvent } from "react";
import { createFileRoute, Navigate } from "@tanstack/react-router";
import { authClient } from "@/lib/auth/client";
import { useCurrentUserState } from "@/lib/auth/use-current-user";
import { Mark } from "@/components/sitr/mark";

const USERNAME_RE = /^[\p{L}\p{N}_.-]{3,24}$/u;
const toEmail = (username: string) =>
  `${encodeURIComponent(username.trim().toLowerCase()).replace(/%/g, "_")}@users.invalid`;

export const Route = createFileRoute("/login")({ component: Login });

function Login() {
  const { user, isPending } = useCurrentUserState();
  const [mode, setMode] = useState<"in" | "up">("up");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  if (user) return <Navigate to="/" />;

  async function onEmail(event: FormEvent) {
    event.preventDefault();
    setError("");
    const username = name.trim();
    if (!USERNAME_RE.test(username)) {
      setError("الاسم من ٣ إلى ٢٤ حرف: حروف أو أرقام أو _ . - بدون مسافات.");
      return;
    }
    if (mode === "up" && !/(?=.*\d)(?=.*\p{L})/u.test(password)) {
      setError("الباسورد لازم فيه حروف وأرقام.");
      return;
    }
    const email = toEmail(username);
    setBusy(true);
    try {
      const result =
        mode === "up"
          ? await authClient.signUp.email({
              name: username,
              email,
              password,
              callbackURL: "/",
            })
          : await authClient.signIn.email({
              email,
              password,
              callbackURL: "/",
            });
      if (result.error) {
        setError(result.error.message || "تعذر الدخول. تأكد من الاسم والباسورد (٨ حروف على الأقل).");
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
          سجّل باسم وباسورد. ما تحتاج اشتراك. حسابك يشوف سكربتاته بس.
        </p>
        {isPending ? (
          <div className="mt-6 h-40 rounded-xl bg-raised" />
        ) : (
          <>
            <form onSubmit={onEmail} className="mt-6 flex flex-col gap-2">
              {(
                <input
                  required
                  value={name}
                  onChange={(event) => setName(event.target.value)}
                  placeholder="الاسم"
                  autoComplete="username"
                  maxLength={24}
                  className="min-h-11 rounded-xl border border-line bg-raised px-3"
                />
              )}
              <input
                required
                type="password"
                minLength={8}
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                placeholder="الباسورد (٨ حروف وفيها أرقام)"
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
          </>
        )}
      </div>
    </main>
  );
}
