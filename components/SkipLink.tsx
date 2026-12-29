import CookieBannerSlot from '@/components/CookieBannerSlot';

// Primo elemento raggiungibile da tastiera: porta al <main id="contenuto"> della pagina.
export default function SkipLink() {
  return (
    <>
      <a
        href="#contenuto"
        className="sr-only focus:not-sr-only focus:fixed focus:left-3 focus:top-3 focus:z-[100] focus:rounded-lg focus:bg-primary-strong focus:px-4 focus:py-2 focus:text-sm focus:font-semibold focus:text-primary-foreground"
      >
        Salta al contenuto
      </a>
      <CookieBannerSlot />
    </>
  );
}
