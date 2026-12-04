"use client";

import ThemeToggle from "@/components/theme/ThemeToggle";
import { type FormEvent, useState } from "react";
import { AlertCircle, Loader2, Lock, Waypoints } from "lucide-react";
import { supabase } from "@/lib/supabase";

export default function LoginScreen() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const { error: err } = await supabase().auth.signInWithPassword({ email: email.trim(), password });
    if (err) setError(err.message === "Invalid login credentials" ? "الإيميل أو الباسورد غلط" : err.message);
    setBusy(false);
  }

  return (
    <div className="flex min-h-screen bg-slate-50 text-slate-900">
      <div className="relative hidden w-[44%] flex-col justify-between overflow-hidden bg-blue-600 p-10 text-white lg:flex">
        <div
          className="pointer-events-none absolute inset-0 opacity-20"
          style={{
            backgroundImage: "radial-gradient(circle at 1px 1px, white 1px, transparent 0)",
            backgroundSize: "26px 26px",
          }}
        />
        <div className="relative flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
            <Waypoints className="h-5 w-5" />
          </div>
          <div>
            <p className="font-bold leading-tight">FTTH CAD</p>
            <p className="text-sm text-white/80">Field Intelligence</p>
          </div>
        </div>
        <div className="relative">
          <p className="text-3xl font-bold leading-tight">
            One map for the whole
            <br />
            field team.
          </p>
          <p className="mt-4 max-w-sm text-white/80">
            Every X-Box, building and box from the design drawing, with cores recorded live by everyone on site.
          </p>
        </div>
        <p className="relative text-xs text-white/65">DQODN FTTH · Telecom Egypt</p>
      </div>

      <div className="relative flex flex-1 items-center justify-center px-6">
        <ThemeToggle className="absolute right-4 top-4" />
        <form onSubmit={submit} className="w-full max-w-sm">
          <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 lg:hidden">
            <Waypoints className="h-5 w-5 text-white" />
          </div>
          <h1 className="mt-5 text-2xl font-bold tracking-tight">Sign in</h1>
          <p className="mt-1 text-sm text-slate-500">Use the account your team lead created for you.</p>

          <label className="mt-8 block text-sm font-medium text-slate-700">
            Email
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
            />
          </label>
          <label className="mt-4 block text-sm font-medium text-slate-700">
            Password
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="mt-1.5 w-full rounded-lg border border-slate-300 bg-white px-3 py-2.5 text-sm text-slate-900 shadow-sm transition focus:border-blue-500 focus:ring-4 focus:ring-blue-500/10 focus:outline-none"
            />
          </label>

          {error && (
            <p className="mt-4 flex items-center gap-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700" dir="auto">
              <AlertCircle className="h-4 w-4 shrink-0" />
              {error}
            </p>
          )}

          <button
            type="submit"
            disabled={busy}
            className="mt-6 inline-flex w-full items-center justify-center gap-2 rounded-lg bg-blue-600 px-4 py-2.5 font-medium text-white shadow-sm shadow-blue-600/20 transition hover:bg-blue-700 disabled:opacity-60"
          >
            {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Lock className="h-4 w-4" />}
            Sign in
          </button>
        </form>
      </div>
    </div>
  );
}
