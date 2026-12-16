'use client';

import { Button } from '@/components/ui/button';
import { resetConsent } from '@/utils/cookieConsent';

export default function CookiePreferencesButton() {
  return (
    <Button onClick={resetConsent} size="sm" variant="outline" className="rounded-xl">
      Modifica le preferenze cookie
    </Button>
  );
}
