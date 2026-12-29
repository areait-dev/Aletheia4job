import { getSingleCandidateAction } from '@/utils/actions';
import { authenticateAndRedirect } from '@/utils/actions/shared';
import { canDeleteCandidate, canWrite } from '@/utils/authz';
import { getPendingSubmissionsAction } from '@/utils/actions/submissions';
import PendingSubmissions from '@/components/PendingSubmissions';
import { notFound } from 'next/navigation';
import CandidateProfilePage from '@/components/CandidateProfilePage';

async function CandidateDetailPage({ params }: { params: { id: string } }) {
  // In parallelo: il ruolo serve solo a mostrare il pulsante "Elimina" a OWNER e ADMIN (i permessi sono comunque controllati dall'azione sul server).
  const [candidate, auth, submissions] = await Promise.all([
    getSingleCandidateAction(params.id), authenticateAndRedirect(), getPendingSubmissionsAction(params.id),
  ]);
  if (!candidate) notFound();

  return (
    <>
      <PendingSubmissions candidate={candidate} submissions={submissions} canEdit={canWrite(auth.role)} />
      <CandidateProfilePage key={String(candidate.updatedAt)} candidate={candidate} canDelete={canDeleteCandidate(auth.role)} />
    </>
  );
}

export default CandidateDetailPage;
