import { Suspense } from "react";
import { LoginForm } from "@/components/LoginForm";
import SkipLink from '@/components/SkipLink';

export const dynamic = 'force-dynamic';
export const metadata = { robots: { index: false, follow: false } };

export default function LoginPage() {
  return (
    <>
      <SkipLink />
      <main id="contenuto" tabIndex={-1} className="focus:outline-none">
        {/* Suspense è necessario perché LoginForm usa useSearchParams() */}
        <Suspense fallback={
          <div className="min-h-screen flex items-center justify-center bg-background">
            <div className="animate-pulse flex flex-col items-center gap-4">
              <div className="w-12 h-12 bg-primary/20 rounded-2xl" />
              <div className="h-4 w-24 bg-muted rounded" />
            </div>
          </div>
        }>
          <LoginForm />
        </Suspense>
      </main>
    </>
  );
}


