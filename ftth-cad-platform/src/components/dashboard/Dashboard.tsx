"use client";

import { useEffect, useState } from "react";
import { AlertCircle, Loader2 } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { analyzeDxf, type Report } from "@/lib/api";
import { loadDxf, loadReport, saveDrawing, type SavedDrawing } from "@/lib/drawings";
import { fileFingerprint, supabase, supabaseConfigured } from "@/lib/supabase";
import DrawingsScreen from "./DrawingsScreen";
import LoginScreen from "./LoginScreen";
import UploadScreen from "./UploadScreen";
import Workspace from "./Workspace";

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-50 px-6 text-slate-700">{children}</div>
  );
}

export default function Dashboard() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);

  useEffect(() => {
    if (!supabaseConfigured) return;
    const auth = supabase().auth;
    auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = auth.onAuthStateChange((_event, s) => setSession(s));
    return () => data.subscription.unsubscribe();
  }, []);

  if (!supabaseConfigured) {
    return (
      <Centered>
        <p className="flex max-w-md items-start gap-2 text-sm">
          <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-600" />
          Add NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_ANON_KEY to .env.local, then restart npm run dev.
        </p>
      </Centered>
    );
  }
  if (session === undefined) {
    return (
      <Centered>
        <Loader2 className="h-6 w-6 animate-spin text-blue-600" />
      </Centered>
    );
  }
  if (!session) return <LoginScreen />;
  return <SignedIn email={session.user.email ?? ""} />;
}

type Screen =
  | { kind: "list" }
  | { kind: "upload" }
  | { kind: "open"; report: Report; fileKey: string; getFile: () => Promise<File> };

function SignedIn({ email }: { email: string }) {
  const [screen, setScreen] = useState<Screen>({ kind: "list" });
  const [file, setFile] = useState<File | null>(null);
  const [stage, setStage] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [opening, setOpening] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const signOut = () => void supabase().auth.signOut();

  async function analyzeAndSave() {
    if (!file) return;
    setError(null);
    setNotice(null);
    setStage("Analyzing… large drawings take up to a minute");
    try {
      const [report, key] = await Promise.all([analyzeDxf(file), fileFingerprint(file)]);
      try {
        // always save: re-uploading a drawing refreshes its analysis (cores stay, they are keyed by file)
        setStage("Saving for the team…");
        await saveDrawing(file, key, report);
      } catch (e) {
        setNotice(`Opened, but not saved to the list: ${e instanceof Error ? e.message : String((e as { message?: string })?.message ?? e)}`);
      }
      const kept = file;
      setScreen({ kind: "open", report, fileKey: key, getFile: async () => kept });
      setFile(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Unexpected error");
    } finally {
      setStage(null);
    }
  }

  async function openSaved(d: SavedDrawing) {
    setOpening(d.id);
    setError(null);
    setNotice(null);
    try {
      const report = await loadReport(d);
      let cached: Promise<File> | null = null;
      const getFile = () => {
        cached ??= loadDxf(d).catch((e) => {
          cached = null;
          throw e;
        });
        return cached;
      };
      setScreen({ kind: "open", report, fileKey: d.fileKey, getFile });
    } catch (e) {
      setError(`Could not open ${d.name}: ${(e as { message?: string })?.message ?? String(e)}`);
    } finally {
      setOpening(null);
    }
  }

  if (screen.kind === "list") {
    return (
      <DrawingsScreen
        userEmail={email}
        onOpen={openSaved}
        onUpload={() => {
          setError(null);
          setScreen({ kind: "upload" });
        }}
        onSignOut={signOut}
        opening={opening}
        error={error}
      />
    );
  }

  if (screen.kind === "upload") {
    return (
      <UploadScreen
        file={file}
        onFileChange={(f) => {
          setFile(f);
          setError(null);
        }}
        onAnalyze={analyzeAndSave}
        loading={stage !== null}
        loadingText={stage ?? undefined}
        error={error}
        onBack={() => {
          setFile(null);
          setError(null);
          setScreen({ kind: "list" });
        }}
      />
    );
  }

  return (
    <Workspace
      key={screen.fileKey}
      getFile={screen.getFile}
      fileKey={screen.fileKey}
      report={screen.report}
      userEmail={email}
      notice={notice}
      onStartOver={() => {
        setNotice(null);
        setScreen({ kind: "list" });
      }}
    />
  );
}
