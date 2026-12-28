// @ts-nocheck
// TODO(tech-debt): mismatch generico Control<...> vs Control<any> dovuto a
// una versione di react-hook-form/@hookform/resolvers incompatibile con lo
// schema Zod inferito. Rimuovere questo pragma dopo l'allineamento delle
// versioni; per ora escluso dal type-check bloccante in CI (vedi
// .github/workflows/ci.yml).
/**
 * CreateJobForm Component
 *
 * This component provides a form for creating new job applications.
 * It uses React Hook Form for form management and Zod for validation.
 *
 * Key Features:
 * - Form validation with Zod schema
 * - Optimistic UI updates with React Query
 * - Toast notifications for user feedback
 * - Automatic navigation after successful creation
 * - Query cache invalidation to refresh data
 * - AI-powered job description generation via Groq
 */
'use client';

import { zodResolver } from '@hookform/resolvers/zod';
import { useForm } from 'react-hook-form';
import { useState } from 'react'; // 🔥 NUOVO

import {
  JobStatus,
  JobMode,
  createAndEditJobSchema,
  editJobSchema,
  CreateAndEditJobType,
} from '@/utils/types';

import { Form } from '@/components/ui/form';
import { Button } from './ui/button';
import { CustomFormField, CustomFormSelect, CustomFormTextarea } from './FormComponents';

import { useMutation, useQueryClient, useQuery } from '@tanstack/react-query';
// 🔥 MODIFICA: aggiunta generateJobDescriptionAction
import { createJobAction, getSingleJobAction, updateJobAction, generateJobDescriptionAction } from '@/utils/actions';
import { useToast } from '@/components/ui/use-toast';
import { useRouter } from 'next/navigation';
import { useEffect } from 'react';
import { Sparkles, Loader2, Upload, CheckCircle2, Plus, X } from 'lucide-react'; // 🔥 NUOVO: icone per UI
import { uploadCV } from '@/utils/supabase';
import { MAX_UPLOAD_LABEL, fileTooLargeMessage, isFileTooLarge } from '@/utils/uploadLimits';

function PositionForm({ jobId, multipostingEnabled = false }: { jobId?: string; multipostingEnabled?: boolean }) {
  const experienceLevels = ['Entry Level', 'Mid Level', 'Senior Level', 'Director / Executive'];
  const remoteOptions = ['Onsite', 'Remote', 'Hybrid'];
  const salaryCurrencyOptions = ['EUR', 'USD', 'GBP'];
  const salaryIntervalOptions = ['Yearly', 'Monthly', 'Hourly'];
  const sectorOptions = [
    'Informatica e Tecnologia',
    'Commerciale e Vendite',
    'Finanza e Contabilità',
    'Sanità e Assistenza',
    'Marketing e Comunicazione',
    'Ingegneria',
    'Risorse Umane',
    'Legale',
    'Istruzione e Formazione',
    'Manifatturiero e Produzione',
    'Retail e GDO',
    'Logistica e Trasporti',
    'Edilizia e Costruzioni',
    'Turismo e Ristorazione',
    'Agricoltura e Agroalimentare',
    'Energia e Ambiente',
    'Immobiliare',
    'Assicurazioni',
    'Telecomunicazioni',
    'Media e Design',
    'Consulenza',
    'Pubblica Amministrazione',
    'Automotive',
    'Moda e Tessile',
    'Farmaceutico',
    'Facility Management',
    'Amministrazione',
    'Manutenzione e Meccanica',
    'Sicurezza sul Lavoro',
    'Altro',
  ];

  // 🔥 NUOVO: stato per il caricamento AI
  const [isGeneratingAI, setIsGeneratingAI] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingImage, setIsUploadingImage] = useState(false);

  // Requisiti come lista di voci singole (una per input), invece di un unico blocco di testo.
  // Salvate nel campo `requirements` unite da '\n', compatibile col rendering esistente in pagina.
  const [requirementsList, setRequirementsList] = useState<string[]>(['']);

  // Città proposte al candidato quando l'annuncio ha più sedi.
  const [citiesList, setCitiesList] = useState<string[]>(['', '']);

  const { data: jobData, isPending: isLoadingJob } = useQuery({
    queryKey: ['job', jobId],
    queryFn: () => getSingleJobAction(jobId!),
    enabled: !!jobId,
  });

  const form = useForm<CreateAndEditJobType>({
    resolver: zodResolver(jobId ? editJobSchema : createAndEditJobSchema),
    defaultValues: {
      title: '',
      company: '',
      companyLogoUrl: undefined,
      imageUrl: undefined,
      location: '',
      locationFormatted: '',
      city: '',
      province: '',
      country: 'IT',
      postalCode: '',
      description: '',
      requirements: '',
      responsibilities: '',
      benefits: '',
      industry: '',
      category: '',
      salary: undefined,
      salaryMin: undefined,
      salaryMax: undefined,
      salaryText: '',
      salaryCurrency: 'EUR',
      salaryInterval: 'Yearly',
      experienceLevel: 'Mid Level',
      remoteType: 'Onsite',
      applicationUrl: undefined,
      status: JobStatus.Aperto,
      mode: JobMode.FullTime,
      sector: 'Information Technology',
      postToCareerPage: true,
      locationInputType: 'single',
      locationOptions: [],
    },
  });

  useEffect(() => {
    if (jobData) {
      form.reset({
        title: jobData.title,
        company: jobData.company,
        companyLogoUrl: jobData.companyLogoUrl || undefined,
        imageUrl: jobData.imageUrl || undefined,
        location: jobData.location,
        locationFormatted: jobData.locationFormatted || '',
        city: jobData.city || '',
        province: jobData.province || '',
        country: jobData.country || 'IT',
        postalCode: jobData.postalCode || '',
        description: jobData.description,
        requirements: jobData.requirements,
        responsibilities: jobData.responsibilities || '',
        benefits: jobData.benefits || '',
        industry: jobData.industry || '',
        category: jobData.category || '',
        salary: jobData.salary || undefined,
        salaryMin: jobData.salaryMin || undefined,
        salaryMax: jobData.salaryMax || undefined,
        salaryText: jobData.salaryText || '',
        salaryCurrency: jobData.salaryCurrency || 'EUR',
        salaryInterval: jobData.salaryInterval || 'Yearly',
        experienceLevel: (jobData.experienceLevel as any) || 'Mid Level',
        remoteType: (jobData.remoteType as any) || 'Onsite',
        applicationUrl: jobData.applicationUrl || undefined,
        status: jobData.status as JobStatus,
        mode: jobData.mode as JobMode,
        sector: jobData.sector,
        postToCareerPage: jobData.postToCareerPage ?? true,
        postToLinkedIn: jobData.postToLinkedIn || false,
        postToIndeed: jobData.postToIndeed || false,
        postToJooble: jobData.postToJooble || false,
        // Gli annunci a testo libero si aprono su "Più sedi" con le città da indicare.
        locationInputType: jobData.locationInputType === 'select' || jobData.locationInputType === 'free_text' ? 'select' : 'single',
        locationOptions: jobData.locationOptions || [],
      });
      setCitiesList(jobData.locationOptions?.length ? jobData.locationOptions : ['', '']);

      const existingRequirements = (jobData.requirements || '')
        .split(/\r?\n/)
        .map(line => line.trim())
        .filter(line => line.length > 0);
      setRequirementsList(existingRequirements.length > 0 ? existingRequirements : ['']);
    }
  }, [jobData, form]);

  // Tiene sincronizzato il campo `requirements` del form con la lista di voci singole.
  useEffect(() => {
    form.setValue('requirements', requirementsList.filter(r => r.trim().length > 0).join('\n'), {
      shouldValidate: form.formState.isSubmitted,
    });
  }, [requirementsList, form]);

  useEffect(() => {
    form.setValue('locationOptions', citiesList.map(c => c.trim()).filter(Boolean), {
      shouldValidate: form.formState.isSubmitted,
    });
  }, [citiesList, form]);

  const multiSede = form.watch('locationInputType') === 'select';
  const citiesError = form.formState.errors.locationOptions?.message as string | undefined;

  const queryClient = useQueryClient();
  const { toast } = useToast();
  const router = useRouter();

  // 🔥 NUOVO: Funzione per generare con AI (Groq)
  const handleGenerateAI = async () => {
  const title = form.watch('title');
  const company = form.watch('company');
  const location = form.watch('location');
  const experienceLevel = form.watch('experienceLevel');
  const remoteType = form.watch('remoteType');

  if (!title || !company || !location) {
    toast({ description: 'Compila prima Titolo, Azienda e Location.', variant: 'destructive' });
    return;
  }

  setIsGeneratingAI(true);
  try {
    const result = await generateJobDescriptionAction({
      title,
      company,
      location,
      experienceLevel: experienceLevel || 'Mid Level',
      remoteType: remoteType || 'Onsite',
    });

    // 📝 Popolamento completo del form
    form.setValue('description', result.description);
    form.setValue('responsibilities', result.responsibilities);
    form.setValue('benefits', result.benefits);

    const aiRequirements = String(result.requirements || '')
      .split(/\r?\n/)
      .map((line: string) => line.trim())
      .filter((line: string) => line.length > 0);
    setRequirementsList(aiRequirements.length > 0 ? aiRequirements : ['']);
    
    //  Salary (gestione sicura se l'AI restituisce stringhe invece di numeri)
    const minSal = typeof result.salaryMin === 'number' ? result.salaryMin : parseInt(String(result.salaryMin).replace(/\D/g, '')) || undefined;
    const maxSal = typeof result.salaryMax === 'number' ? result.salaryMax : parseInt(String(result.salaryMax).replace(/\D/g, '')) || undefined;
    
    form.setValue('salaryMin', minSal);
    form.setValue('salaryMax', maxSal);
    form.setValue('salaryText', result.salaryText);
    
    // 🏷️ Classificazione automatica
    form.setValue('category', result.category);
    form.setValue('industry', result.industry);
    if (result.sector) form.setValue('sector', result.sector);
    
    // 📍 Location parsing automatico
    form.setValue('city', result.city);
    form.setValue('province', result.province);
    form.setValue('postalCode', result.postalCode);
    form.setValue('country', result.country || 'IT');
    form.setValue('locationFormatted', result.locationFormatted);

    toast({ description: 'Form compilato automaticamente con successo! ✨' });
  } catch (error) {
    console.error(error);
    toast({ description: 'Errore durante la generazione AI.', variant: 'destructive' });
  } finally {
    setIsGeneratingAI(false);
  }
};
  const { mutate, isPending } = useMutation({
    mutationFn: (values: CreateAndEditJobType) => 
      jobId ? updateJobAction(jobId, values) : createJobAction(values),
    onSuccess: (data) => {
      if (!data) {
        toast({ description: 'Si è verificato un errore.' });
        return;
      }
      toast({ description: jobId ? 'Posizione aggiornata' : 'Posizione creata' });
      
      queryClient.invalidateQueries({ queryKey: ['jobs'] });
      queryClient.invalidateQueries({ queryKey: ['job', jobId] });
      queryClient.invalidateQueries({ queryKey: ['stats'] });
      queryClient.invalidateQueries({ queryKey: ['charts'] });

      router.push('/posizioni');
    },
  });

  function onSubmit(values: CreateAndEditJobType) {
    mutate(values);
  }

  if (jobId && isLoadingJob) {
    return <div className="h-40 flex items-center justify-center animate-pulse text-muted-foreground font-medium">Caricamento dati...</div>;
  }

  return (
    <Form {...form}>
      <form
        className='bg-muted p-8 rounded'
        onSubmit={form.handleSubmit(onSubmit)}
      >
        {/* 🔥 MODIFICA: Header con bottone AI */}
        <div className="flex flex-col sm:flex-row sm:justify-between sm:items-center gap-4 mb-6">
          <h2 className='capitalize font-semibold text-4xl'>{jobId ? 'modifica posizione' : 'nuova posizione'}</h2>
          
          <Button
            type="button"
            variant="outline"
            onClick={handleGenerateAI}
            disabled={isGeneratingAI}
            className="border-primary text-primary-strong hover:bg-primary/10 w-full sm:w-auto"
          >
            {isGeneratingAI ? (
              <>
                <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Generazione...
              </>
            ) : (
              <>
                <Sparkles className="mr-2 h-4 w-4" /> Genera con AI
              </>
            )}
          </Button>
        </div>

        <div className='grid gap-4 md:grid-cols-2 lg:grid-cols-3 items-start'>
          {/* title */}
          <CustomFormField name='title' control={form.control} labelText='titolo annuncio' />
          <CustomFormField name='company' control={form.control} labelText='azienda' />
          <div className="space-y-2">
            <label className="text-sm font-medium">Logo azienda cliente (opzionale)</label>
            <div className="relative">
              <input
                id="position-logo-input"
                type="file"
                accept=".png,.jpg,.jpeg,.svg,.webp"
                disabled={isUploadingLogo}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const input = e.target;
                  if (isFileTooLarge(file.size)) {
                    toast({ description: fileTooLargeMessage(file.size, 'logo'), variant: 'destructive' });
                    e.target.value = '';
                    return;
                  }
                  setIsUploadingLogo(true);
                  try {
                    const { url, error } = await uploadCV(file, { bucket: 'logos', jobId });
                    if (error || !url) {
                      toast({ description: error || 'Caricamento logo fallito.', variant: 'destructive' });
                      return;
                    }
                    form.setValue('companyLogoUrl', url);
                    toast({ description: 'Logo caricato correttamente.' });
                  } finally {
                    setIsUploadingLogo(false);
                    input.value = '';
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
              <div className={`border-2 border-dashed rounded-xl px-4 py-2.5 text-sm flex items-center gap-2 ${
                form.watch('companyLogoUrl') ? 'border-green-500/30 bg-green-500/5' : 'border-border'
              }`}>
                {isUploadingLogo ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span className="text-muted-foreground">Caricamento...</span>
                  </>
                ) : form.watch('companyLogoUrl') ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    <span className="text-green-600">Logo caricato — clicca per cambiare</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-muted-foreground" />
                    <span className="text-muted-foreground">Carica logo (PNG, JPG, SVG, WEBP — max {MAX_UPLOAD_LABEL})</span>
                  </>
                )}
              </div>
            </div>
            {form.watch('companyLogoUrl') && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.watch('companyLogoUrl')} alt="Anteprima logo" className="h-16 w-auto rounded border bg-white" />
                <label htmlFor="position-logo-input" className="text-xs text-primary-strong hover:underline cursor-pointer">Cambia</label>
                <button
                  type="button"
                  onClick={() => form.setValue('companyLogoUrl', null)}
                  className="text-xs text-muted-foreground hover:text-destructive"
                >
                  Rimuovi
                </button>
              </div>
            )}
          </div>
          <div className="space-y-2">
            <label className="text-sm font-medium">Immagine annuncio (opzionale)</label>
            <div className="relative">
              <input
                id="position-image-input"
                type="file"
                accept=".png,.jpg,.jpeg,.webp"
                disabled={isUploadingImage}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  const input = e.target;
                  if (isFileTooLarge(file.size)) {
                    toast({ description: fileTooLargeMessage(file.size, 'immagine'), variant: 'destructive' });
                    e.target.value = '';
                    return;
                  }
                  setIsUploadingImage(true);
                  try {
                    const { url, error } = await uploadCV(file, { bucket: 'logos', jobId });
                    if (error || !url) {
                      toast({ description: error || 'Caricamento immagine fallito.', variant: 'destructive' });
                      return;
                    }
                    form.setValue('imageUrl', url);
                    toast({ description: 'Immagine caricata correttamente.' });
                  } finally {
                    setIsUploadingImage(false);
                    input.value = '';
                  }
                }}
                className="absolute inset-0 w-full h-full opacity-0 cursor-pointer z-10"
              />
              <div className={`border-2 border-dashed rounded-xl px-4 py-2.5 text-sm flex items-center gap-2 ${
                form.watch('imageUrl') ? 'border-green-500/30 bg-green-500/5' : 'border-border'
              }`}>
                {isUploadingImage ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin text-primary" />
                    <span className="text-muted-foreground">Caricamento...</span>
                  </>
                ) : form.watch('imageUrl') ? (
                  <>
                    <CheckCircle2 className="w-4 h-4 text-green-500" />
                    <span className="text-green-600">Immagine caricata — clicca per cambiare</span>
                  </>
                ) : (
                  <>
                    <Upload className="w-4 h-4 text-muted-foreground" />
                    <span className="text-muted-foreground">Carica immagine (PNG, JPG, WEBP — max {MAX_UPLOAD_LABEL})</span>
                  </>
                )}
              </div>
            </div>
            {form.watch('imageUrl') && (
              <div className="flex items-center gap-3">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={form.watch('imageUrl')} alt="Anteprima immagine annuncio" className="h-16 w-auto rounded border bg-white" />
                <label htmlFor="position-image-input" className="text-xs text-primary-strong hover:underline cursor-pointer">Cambia</label>
                <button
                  type="button"
                  onClick={() => form.setValue('imageUrl', null)}
                  className="text-xs text-muted-foreground hover:text-destructive"
                >
                  Rimuovi
                </button>
              </div>
            )}
          </div>
          <CustomFormField name='location' control={form.control} labelText='località' />
          <fieldset
            className="space-y-3 md:col-span-2 lg:col-span-3"
            aria-describedby={citiesError ? 'sedi-errore' : undefined}
          >
            <legend className="text-sm font-medium mb-2">Sedi di lavoro</legend>
            <div className="flex flex-wrap gap-6">
              {[['single', 'Una sede'], ['select', 'Più sedi']].map(([value, label]) => (
                <label key={value} className="flex items-center gap-2 text-sm">
                  <input type="radio" value={value} className="w-4 h-4 accent-primary" {...form.register('locationInputType')} />
                  {label}
                </label>
              ))}
            </div>
            {multiSede && (
              <div className="space-y-2">
                <p className="text-xs text-muted-foreground">
                  Il candidato sceglie una di queste città dalla tendina. Indicane almeno due.
                </p>
                {citiesList.map((value, index) => (
                  <div key={index} className="flex items-center gap-2">
                    <input
                      type="text"
                      value={value}
                      placeholder={`Città ${index + 1}`}
                      aria-label={`Città ${index + 1}`}
                      aria-invalid={citiesError ? true : undefined}
                      onChange={(e) => setCitiesList(citiesList.map((c, i) => (i === index ? e.target.value : c)))}
                      className="flex h-9 w-full max-w-md rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                    />
                    <button
                      type="button"
                      onClick={() => setCitiesList(citiesList.filter((_, i) => i !== index))}
                      className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                      aria-label={`Rimuovi città ${index + 1}`}
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <Button type="button" variant="outline" size="sm" onClick={() => setCitiesList([...citiesList, ''])}>
                  <Plus className="mr-1.5 h-3.5 w-3.5" /> Aggiungi città
                </Button>
              </div>
            )}
            {multiSede && citiesError && (
              <p id="sedi-errore" role="alert" className="text-sm font-medium text-destructive">{citiesError}</p>
            )}
          </fieldset>
          <CustomFormTextarea
            name='description'
            control={form.control}
            labelText='descrizione'
            placeholder="Breve paragrafo introduttivo sul ruolo e sul contesto (es. 'Una figura per servizi di pulizia in uno Chalet a Cervinia.')"
            helperText="Solo introduzione breve: compiti, offerta e requisiti vanno nei campi dedicati sotto, non ripeterli qui."
          />
          <div className="space-y-2 md:col-span-2 lg:col-span-3">
            <label className="text-sm font-medium capitalize">requisiti</label>
            <div className="space-y-2">
              {requirementsList.map((value, index) => (
                <div key={index} className="flex items-center gap-2">
                  <input
                    type="text"
                    value={value}
                    placeholder={`Requisito ${index + 1}`}
                    onChange={(e) => {
                      const next = [...requirementsList];
                      next[index] = e.target.value;
                      setRequirementsList(next);
                    }}
                    className="flex h-9 w-full rounded-md border border-input bg-transparent px-3 py-1 text-sm shadow-sm transition-colors placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (requirementsList.length === 1) {
                        setRequirementsList(['']);
                        return;
                      }
                      setRequirementsList(requirementsList.filter((_, i) => i !== index));
                    }}
                    className="shrink-0 rounded-md p-1.5 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
                    aria-label="Rimuovi requisito"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              ))}
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRequirementsList([...requirementsList, ''])}
              >
                <Plus className="mr-1.5 h-3.5 w-3.5" /> Aggiungi requisito
              </Button>
            </div>
            {form.formState.errors.requirements && (
              <p className="text-sm font-medium text-destructive">
                {form.formState.errors.requirements.message as string}
              </p>
            )}
          </div>
          <CustomFormSelect
            name='sector'
            control={form.control}
            labelText='settore'
            items={sectorOptions}
          />
          <CustomFormField name='salaryMin' control={form.control} labelText='stipendio min' type='number' />
          <CustomFormField name='salaryMax' control={form.control} labelText='stipendio max' type='number' />
          <CustomFormSelect
            name='salaryCurrency'
            control={form.control}
            labelText='valuta'
            items={salaryCurrencyOptions}
          />
          <CustomFormSelect
            name='experienceLevel'
            control={form.control}
            labelText='esperienza'
            items={experienceLevels}
          />
          <CustomFormSelect
            name='remoteType'
            control={form.control}
            labelText='modalità remoto'
            items={remoteOptions}
          />
          <CustomFormSelect
            name='salaryInterval'
            control={form.control}
            labelText='intervallo stipendio'
            items={salaryIntervalOptions}
          />
          <CustomFormField name='category' control={form.control} labelText='categoria' />
          <CustomFormField name='industry' control={form.control} labelText='industria' />
          <CustomFormField name='locationFormatted' control={form.control} labelText='località formattata' />
          <CustomFormField name='city' control={form.control} labelText='città' />
          <CustomFormField name='province' control={form.control} labelText='provincia' />
          <CustomFormField name='country' control={form.control} labelText='paese' />
          <CustomFormField name='postalCode' control={form.control} labelText='CAP' />
          <CustomFormTextarea name='responsibilities' control={form.control} labelText='responsabilità' />
          <CustomFormTextarea name='benefits' control={form.control} labelText='benefit' />
          <CustomFormField name='salaryText' control={form.control} labelText='testo stipendio' />
          <CustomFormSelect
            name='status'
            control={form.control}
            labelText='stato'
            items={Object.values(JobStatus)}
          />
          <CustomFormSelect
            name='mode'
            control={form.control}
            labelText='tipologia'
            items={Object.values(JobMode)}
          />
          <CustomFormField name='applicationUrl' control={form.control} labelText='URL candidatura' type='url' />

          <div className='col-span-full border-t border-border pt-6 mt-2'>
            <h3 className='text-sm font-bold uppercase tracking-wider text-primary mb-4'>Canali di pubblicazione</h3>
            <div className='flex flex-wrap gap-6'>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="postToCareerPage"
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                  {...form.register("postToCareerPage")}
                />
                <label htmlFor="postToCareerPage" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Career Page
                </label>
              </div>
              {multipostingEnabled && (<>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="postToLinkedIn"
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                  {...form.register("postToLinkedIn")}
                />
                <label htmlFor="postToLinkedIn" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  LinkedIn Jobs
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="postToIndeed"
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                  {...form.register("postToIndeed")}
                />
                <label htmlFor="postToIndeed" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Indeed
                </label>
              </div>
              <div className="flex items-center space-x-2">
                <input
                  type="checkbox"
                  id="postToJooble"
                  className="w-4 h-4 rounded border-gray-300 text-primary focus:ring-primary"
                  {...form.register("postToJooble")}
                />
                <label htmlFor="postToJooble" className="text-sm font-medium leading-none peer-disabled:cursor-not-allowed peer-disabled:opacity-70">
                  Jooble
                </label>
              </div>
              </>)}
            </div>
            {multipostingEnabled && (
              <p className='text-[10px] text-muted-foreground mt-3'>
                Le posizioni selezionate verranno incluse nel feed XML per gli aggregatori.
              </p>
            )}
          </div>

          <Button
            type='submit'
            className='self-end capitalize'
            disabled={isPending}
          >
            {isPending ? 'caricamento...' : jobId ? 'aggiorna posizione' : 'pubblica posizione'}
          </Button>
        </div>
      </form>
    </Form>
  );
}
export default PositionForm;