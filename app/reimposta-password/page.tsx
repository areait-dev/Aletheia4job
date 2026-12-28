import { RichiediReimpostazioneForm } from "@/components/ReimpostaPasswordForm";
import SkipLink from '@/components/SkipLink';

export const dynamic = "force-dynamic";

export default function ReimpostaPasswordPage() {
  return (
    <>
      <SkipLink />
      <main id="contenuto" tabIndex={-1} className="focus:outline-none">
        <RichiediReimpostazioneForm />
      </main>
    </>
  );
}
