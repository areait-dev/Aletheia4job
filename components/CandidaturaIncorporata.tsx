'use client';

import { useEffect, useState } from 'react';
import { notFound } from 'next/navigation';
import SpontaneousApplicationForm from '@/components/SpontaneousApplicationForm';
import incorpora from '@/utils/incorpora.json';

type Tema = 'chiaro' | 'scuro';

const ORIGINI = incorpora.originiConsentite;

// Origine della pagina contenitore, se il browser la rivela e se è tra quelle consentite.
function origineContenitore(): string | null {
  const candidata = window.location.ancestorOrigins?.[0] ?? document.referrer;
  if (!candidata) return null;
  try {
    const { origin } = new URL(candidata);
    return ORIGINI.includes(origin) ? origin : null;
  } catch {
    return null;
  }
}

export default function CandidaturaIncorporata({
  temaIniziale,
  fontClassName,
}: {
  temaIniziale: Tema;
  fontClassName: string;
}) {
  // Il tema vive solo in questo stato: non passa da next-themes e non viene salvato.
  const [tema, setTema] = useState<Tema>(temaIniziale);
  const [dentroIframe, setDentroIframe] = useState<boolean | null>(null);
  const [contenitore, setContenitore] = useState<HTMLElement | null>(null);

  // Riserva per i browser che non inviano Sec-Fetch-Dest.
  useEffect(() => {
    setDentroIframe(window.self !== window.top);
  }, []);

  useEffect(() => {
    if (!dentroIframe || !contenitore) return;

    let destinatario = origineContenitore();
    let altezza = 0;

    const invia = () => {
      if (!altezza) return;
      // Senza un'origine nota si prova con tutte quelle consentite: il browser consegna
      // il messaggio solo a quella che coincide con la pagina contenitore.
      for (const origine of destinatario ? [destinatario] : ORIGINI) {
        window.parent.postMessage({ tipo: 'altezza-modulo', altezza }, origine);
      }
    };

    const onMessage = (event: MessageEvent) => {
      if (event.source !== window.parent || !ORIGINI.includes(event.origin)) return;
      const dati = event.data as { tipo?: unknown; valore?: unknown } | null;
      if (dati?.tipo !== 'tema' || (dati.valore !== 'chiaro' && dati.valore !== 'scuro')) return;
      setTema(dati.valore);
      // La pagina contenitore è in ascolto: le rimandiamo l'altezza, nel caso si fosse persa la prima.
      destinatario = event.origin;
      invia();
    };

    const osservatore = new ResizeObserver(() => {
      const nuova = Math.ceil(contenitore.getBoundingClientRect().height);
      if (nuova === altezza) return;
      altezza = nuova;
      invia();
    });

    window.addEventListener('message', onMessage);
    osservatore.observe(contenitore);
    return () => {
      window.removeEventListener('message', onMessage);
      osservatore.disconnect();
    };
  }, [dentroIframe, contenitore]);

  if (dentroIframe === false) notFound();
  if (!dentroIframe) return null;

  return (
    <main ref={setContenitore} data-incorpora={tema} className={fontClassName}>
      {/* Il titolo a video lo mostra già la pagina contenitore. */}
      <h1 className="sr-only">Candidatura spontanea</h1>
      <SpontaneousApplicationForm incorporata origine={incorpora.origineCandidatura} />
    </main>
  );
}
