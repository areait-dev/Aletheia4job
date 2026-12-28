import { NuovaPasswordForm } from "@/components/ReimpostaPasswordForm";
import SkipLink from '@/components/SkipLink';

export const dynamic = "force-dynamic";

// Raggiungibile solo con la sessione di recupero creata da /auth/callback:
// senza sessione il middleware rimanda al login.
export default function NuovaPasswordPage() {
  return (
    <>
      <SkipLink />
      <main id="contenuto" tabIndex={-1} className="focus:outline-none">
        <NuovaPasswordForm />
      </main>
    </>
  );
}
