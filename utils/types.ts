import * as z from 'zod';

// Tipo discriminato condiviso per il risultato delle Server Action che
// necessitano di un canale d'errore strutturato (codice + messaggio) invece
// di ritornare null/false/[] su fallimento, perdendo il motivo dell'errore.
export type Result<T, E = { code: string; message: string }> =
  | { ok: true; data: T }
  | { ok: false; error: E };

// Dimensione pagina condivisa tra il prefetch server-side (jobs/page.tsx) e
// la query client-side (ArchivioManager.tsx): DEVONO combaciare, altrimenti
// React Query idrata i risultati del server (limit più basso) sotto la
// stessa queryKey usata dal client, troncando silenziosamente la vista.
export const ARCHIVE_PAGE_SIZE = 200;

export type GetAllCandidatesActionTypes = {
  search?: string;
  candidateStatus?: string;
  province?: string;
  sector?: string;
  page?: number;
  limit?: number;
};

export type CandidateType = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  organizationId: string;
  firstName: string;
  lastName: string;
  email: string;
  phone: string | null;
  city: string;
  province: string | null;
  role: string;
  seniority: string;
  education: string | null;
  sector: string;
  expectedSalary: number | null;
  skills: string | null;
  status: string;
  cvUrl: string | null;
  notes: string | null;
  source: string | null;
  matchingScore: number | null;
  matchedKeywords: string[] | null;
  missingKeywords: string[] | null;
  recommendation: string | null;
  applications?: ApplicationType[];
};

export type ApplicationType = {
  id: string;
  candidateId: string;
  jobId: string;
  status: string;
  notes: string | null;
  createdAt: Date;
  updatedAt: Date;
  job?: JobType;
  candidate?: CandidateType;
  matchingScore?: number | null;
  matchedKeywords?: string[];
  missingKeywords?: string[];
  recommendation?: string | null;
  parsingStatus?: string;
  parsingError?: string | null;
};

export enum CandidateStatus {
  InCerca = 'In cerca',
  Colloquiato = 'Colloquiato',
  Inserito = 'Inserito',
  NonIdoneo = 'Non idoneo',
}

export enum SeniorityLevel {
  Junior = 'Junior 0-2 anni',
  Mid = 'Mid 3-5 anni',
  Senior = 'Senior 5+ anni',
}

export enum EducationLevel {
  Media = 'Licenza Media',
  Diploma = 'Diploma di Maturità',
  LaureaTriennale = 'Laurea Triennale',
  LaureaMagistrale = 'Laurea Magistrale',
  MasterDottorato = 'Master / Dottorato',
}

export const createAndEditCandidateSchema = z.object({
  firstName: z.string().min(2, {
    message: 'Il nome deve essere di almeno 2 caratteri.',
  }),
  lastName: z.string().min(2, {
    message: 'Il cognome deve essere di almeno 2 caratteri.',
  }),
  email: z.string().email({
    message: 'Inserisci un indirizzo email valido.',
  }),
  phone: z.string().optional().nullable(),
  city: z.string().min(2, {
    message: 'La città deve essere di almeno 2 caratteri.',
  }),
  province: z.string().max(2, { message: 'La provincia deve essere di 2 lettere (es. MI).' }).optional().nullable(),
  role: z.string().min(2, {
    message: 'Il ruolo deve essere di almeno 2 caratteri.',
  }),
  seniority: z.nativeEnum(SeniorityLevel),
  education: z.nativeEnum(EducationLevel).optional().nullable(),
  sector: z.string().min(2, {
    message: 'Il settore deve essere di almeno 2 caratteri.',
  }),
  expectedSalary: z.coerce.number().optional().nullable(),
  skills: z.string().optional().nullable(),
  status: z.nativeEnum(CandidateStatus),
  cvUrl: z.string().optional().nullable(),
  notes: z.string().optional().nullable(),
});

export type CreateAndEditCandidateType = z.infer<typeof createAndEditCandidateSchema>;

// Schema condiviso dai form pubblici di candidatura (JobApplicationForm e
// SpontaneousApplicationForm) e allineato alle regole applicate lato server
// in applyToJobAction / applySpontaneousApplicationAction, così client e
// server validano gli stessi vincoli minimi.
export const jobApplicationSchema = z.object({
  firstName: z.string().trim().min(2, { message: 'Inserisci il tuo nome (almeno 2 caratteri).' }),
  lastName: z.string().trim().min(2, { message: 'Inserisci il tuo cognome (almeno 2 caratteri).' }),
  email: z.string().trim().email({ message: 'Inserisci un indirizzo email valido.' }),
  phone: z.string().trim().optional().or(z.literal('')),
  city: z.string().trim().min(2, { message: 'Inserisci la tua città.' }),
  appliedLocation: z.string().trim().optional().or(z.literal('')),
  cvUrl: z.string().min(1, { message: 'Carica il tuo CV per proseguire.' }),
  source: z.string().optional(),
  liability: z.literal(true, {
    errorMap: () => ({ message: 'Devi accettare questa condizione per proseguire.' }),
  }),
  confidentiality: z.literal(true, {
    errorMap: () => ({ message: 'Devi accettare questa condizione per proseguire.' }),
  }),
  privacy: z.literal(true, {
    errorMap: () => ({ message: 'Devi accettare questa condizione per proseguire.' }),
  }),
});

export type JobApplicationType = z.infer<typeof jobApplicationSchema>;

// Per gli annunci multi-sede (locationInputType 'select') il
// campo appliedLocation diventa obbligatorio: il vincolo dipende dall'annuncio
// quindi non può essere fisso nello schema base.
export function buildJobApplicationSchema(requireAppliedLocation: boolean) {
  return jobApplicationSchema.superRefine((data, ctx) => {
    if (requireAppliedLocation && !data.appliedLocation?.trim()) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: 'Indica per quale sede ti candidi.',
        path: ['appliedLocation'],
      });
    }
  });
}

export const spontaneousApplicationSchema = z.object({
  firstName: z.string().trim().min(2, { message: 'Inserisci il tuo nome (almeno 2 caratteri).' }),
  lastName: z.string().trim().min(2, { message: 'Inserisci il tuo cognome (almeno 2 caratteri).' }),
  email: z.string().trim().email({ message: 'Inserisci un indirizzo email valido.' }),
  phone: z.string().trim().optional().or(z.literal('')),
  city: z.string().trim().min(2, { message: 'Inserisci la tua città.' }),
  sector: z.string().trim().min(2, { message: 'Indica il settore di riferimento.' }),
  cvUrl: z.string().min(1, { message: 'Carica il tuo CV per proseguire.' }),
  privacyAccepted: z.literal(true, {
    errorMap: () => ({ message: 'Devi accettare il trattamento dei dati personali per inviare la candidatura.' }),
  }),
});

export type SpontaneousApplicationType = z.infer<typeof spontaneousApplicationSchema>;

export enum JobStatus {
  Aperto = 'Aperto',
  Chiuso = 'Chiuso',
  InCorso = 'In corso',
  Pending = 'Pending',
}

export enum JobMode {
  FullTime = 'Full-time',
  PartTime = 'Part-time',
  Freelance = 'Freelance',
}

export type JobType = {
  id: string;
  createdAt: Date;
  updatedAt: Date;
  userId: string;
  organizationId: string;
  title: string;
  company: string;
  companyLogoUrl?: string | null;
  imageUrl?: string | null;
  location: string;
  locationFormatted?: string | null;
  city?: string | null;
  province?: string | null;
  country?: string | null;
  description: string;
  requirements: string;
  responsibilities?: string | null;
  benefits?: string | null;
  sector: string;
  industry?: string | null;
  salary: number | null;
  salaryMin?: number | null;
  salaryMax?: number | null;
  salaryCurrency?: string | null;
  salaryInterval?: string | null;
  salaryText?: string | null;
  experienceLevel?: string | null;
  educationLevel?: string | null;
  remoteType?: string | null;
  applicationUrl?: string | null;
  externalSource?: string | null;
  utmSource?: string | null;
  utmMedium?: string | null;
  utmCampaign?: string | null;
  category?: string | null;
  postedAt?: Date | null;
  status: JobStatus;
  mode: JobMode;
  isActive: boolean;
  postToCareerPage: boolean;
  postToLinkedIn: boolean;
  postToIndeed: boolean;
  postToJooble: boolean;
};

// Campo lasciato vuoto: si salva vuoto (null), non 0 come farebbe la sola conversione a numero.
const optionalAmount = z.preprocess(
  (value) => (typeof value === 'string' && value.trim() === '' ? null : value),
  z.coerce.number().nullable().optional(),
);

const jobFieldsSchema = z.object({
  title: z.string().min(2, {
    message: 'Il titolo deve essere di almeno 2 caratteri.',
  }),
  company: z.string().min(2, {
    message: 'Il nome dell\'azienda deve essere di almeno 2 caratteri.',
  }),
  companyLogoUrl: z.string().url().optional().nullable(),
  imageUrl: z.string().url().optional().nullable(),
  location: z.string().min(2, {
    message: 'La località deve essere di almeno 2 caratteri.',
  }),
  description: z.string().min(10, {
    message: 'La descrizione deve essere di almeno 10 caratteri.',
  }),
  requirements: z.string().min(10, {
    message: 'I requisiti devono essere di almeno 10 caratteri.',
  }),
  salary: optionalAmount,
  salaryMin: optionalAmount,
  salaryMax: optionalAmount,
  salaryCurrency: z.string().optional().nullable(),
  salaryInterval: z.string().optional().nullable(),
  salaryText: z.string().optional().nullable(),
  locationFormatted: z.string().optional().nullable(),
  city: z.string().optional().nullable(),
  province: z.string().optional().nullable(),
  country: z.string().optional().nullable(),
  postalCode: z.string().optional().nullable(),
  responsibilities: z.string().min(10, {
    message: 'Le responsabilità devono essere di almeno 10 caratteri.',
  }),
  benefits: z.string().min(10, {
    message: 'I benefit devono essere di almeno 10 caratteri.',
  }),
  industry: z.string().optional().nullable(),
  experienceLevel: z.string().optional().nullable(),
  educationLevel: z.string().optional().nullable(),
  remoteType: z.string().optional().nullable(),
  applicationUrl: z.string().url().optional().nullable(),
  externalSource: z.string().optional().nullable(),
  utmSource: z.string().optional().nullable(),
  utmMedium: z.string().optional().nullable(),
  utmCampaign: z.string().optional().nullable(),
  category: z.string().optional().nullable(),
  status: z.nativeEnum(JobStatus),
  mode: z.nativeEnum(JobMode),
  sector: z.string().min(2, {
    message: 'Il settore deve essere di almeno 2 caratteri.',
  }),
  postToCareerPage: z.boolean().default(true),
  postToLinkedIn: z.boolean().default(false),
  postToIndeed: z.boolean().default(false),
  postToJooble: z.boolean().default(false),
  locationInputType: z.enum(['single', 'select']).optional(),
  locationOptions: z
    .array(z.string().trim())
    .transform((list) => Array.from(new Set(list.filter(Boolean))))
    .optional(),
});

type JobLocationFields = {
  status?: JobStatus;
  locationInputType?: 'single' | 'select';
  locationOptions?: string[];
};

// Un annuncio con più sedi deve avere l'elenco delle città, altrimenti il
// candidato non ha nulla da scegliere.
function checkJobLocations(data: JobLocationFields, ctx: z.RefinementCtx) {
  const count = data.locationOptions?.length ?? 0;
  const needsCities =
    data.locationInputType === 'select' ||
    (data.locationInputType === undefined && data.locationOptions !== undefined);
  if (needsCities && count < 2) {
    ctx.addIssue({
      code: z.ZodIssueCode.custom,
      message: 'Indica almeno due città.',
      path: ['locationOptions'],
    });
  }
}

// In modifica un annuncio non aperto sul sito (per esempio chiuso) si salva anche
// senza città: le si chiede solo se resta aperto o viene riaperto.
function checkEditedJobLocations(data: JobLocationFields, ctx: z.RefinementCtx) {
  const closedWithoutCities =
    data.status !== undefined && data.status !== JobStatus.Aperto && !data.locationOptions?.length;
  if (!closedWithoutCities) checkJobLocations(data, ctx);
}

export const createAndEditJobSchema = jobFieldsSchema.superRefine(checkJobLocations);
export const editJobSchema = jobFieldsSchema.superRefine(checkEditedJobLocations);
export const updateJobSchema = jobFieldsSchema.partial().superRefine(checkEditedJobLocations);

export type CreateAndEditJobType = z.infer<typeof createAndEditJobSchema>;
