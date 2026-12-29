'use client';

import { useState } from 'react';
import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { applySpontaneousApplicationAction } from '@/utils/actions';
import { useToast } from '@/components/ui/use-toast';
import { Loader2, Upload, CheckCircle2 } from 'lucide-react';
import { uploadCV } from '@/utils/supabase';
import { MAX_UPLOAD_LABEL, fileTooLargeMessage, isFileTooLarge } from '@/utils/uploadLimits';
import { spontaneousApplicationSchema, SpontaneousApplicationType } from '@/utils/types';

import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from '@/components/ui/form';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import PrivacyConsentDialog from '@/components/PrivacyConsentDialog';
import RequiredMark from '@/components/RequiredMark';

type Props = {
  /** Versione per l'iframe: senza card, titolo, introduzione, avvisi a comparsa e link al resto del sito. */
  incorporata?: boolean;
  /** Origine salvata sul candidato (colonna `source`); se assente decide l'azione server. */
  origine?: string;
};

export default function SpontaneousApplicationForm({ incorporata = false, origine }: Props = {}) {
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSuccess, setIsSuccess] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const { toast } = useToast();

  // Nella pagina incorporata gli avvisi a comparsa finirebbero fuori vista (l'iframe è alto quanto
  // il modulo): gli errori si mostrano dentro il modulo.
  const avvisa = (props: Parameters<typeof toast>[0]) => {
    if (!incorporata) toast(props);
  };

  const [privacyOpen, setPrivacyOpen] = useState(false);
  const form = useForm<SpontaneousApplicationType>({
    resolver: zodResolver(spontaneousApplicationSchema),
    defaultValues: {
      firstName: '',
      lastName: '',
      email: '',
      phone: '',
      city: '',
      sector: '',
      cvUrl: '',
      privacyAccepted: undefined as unknown as true,
    },
  });

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setUploadError(null);

    if (isFileTooLarge(file.size)) {
      setUploadError(fileTooLargeMessage(file.size, 'CV'));
      avvisa({
        title: 'File troppo grande',
        description: fileTooLargeMessage(file.size, 'CV'),
        variant: 'destructive',
      });
      e.target.value = '';
      return;
    }

    setUploading(true);
    try {
      const { url, error } = await uploadCV(file, { bucket: 'candidates' });

      if (error || !url) {
        setUploadError(error || 'Non è stato possibile caricare il CV. Riprova.');
        avvisa({
          title: 'Errore caricamento',
          description: error || 'Non è stato possibile caricare il CV. Riprova.',
          variant: 'destructive',
        });
        return;
      }

      form.setValue('cvUrl', url, { shouldValidate: true });
      avvisa({
        title: 'CV caricato',
        description: 'Il tuo curriculum è stato caricato correttamente.',
      });
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore sconosciuto';
      setUploadError(message);
      avvisa({
        title: 'Errore caricamento',
        description: message,
        variant: 'destructive',
      });
    } finally {
      setUploading(false);
    }
  };

  const onSubmit = async (values: SpontaneousApplicationType) => {
    setSubmitError(null);
    setIsSubmitting(true);
    try {
      const result = await applySpontaneousApplicationAction({
        firstName: values.firstName,
        lastName: values.lastName,
        email: values.email,
        phone: values.phone || undefined,
        city: values.city,
        sector: values.sector,
        cvUrl: values.cvUrl || undefined,
        source: origine,
      });

      if (result.ok) {
        setIsSuccess(true);
        avvisa({
          title: 'Candidatura inviata!',
          description: 'Il tuo profilo è stato inserito nel nostro database.',
        });
      } else {
        const message = result.error || "Si è verificato un errore durante l'invio.";
        setSubmitError(message);
        avvisa({ title: 'Errore', description: message, variant: 'destructive' });
      }
    } catch (error) {
      const message = error instanceof Error ? error.message : 'Errore imprevisto';
      setSubmitError(`Errore di rete o di sistema: ${message}`);
      avvisa({ title: 'Errore', description: message, variant: 'destructive' });
    } finally {
      setIsSubmitting(false);
    }
  };

  const cvUrl = form.watch('cvUrl');

  if (isSuccess) {
    return (
      <div
        role={incorporata ? 'status' : undefined}
        className={incorporata
          ? 'esito-ok py-6 text-center space-y-4'
          : 'bg-white/70 dark:bg-background/70 backdrop-blur-md border border-white/40 dark:border-white/10 rounded-3xl p-8 text-center space-y-4 shadow-sm'}
      >
        <div className="w-16 h-16 bg-green-500/20 text-green-500 rounded-full flex items-center justify-center mx-auto">
          <CheckCircle2 className="w-10 h-10" />
        </div>
        <h3 className="text-xl font-bold">Candidatura inviata!</h3>
        <p className="text-muted-foreground text-sm">
          Grazie per l&apos;interesse. Verrai inserito nel nostro Database: ti contatteremo qualora una posizione aperta fosse in linea con la tua figura professionale.
        </p>
        {!incorporata && (
          <Button asChild>
            <a href="/">Torna alle posizioni</a>
          </Button>
        )}
      </div>
    );
  }

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        noValidate
        className={incorporata
          ? 'space-y-6'
          : 'bg-white/70 dark:bg-background/70 backdrop-blur-md border border-white/40 dark:border-white/10 rounded-3xl p-6 sm:p-8 space-y-6 shadow-sm'}
      >
        {!incorporata && (
          <div className="space-y-2">
            <h1 className="text-2xl font-bold">Candidatura spontanea</h1>
            <p className="text-sm text-muted-foreground">
              Non trovi la posizione che fa per te? Compila il form: verrai inserito nel nostro Database e ti contatteremo qualora una posizione aperta fosse in linea con la tua figura professionale.
            </p>
          </div>
        )}

        <p className="text-xs text-muted-foreground">I campi contrassegnati con * sono obbligatori.</p>

        {!incorporata && submitError && (
          <div className="rounded-xl border border-red-500/30 bg-red-500/5 px-4 py-3 text-sm text-destructive">
            {submitError}
          </div>
        )}

        <div className="grid sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="firstName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Nome<RequiredMark /></FormLabel>
                <FormControl>
                  <Input autoComplete="given-name" placeholder="Mario" aria-required="true" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="lastName"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Cognome<RequiredMark /></FormLabel>
                <FormControl>
                  <Input autoComplete="family-name" placeholder="Rossi" aria-required="true" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="email"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Email<RequiredMark /></FormLabel>
              <FormControl>
                <Input type="email" autoComplete="email" placeholder="mario.rossi@esempio.it" aria-required="true" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid sm:grid-cols-2 gap-4">
          <FormField
            control={form.control}
            name="phone"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Telefono (opzionale)</FormLabel>
                <FormControl>
                  <Input autoComplete="tel" placeholder="+39 333 1234567" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
          <FormField
            control={form.control}
            name="city"
            render={({ field }) => (
              <FormItem>
                <FormLabel>Città<RequiredMark /></FormLabel>
                <FormControl>
                  <Input placeholder="Milano" aria-required="true" {...field} />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        </div>

        <FormField
          control={form.control}
          name="sector"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Settore di interesse<RequiredMark /></FormLabel>
              <FormControl>
                <Input placeholder="Es. Logistica, Marketing, IT…" aria-required="true" {...field} />
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="cvUrl"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Carica CV (PDF, DOC, DOCX) (obbligatorio)<RequiredMark /></FormLabel>
              {/* Nella pagina incorporata il focus è già disegnato da incorpora.css. */}
              <div className={`relative rounded-2xl ${incorporata ? '' : 'focus-within:ring-2 focus-within:ring-primary focus-within:ring-offset-2 ring-offset-background'}`}>
                <FormControl>
                  <input
                    ref={field.ref}
                    type="file"
                    aria-required="true"
                    accept=".pdf,.doc,.docx"
                    onChange={handleFileUpload}
                    className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
                    disabled={uploading}
                  />
                </FormControl>
                <div className={`${incorporata ? 'zona-cv ' : ''}border-2 border-dashed rounded-2xl p-6 text-center transition-colors ${
                  cvUrl ? 'border-green-500/30 bg-green-500/5' : 'border-border hover:border-primary/30'
                }`}>
                  {uploading ? (
                    <div className="flex flex-col items-center gap-2">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                      <span className="text-sm text-muted-foreground">Caricamento in corso...</span>
                    </div>
                  ) : cvUrl ? (
                    <div className="flex flex-col items-center gap-1">
                      <CheckCircle2 className="w-6 h-6 text-green-500" />
                      <span className="text-sm font-medium text-green-700 dark:text-green-600">CV caricato correttamente</span>
                      <span className="text-xs text-muted-foreground">Clicca per cambiare file</span>
                    </div>
                  ) : (
                    <div className="flex flex-col items-center gap-2">
                      <Upload className="w-6 h-6 text-muted-foreground" />
                      <span className="text-sm text-muted-foreground">Trascina qui il file o clicca per sfogliare</span>
                      <span className="text-xs text-muted-foreground">Massimo {MAX_UPLOAD_LABEL}</span>
                    </div>
                  )}
                </div>
              </div>
              <FormDescription className="sr-only">
                Formati accettati: PDF, DOC, DOCX. Dimensione massima: {MAX_UPLOAD_LABEL}.
              </FormDescription>
              <FormMessage />
              {incorporata && uploadError && (
                <p role="alert" className="rounded-xl px-4 py-3 text-sm">{uploadError}</p>
              )}
            </FormItem>
          )}
        />

        <FormField
          control={form.control}
          name="privacyAccepted"
          render={({ field }) => (
            <FormItem className="flex items-start gap-2.5 space-y-0">
              <FormControl>
                <input
                  ref={field.ref}
                  type="checkbox"
                  aria-required="true"
                  checked={field.value === true}
                  onChange={e => (e.target.checked ? setPrivacyOpen(true) : field.onChange(false))}
                  className="mt-0.5 w-4 h-4 shrink-0 rounded border accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 ring-offset-background transition-colors"
                />
              </FormControl>
              <div className="space-y-1">
                <FormLabel className="font-normal text-xs text-muted-foreground leading-relaxed">
                  Accetto il trattamento dei dati personali ai sensi della{' '}
                  <button
                    type="button"
                    className="text-primary-strong font-medium hover:underline"
                    onClick={e => {
                      e.preventDefault();
                      e.stopPropagation();
                      setPrivacyOpen(true);
                    }}
                  >
                    Privacy Policy
                  </button>
                  .<RequiredMark />
                </FormLabel>
                <FormMessage />
              </div>
              <PrivacyConsentDialog
                open={privacyOpen}
                onClose={() => setPrivacyOpen(false)}
                onAccept={() => {
                  field.onChange(true);
                  setPrivacyOpen(false);
                }}
              />
            </FormItem>
          )}
        />

        {incorporata && submitError && (
          <p role="alert" className="rounded-xl px-4 py-3 text-sm">{submitError}</p>
        )}

        <Button
          type="submit"
          disabled={isSubmitting || uploading}
          className="w-full py-4 rounded-2xl h-auto text-base flex items-center justify-center gap-2"
        >
          {isSubmitting && <Loader2 className="w-4 h-4 animate-spin" />}
          {isSubmitting ? 'Invio in corso...' : 'Invia Candidatura'}
        </Button>

        {!cvUrl && !uploading && (
          <p className="text-[10px] text-center text-muted-foreground">
            Carica il tuo CV per abilitare l&apos;invio della candidatura.
          </p>
        )}
      </form>
    </Form>
  );
}
