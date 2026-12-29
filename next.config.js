const incorpora = require('./utils/incorpora.json');
const { appSections } = require('./utils/appSections');

/** @type {import('next').NextConfig} */
const nextConfig = {
    typescript: {
        ignoreBuildErrors: true,
    },
    eslint: {
        ignoreDuringBuilds: true,
    },
    // Sezioni esistenti, per il middleware (utils/appRoutes.ts).
    env: { APP_SECTIONS: JSON.stringify(appSections(__dirname)) },
    experimental: {
        serverComponentsExternalPackages: ['pdf-parse', 'pdfjs-dist'],
    },
    // Solo il modulo incorporabile: chi può metterlo in un iframe e niente indicizzazione.
    // Non aggiungere X-Frame-Options a questo percorso: bloccherebbe l'iframe.
    async headers() {
        return [
            {
                source: incorpora.percorsoCandidatura,
                headers: [
                    { key: 'Content-Security-Policy', value: `frame-ancestors ${incorpora.originiConsentite.join(' ')}` },
                    { key: 'X-Robots-Tag', value: 'noindex, nofollow' },
                ],
            },
        ];
    },
    // Vecchi URL in inglese -> nuovi URL in italiano (segnalibri e link già condivisi).
    async redirects() {
        const map = {
            'add-candidate': 'nuovo-candidato', jobs: 'archivio',
            positions: 'posizioni', pipeline: 'selezione', stats: 'statistiche',
            calendar: 'calendario', attendance: 'presenze', documents: 'documenti',
            employees: 'dipendenti', onboarding: 'inserimento', performance: 'valutazioni',
            admin: 'amministrazione', invite: 'invito',
        };
        return [
            // Elenco offerte non esiste come pagina: solo le singole offerte (/offerte-di-lavoro/<slug>).
            { source: '/offerte-di-lavoro', destination: '/', permanent: true },
            // Nome usato solo per breve tempo: il cruscotto resta /dashboard.
            { source: '/cruscotto', destination: '/dashboard', permanent: true },
            { source: '/cruscotto/:path*', destination: '/dashboard/:path*', permanent: true },
            { source: '/positions/new', destination: '/posizioni/nuova', permanent: true },
            { source: '/positions/:id/edit', destination: '/posizioni/:id/modifica', permanent: true },
            { source: '/jobs/:id/edit', destination: '/archivio/:id/modifica', permanent: true },
            ...Object.entries(map).flatMap(([from, to]) => [
                { source: `/${from}`, destination: `/${to}`, permanent: true },
                { source: `/${from}/:path*`, destination: `/${to}/:path*`, permanent: true },
            ]),
        ];
    },
    images: {
        remotePatterns: [
            {
                protocol: 'https',
                hostname: '**.supabase.co',
            },
        ],
    },
}

module.exports = nextConfig
