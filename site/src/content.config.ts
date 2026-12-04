import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';

const blog = defineCollection({
  loader: glob({ pattern: '**/*.md', base: './src/collections/blog' }),
  schema: z.object({
    title: z.string(),
    slug: z.string(),
    description: z.string(),
    date: z.coerce.date(),
    updated: z.coerce.date().optional(),
    author: z.string().default('Tim Valley Cityview'),
    legacyUrl: z.string().optional(),
    wpId: z.number().optional(),
    status: z.enum(['publish', 'review', 'draft']).default('publish'),
    // Set from ../audit/posts.json (Fase 10 gate): duplicate-topic posts
    // 301 to their canonical post instead of rendering.
    redirectTo: z.string().optional(),
    // URL kanonik alternatif (tanpa garis miring di akhir). Dipakai untuk
    // menggabungkan artikel yang isinya nyaris sama (mis. artikel BPHTB
    // tahun lama vs tahun terbaru) supaya sinyal tidak tersebar ke dua URL.
    canonical: z.string().optional(),
    cover: z.string().optional(),
    // Image SEO (port sbdental): alt unik "judul — caption aset". Wajib ada di
    // schema — key di luar zod di-strip diam-diam (lihat catatan related).
    imageAlt: z.string().optional(),
    tags: z.array(z.string()).default([]),
    // Ditulis oleh seo/mesh-build.mjs (internal-link mesh, resiprokal). Schema
    // harus menyebutkannya: key yang tidak ada di zod di-strip diam-diam, jadi
    // mesh hasil generate tidak akan pernah sampai ke halaman tanpa baris ini.
    related: z.array(z.string()).max(3).default([]),
  }),
});

export const collections = { blog };
