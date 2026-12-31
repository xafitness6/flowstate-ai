"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";
import { isSupabaseConfigured, createClient } from "@/lib/supabase/client";
import { redirectPasswordSessionToReset, signInWithPassword } from "@/lib/auth/service";
import { resolvePostAuthDestination } from "@/lib/auth/postLogin";
import { signOutEverywhere } from "@/lib/auth/signOut";

const PHOTOS = [
  { src: "/login/standing.jpg", alt: "" },
  { src: "/login/laptop.jpg", alt: "" },
  { src: "/login/chair.jpg", alt: "" },
] as const;

const PHASE_MS = 3800;

function PhotoTile({ src }: { src: string }) {
  const ref = useRef<HTMLImageElement>(null);

  // Cross-fade each time the photo changes, without remounting the element.
  useEffect(() => {
    ref.current?.animate(
      [{ opacity: 0, transform: "scale(1.03)" }, { opacity: 1, transform: "scale(1)" }],
      { duration: 800, easing: "cubic-bezier(0.2, 0, 0.2, 1)" },
    );
  }, [src]);

  return (
    <div className="w-16 sm:w-20 md:w-24 aspect-[3/4] rounded-xl overflow-hidden bg-white/40 shadow-[0_8px_24px_-12px_rgba(0,0,0,0.35)] ring-1 ring-black/5">
      <img
        ref={ref}
        src={src}
        alt=""
        aria-hidden
        draggable={false}
        className="w-full h-full object-cover object-top"
      />
    </div>
  );
}

/**
 * Three photos on a 3-phase loop. Two tiles sit in the bottom corners and
 * each phase shifts the pair, so every photo takes a turn on each side.
 */
function PhotoRotator() {
  const [phase, setPhase] = useState(0);

  useEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const id = window.setInterval(() => setPhase((p) => (p + 1) % PHOTOS.length), PHASE_MS);
    return () => window.clearInterval(id);
  }, []);

  const left = PHOTOS[phase].src;
  const right = PHOTOS[(phase + 1) % PHOTOS.length].src;

  return (
    <div aria-hidden className="pointer-events-none fixed inset-x-0 bottom-4 z-0 flex justify-between px-4 md:px-8">
      <PhotoTile src={left} />
      <PhotoTile src={right} />
    </div>
  );
}

function PasswordField({
  value,
  onChange,
  show,
  onToggle,
  error,
}: {
  value: string;
  onChange: (v: string) => void;
  show: boolean;
  onToggle: () => void;
  error?: boolean;
}) {
  return (
    <div className="space-y-1.5">
      <label className="text-[11px] uppercase tracking-[0.18em] text-black/50">
        Password
      </label>
      <div className="relative">
        <input
          type={show ? "text" : "password"}
          value={value}
          onChange={(e) => onChange(e.target.value)}
          autoComplete="current-password"
          placeholder="••••••••"
          className={cn(
            "w-full bg-white/80 border rounded-xl px-4 py-3 pr-10 text-sm text-[#111] placeholder:text-black/30 outline-none transition-all",
            error ? "border-red-500/40 focus:border-red-500/60" : "border-black/10 focus:border-black/30",
          )}
        />
        <button
          type="button"
          onClick={onToggle}
          tabIndex={-1}
          className="absolute right-3 top-1/2 -translate-y-1/2 text-black/40 hover:text-black/70 transition-colors"
          aria-label={show ? "Hide password" : "Show password"}
        >
          {show
            ? <EyeOff className="w-4 h-4" strokeWidth={1.5} />
            : <Eye className="w-4 h-4" strokeWidth={1.5} />}
        </button>
      </div>
    </div>
  );
}

export default function LoginPage() {
  const router = useRouter();
  const emailRef = useRef<HTMLInputElement>(null);

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPass, setShowPass] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    if (redirectPasswordSessionToReset()) return;

    try {
      const params = new URLSearchParams(window.location.search);
      const authError = params.get("error");
      const reason = params.get("reason");
      const queryNotice = params.get("notice");

      if (queryNotice === "confirmation_used" || queryNotice === "email_confirmed") {
        setNotice("Your email is confirmed. Sign in to continue onboarding.");
      }
      if (authError === "archived") {
        setError("This account is not currently active. Contact your coach for access.");
      } else if (authError === "auth") {
        setError(
          reason === "exchange"
            ? "Sign-in started, but could not be completed. Try signing in again."
            : "Sign-in could not be completed. Try email and password again.",
        );
      } else if (authError === "invite") {
        setError("Sign in with the email your coach invited to continue onboarding.");
      }
    } catch { /* ignore */ }

    window.setTimeout(() => emailRef.current?.focus(), 50);
  }, []);

  useEffect(() => {
    if (!isSupabaseConfigured()) return;
    let cancelled = false;

    async function routeExistingSession() {
      const supabase = createClient();
      const { data: { user } } = await supabase.auth.getUser();
      if (!user || cancelled) return;

      const routed = await resolvePostAuthDestination({
        id: user.id,
        email: user.email,
        user_metadata: user.user_metadata,
      });
      if (cancelled) return;
      if (routed.kind === "archived") {
        await signOutEverywhere({ redirect: routed.destination });
        return;
      }
      window.location.replace(routed.destination);
    }

    void routeExistingSession().catch(() => {});
    return () => { cancelled = true; };
  }, []);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);
    setNotice(null);

    const cleanEmail = email.trim().toLowerCase();
    if (!cleanEmail.includes("@")) {
      setError("Enter a valid email address.");
      return;
    }
    if (!password) {
      setError("Enter your password.");
      return;
    }
    if (!isSupabaseConfigured()) {
      setError("Supabase is not configured for this environment.");
      return;
    }

    setLoading(true);
    const result = await signInWithPassword(cleanEmail, password);
    if (!result.ok) {
      setError(result.error.message);
      setLoading(false);
      return;
    }

    const user = result.data.data.user;
    if (!user) {
      setError("Sign-in could not be completed. Try again.");
      setLoading(false);
      return;
    }

    const routed = await resolvePostAuthDestination({
      id: user.id,
      email: user.email,
      user_metadata: user.user_metadata,
    });

    if (routed.kind === "archived") {
      await signOutEverywhere({ redirect: routed.destination });
      return;
    }

    window.location.replace(routed.destination);
  }

  return (
    <div className="relative min-h-[100dvh] overflow-y-auto flex flex-col items-center justify-start sm:justify-center px-5 md:px-8 pt-10 pb-28 sm:py-10 bg-[#e5e4e5] text-[#111]">
      <div className="relative z-10 max-w-sm w-full space-y-7">
        {/* CSE wordmark, written out above the sign-in form. */}
        <div className="text-center space-y-2">
          <p className="font-display text-5xl leading-none tracking-tight">CSE</p>
          <p className="text-[11px] uppercase tracking-[0.3em] text-black/55">
            Client Success Explained
          </p>
        </div>

        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight">Welcome back</h1>
          <p className="text-sm text-black/55">Sign in with your invited account.</p>
        </div>

        {notice && (
          <div className="rounded-xl border border-emerald-600/20 bg-emerald-600/[0.06] px-3 py-2 text-xs leading-relaxed text-emerald-800">
            {notice}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div className="space-y-1.5">
            <label className="text-[11px] uppercase tracking-[0.18em] text-black/50">
              Email
            </label>
            <input
              ref={emailRef}
              type="email"
              value={email}
              onChange={(e) => { setEmail(e.target.value); setError(null); setNotice(null); }}
              autoComplete="email"
              autoCapitalize="none"
              spellCheck={false}
              placeholder="you@example.com"
              className={cn(
                "w-full bg-white/80 border rounded-xl px-4 py-3 text-sm text-[#111] placeholder:text-black/30 outline-none transition-all",
                error ? "border-red-500/40 focus:border-red-500/60" : "border-black/10 focus:border-black/30",
              )}
            />
          </div>

          <PasswordField
            value={password}
            onChange={(v) => { setPassword(v); setError(null); setNotice(null); }}
            show={showPass}
            onToggle={() => setShowPass((v) => !v)}
            error={!!error}
          />

          <div className="flex items-center justify-between min-h-[18px]">
            {error ? <p className="text-xs text-red-700/80">{error}</p> : <span />}
            <Link
              href="/forgot-password"
              className="text-xs text-black/45 hover:text-black/75 transition-colors"
            >
              Forgot password?
            </Link>
          </div>

          <button
            type="submit"
            disabled={!email || !password || loading}
            className={cn(
              "w-full rounded-2xl py-4 text-sm font-semibold tracking-wide transition-all duration-200 mt-2 flex items-center justify-center gap-2",
              email && password && !loading
                ? "bg-[#111] text-white hover:bg-black active:scale-[0.98]"
                : "bg-black/10 text-black/35 cursor-default",
            )}
          >
            {loading ? "Signing in..." : <>Sign in <ArrowRight className="w-4 h-4" strokeWidth={2} /></>}
          </button>
        </form>

        <p className="text-center text-[11px] text-black/40 leading-relaxed">
          Invite only - contact your coach or admin for access.
        </p>

        {/* Legal footer — every pre-auth surface needs these reachable. */}
        <div className="flex items-center justify-center gap-5 pt-2 text-[11px] text-black/45">
          <Link href="/privacy"    className="hover:text-black transition-colors">Privacy</Link>
          <Link href="/terms"      className="hover:text-black transition-colors">Terms</Link>
          <Link href="/disclaimer" className="hover:text-black transition-colors">Disclaimer</Link>
        </div>
      </div>

      <PhotoRotator />
    </div>
  );
}
