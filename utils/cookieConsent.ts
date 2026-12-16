// Scelta sui cookie di misurazione, salvata nel browser del visitatore.
// La chiave è diversa dalla vecchia 'aletheia4job:cookie-consent': quel
// "Ho capito" riguardava solo i cookie tecnici e non vale come consenso.
export const CONSENT_STORAGE_KEY = 'aletheia4job:analytics-consent';

export type ConsentChoice = 'accepted' | 'rejected';

export function readConsent(): ConsentChoice | null {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE_KEY);
    if (!raw) return null;
    const { choice } = JSON.parse(raw);
    return choice === 'accepted' || choice === 'rejected' ? choice : null;
  } catch {
    // localStorage non disponibile o valore corrotto: nessun consenso salvato.
    return null;
  }
}

export function saveConsent(choice: ConsentChoice): void {
  try {
    window.localStorage.setItem(
      CONSENT_STORAGE_KEY,
      JSON.stringify({ choice, storedAt: new Date().toISOString() }),
    );
  } catch {
    // Se il salvataggio fallisce il banner ricomparirà alla prossima visita.
  }
}

// Revoca: cancella la scelta e i cookie di Google Analytics, poi ricarica la
// pagina per fermare gli script già in esecuzione e rimostrare il banner.
export function resetConsent(): void {
  try {
    window.localStorage.removeItem(CONSENT_STORAGE_KEY);
  } catch {
    // Niente da cancellare.
  }

  // I cookie _ga sono impostati sul dominio principale (.esempio.it).
  const parts = window.location.hostname.split('.');
  const domains = ['', ...parts.map((_, i) => `; domain=.${parts.slice(i).join('.')}`)];
  for (const cookie of document.cookie.split(';')) {
    const name = cookie.split('=')[0].trim();
    if (!name.startsWith('_ga') && name !== '_gid') continue;
    for (const domain of domains) {
      document.cookie = `${name}=; path=/; max-age=0${domain}`;
    }
  }

  window.location.reload();
}
