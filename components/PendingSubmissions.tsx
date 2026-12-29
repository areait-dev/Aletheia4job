'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { AlertCircle, ExternalLink } from 'lucide-react';
import { Button } from './ui/button';
import { useToast } from './ui/use-toast';
import { resolveSubmissionAction, type PendingSubmission } from '@/utils/actions/submissions';
import type { CandidateType } from '@/utils/types';

const LABELS = { firstName: 'Nome', lastName: 'Cognome', phone: 'Telefono', city: 'Città', sector: 'Settore' } as const;
const FORMS = { annuncio: 'Candidatura a un annuncio', spontanea: 'Candidatura spontanea', docenti: 'Long List Docenti' };

export default function PendingSubmissions({ candidate, submissions, canEdit }: {
  candidate: CandidateType;
  submissions: PendingSubmission[];
  canEdit: boolean;
}) {
  if (submissions.length === 0) return null;
  return (
    <section aria-labelledby="dati-da-verificare" className="mb-6 p-5 rounded-2xl border-2 border-amber-400 bg-amber-50/80 dark:bg-amber-950/20 dark:border-amber-800">
      <h2 id="dati-da-verificare" className="flex items-center gap-2 font-bold text-amber-900 dark:text-amber-300">
        <AlertCircle className="w-5 h-5 shrink-0" /> Nuovi dati inviati, da verificare
      </h2>
      <p className="text-sm mt-1">Inviati da un modulo pubblico con questa email. La scheda non è stata modificata.</p>
      {submissions.map((s) => <Submission key={s.id} candidate={candidate} submission={s} canEdit={canEdit} />)}
    </section>
  );
}

function Submission({ candidate, submission, canEdit }: { candidate: CandidateType; submission: PendingSubmission; canEdit: boolean }) {
  const router = useRouter();
  const { toast } = useToast();
  const [pending, startTransition] = useTransition();
  // Niente di preselezionato: ogni modifica alla scheda è una scelta esplicita.
  const [chosen, setChosen] = useState<string[]>([]);

  const current = candidate as unknown as Record<string, string | null | undefined>;
  const differences = (Object.keys(LABELS) as (keyof typeof LABELS)[]).filter(
    (f) => submission.data[f] && submission.data[f] !== current[f],
  );
  const toggle = (f: string) => setChosen((c) => (c.includes(f) ? c.filter((x) => x !== f) : [...c, f]));
  const resolve = (decision: 'aggiorna' | 'ignora') => startTransition(async () => {
    const res = await resolveSubmissionAction(submission.id, decision, chosen);
    if (!res.ok) toast({ description: res.error, variant: 'destructive' });
    router.refresh();
  });

  const row = (field: string, label: string, before: React.ReactNode, after: React.ReactNode) => (
    <li key={field} className="flex items-start gap-2 text-sm">
      {canEdit && (
        <input type="checkbox" id={`${submission.id}-${field}`} className="mt-1" checked={chosen.includes(field)} onChange={() => toggle(field)} />
      )}
      <label htmlFor={`${submission.id}-${field}`} className="min-w-0 break-words">
        <strong>{label}:</strong> in scheda {before} → inviato <strong>{after}</strong>
      </label>
    </li>
  );

  return (
    <div className="mt-4 pt-4 border-t border-amber-300/60 space-y-2">
      <p className="text-sm font-semibold">
        {FORMS[submission.form]}{submission.jobTitle ? `: ${submission.jobTitle}` : ''}
        {submission.appliedLocation ? ` (${submission.appliedLocation})` : ''} · {new Date(submission.createdAt).toLocaleString('it-IT', { timeZone: 'Europe/Rome' })}
      </p>
      <ul className="space-y-1">
        {differences.map((f) => row(f, LABELS[f], current[f] || '(vuoto)', submission.data[f]))}
        {submission.cvUrl && row(
          'cv', 'CV', candidate.cvUrl ? 'quello attuale' : '(nessuno)',
          <a className="underline inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={`/api/candidates/${candidate.id}/cv?invio=${submission.id}`}>
            nuovo file <ExternalLink className="w-3 h-3" />
          </a>,
        )}
      </ul>
      {submission.details && <p className="text-sm whitespace-pre-wrap text-muted-foreground">{submission.details}</p>}
      {canEdit && (
        <div className="flex flex-wrap gap-2 pt-1">
          <Button size="sm" disabled={pending || (chosen.length === 0 && !submission.details)} onClick={() => resolve('aggiorna')}>
            Aggiorna la scheda
          </Button>
          <Button size="sm" variant="outline" disabled={pending} onClick={() => resolve('ignora')}>
            Non aggiornare
          </Button>
        </div>
      )}
    </div>
  );
}
