'use client';

import { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePathname } from 'next/navigation';
import Link from 'next/link';
import Script from 'next/script';
import { Cookie } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useCookieBannerSlot } from '@/components/CookieBannerSlot';
import { isDashboardRoute, isEmbedRoute } from '@/utils/publicRouteSegments';
import { readConsent, saveConsent, type ConsentChoice } from '@/utils/cookieConsent';

// Contenitore Google Tag Manager: Google Analytics si configura al suo interno.
const GTM_ID = 'GTM-NJZZRB6R';

// Banner di consenso per i cookie di misurazione (vedi app/cookie-policy).
// Google Tag Manager viene caricato SOLO dopo "Accetta" e solo sulle pagine
// pubbliche: né nella dashboard né nel modulo incorporato su altri siti.
export default function CookieConsentBanner() {
  const pathname = usePathname() || '/';
  // undefined = scelta non ancora letta dal browser, null = nessuna scelta.
  const [choice, setChoice] = useState<ConsentChoice | null | undefined>(undefined);

  const slot = useCookieBannerSlot();

  useEffect(() => {
    setChoice(readConsent());
  }, []);

  if (isDashboardRoute(pathname) || isEmbedRoute(pathname) || choice === undefined) return null;

  function choose(value: ConsentChoice) {
    saveConsent(value);
    setChoice(value);
    // Il pulsante premuto sparisce con il banner: il focus passa al contenuto
    // della pagina, senza farla scorrere.
    document.getElementById('contenuto')?.focus({ preventScroll: true });
  }

  if (choice === 'accepted') {
    return (
      <Script id="google-tag-manager" strategy="afterInteractive">
        {`(function(w,d,s,l,i){w[l]=w[l]||[];w[l].push({'gtm.start':
new Date().getTime(),event:'gtm.js'});var f=d.getElementsByTagName(s)[0],
j=d.createElement(s),dl=l!='dataLayer'?'&l='+l:'';j.async=true;j.src=
'https://www.googletagmanager.com/gtm.js?id='+i+dl;f.parentNode.insertBefore(j,f);
})(window,document,'script','dataLayer','${GTM_ID}');`}
      </Script>
    );
  }

  if (choice === 'rejected') return null;

  const banner = (
    <section aria-label="Consenso ai cookie" className="fixed inset-x-0 bottom-0 z-[60] p-3 sm:p-4">
      <div className="max-w-2xl mx-auto flex flex-col sm:flex-row items-start sm:items-center gap-3 sm:gap-4 rounded-2xl border border-white/40 dark:border-white/10 bg-white/90 dark:bg-background/90 backdrop-blur-md shadow-lg shadow-black/10 p-4 sm:p-5">
        <Cookie aria-hidden="true" className="w-5 h-5 text-primary shrink-0 mt-0.5 sm:mt-0" />
        <p className="flex-1 text-xs sm:text-sm text-muted-foreground leading-relaxed">
          Usiamo cookie tecnici necessari al funzionamento del sito e, solo con il tuo consenso,
          cookie di Google Analytics per le statistiche di visita.{' '}
          <Link href="/cookie-policy" className="text-primary-strong font-medium hover:underline">
            Maggiori informazioni
          </Link>
          .
        </p>
        <div className="flex w-full sm:w-auto shrink-0 gap-2">
          <Button onClick={() => choose('rejected')} size="sm" variant="outline" className="flex-1 rounded-xl">
            Rifiuta
          </Button>
          <Button onClick={() => choose('accepted')} size="sm" variant="outline" className="flex-1 rounded-xl">
            Accetta
          </Button>
        </div>
      </div>
    </section>
  );

  return slot ? createPortal(banner, slot) : banner;
}
