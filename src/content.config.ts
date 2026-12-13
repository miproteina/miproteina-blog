import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { ESTADOS } from './lib/contenido.mjs';

/**
 * Estado editorial obligatorio (ver ESTADOS en src/lib/contenido.mjs). Solo «aprobado» y «publicado» se publican,
 * y solo cuando pubDate <= hora del build. Un borrador con fecha pasada no llega a dist/.
 */
const estado = z.enum(ESTADOS as [string, ...string[]]);

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    estado,
    updatedDate: z.coerce.date().optional(),
    heroImage: z.string().optional(),
    category: z.string(),
    tags: z.array(z.string()).default([]),
    author: z.string().default('Miproteina'),
    wpSlug: z.string(),
    wpId: z.number().optional(),
    // Afirmaciones de salud graves pendientes de revisión (F7 B2): la URL sigue respondiendo con noindex,follow
    // y el artículo sale del sitemap, del RSS y del listado de la tienda. Reversible quitando el campo.
    noindex: z.boolean().default(false),
  }),
});

export const collections = { blog };
