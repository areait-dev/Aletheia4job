'use client';

import { useState } from "react";
import { createClient } from "@/utils/supabase/client";
import { useRouter, useSearchParams } from "next/navigation";
import { Mail, Lock, ArrowRight } from "lucide-react";
import Logo from "@/components/Logo";
import { isCompanySignUpEnabled } from "@/utils/featureFlags";

export function LoginForm() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  
  const router = useRouter();
  const searchParams = useSearchParams();
  const supabase = createClient();
  
  const nextPath = searchParams.get("redirect_url") || "/dashboard";

  async function handleLogin(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    
    const { error } = await supabase.auth.signInWithPassword({
      email,
      password,
    });
    
    if (error) {
      setError(error.message);
      setLoading(false);
    } else {
      router.push(nextPath);
      router.refresh();
    }
  }

  return (
    <div className="min-h-screen flex items-center justify-center p-6 relative overflow-hidden">
      <div className="fixed top-0 left-0 w-full h-full -z-10 bg-[radial-gradient(ellipse_at_top_right,_var(--tw-gradient-stops))] from-primary/10 via-background to-background" />
      <div className="fixed -top-24 -right-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />
      <div className="fixed -bottom-24 -left-24 w-96 h-96 bg-primary/5 rounded-full blur-3xl" />

      <div className="w-full max-w-md glass rounded-[2.5rem] p-10 shadow-2xl shadow-black/5 dark:shadow-black/20 animate-in fade-in slide-in-from-bottom-8 duration-700">
        <div className="flex flex-col items-center text-center mb-8">
          <div className="mb-6">
            <Logo size={56} showText={false} />
          </div>
          <h1 className="text-3xl font-black tracking-tight">Aletheia<span className="text-primary-strong">4Job</span></h1>
          <p className="text-muted-foreground mt-1.5 text-sm font-medium">Bentornato! Accedi per gestire i tuoi candidati.</p>
        </div>

        {error && (
          <div className="mb-6 p-4 rounded-2xl bg-red-500/10 border border-red-500/20 text-destructive text-sm font-semibold">
            {error}
          </div>
        )}

        <form onSubmit={handleLogin} className="space-y-4">
          <div className="space-y-1.5">
            <label htmlFor="login-email" className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground ml-1">Email</label>
            <div className="relative">
              <Mail className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
              <input
                id="login-email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="nome@azienda.it"
                className="w-full h-12 pl-11 pr-4 rounded-2xl border-2 border-border bg-background/50 focus:border-primary focus:ring-0 outline-none transition-all text-sm"
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <label htmlFor="login-password" className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground ml-1">Password</label>
            <div className="relative">
              <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground/60" />
              <input
                id="login-password"
                type="password"
                required
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder="••••••••"
                className="w-full h-12 pl-11 pr-4 rounded-2xl border-2 border-border bg-background/50 focus:border-primary focus:ring-0 outline-none transition-all text-sm"
              />
            </div>
          </div>

          <div className="text-right -mt-1">
            <a href="/reimposta-password" className="text-xs font-bold text-primary-strong hover:underline">Password dimenticata?</a>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full h-12 bg-gradient-to-br from-primary to-primary/90 text-primary-foreground font-bold text-base rounded-2xl hover:from-primary-hover hover:to-primary-hover dark:hover:from-primary dark:hover:to-primary/90 dark:hover:opacity-90 transition-all shadow-xl shadow-primary/30 flex items-center justify-center gap-2 group disabled:opacity-50 active:scale-[0.98]"
          >
            {loading ? "Accesso in corso..." : "Accedi Ora"} 
            {!loading && <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform" />}
          </button>
        </form>

        {isCompanySignUpEnabled() && (
          <p className="mt-8 text-center text-sm text-muted-foreground">
            Non hai un account?{' '}
            <a href="/aziende/registrati" className="text-primary-strong font-bold hover:underline">Registra la tua azienda</a>
          </p>
        )}
      </div>
    </div>
  );
}
