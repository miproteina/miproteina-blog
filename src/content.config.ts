import { defineCollection, z } from 'astro:content';
import { glob } from 'astro/loaders';
import { ESTADOS } from './lib/contenido.mjs';

/**
 * Estado editorial obligatorio (ver ESTADOS en src/lib/contenido.mjs). Solo «aprobado» y «publicado» se publican,
 * y solo cuando pubDate <= hora del build. Un borrador con fecha pasada no llega a dist/.
 */
const estado = z.enum(ESTADOS as [string, ...string[]]);

/** Un precio escrito a mano (PR #5: nada de precios fijos en el blog; el precio vive en la ficha de la tienda). */
const PRECIO = /\$\s?\d|\bCOP\b|\b\d{1,3}(?:\.\d{3})+\b/i;
const textoSinPrecio = z
  .string()
  .min(1)
  .refine((t) => !PRECIO.test(t), 'sin precios escritos (PR #5); el precio vive en la ficha de la tienda');

const blog = defineCollection({
  loader: glob({ base: './src/content/blog', pattern: '**/*.md' }),
  schema: z.object({
    title: z.string(),
    description: z.string(),
    pubDate: z.coerce.date(),
    estado,
    updatedDate: z.coerce.date().optional(),
    heroImage: z.string().optional(),
    /** Texto alternativo de la portada. Si falta, se usa el título (como hasta ahora). */
    heroAlt: z.string().min(1).optional(),
    category: z.string(),
    tags: z.array(z.string()).default([]),
    author: z.string().default('Miproteina'),
    wpSlug: z.string(),
    wpId: z.number().optional(),
    // Afirmaciones de salud graves pendientes de revisión (F7 B2): la URL sigue respondiendo con noindex,follow
    // y el artículo sale del sitemap, del RSS y del listado de la tienda. Reversible quitando el campo.
    noindex: z.boolean().default(false),

    // ── Bloques opcionales del artículo (src/components/articulo/). Ninguno es obligatorio. ──
    /** Caja «En corto» al inicio: de 2 a 5 puntos que se entiendan solos (principio 1 de E1). */
    enCorto: z.array(textoSinPrecio).min(2).max(5).optional(),
    /** Índice navegable. Por defecto sale si el cuerpo tiene 4 o más H2 en Markdown; false lo oculta, true lo fuerza. */
    indice: z.boolean().optional(),
    /**
     * Fichas o categorías de la tienda relacionadas, al final del artículo, sin precios.
     * `ruta`: ruta de la tienda con barras, p. ej. /creatinas/ o /optimun-nutrition/100-whey-gold-standard/.
     * Si falta, se usa el enlace de categoría de src/data/enlaces-tienda.json como hasta ahora.
     */
    productos: z
      .array(
        z.object({
          nombre: textoSinPrecio,
          ruta: z.string().regex(/^\/[a-z0-9\-\/]*\/$/, 'ruta de la tienda con barra inicial y final, sin dominio ni consulta'),
          nota: textoSinPrecio.optional(),
        }),
      )
      .min(1)
      .max(4)
      .optional(),
    /** Fuentes consultadas, al final y como `citation` en el JSON-LD (principio 6 de E1). */
    fuentes: z
      .array(
        z.object({
          titulo: z.string().min(1),
          url: z.string().url().startsWith('https://'),
          editor: z.string().optional(),
          consultado: z.coerce.date().optional(),
        }),
      )
      .min(1)
      .optional(),
  }),
});

export const collections = { blog };
