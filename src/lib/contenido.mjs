// Datos del contenido que se necesitan fuera de Astro (astro.config.mjs no puede usar getCollection).
// Lee el frontmatter de los artículos directamente del disco.
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

/** Una etiqueta con menos artículos que esto se publica con noindex,follow y no va al sitemap (SEO-BLOG-06). */
export const ETIQUETA_MIN_ARTICULOS = 3;

/**
 * Fase IX (A1 #23, A11): ninguna etiqueta se indexa. Las etiquetas competían con las categorías de la tienda
 * («pre entreno» → /tag/pre-workout/ en lugar de /pre-entrenos/) y no aportan contenido propio.
 * Siguen respondiendo 200 con noindex,follow. Reversible poniendo true.
 */
export const ETIQUETAS_INDEXABLES = false;

const slugify = (s) => String(s).toLowerCase().replace(/\s+/g, '-');

function campo(fm, nombre) {
  const m = fm.match(new RegExp(`^${nombre}:\\s*"?([^"\\n]*)"?\\s*$`, 'm'));
  return m ? m[1].trim() : undefined;
}

/**
 * Artículos publicados (pubDate <= ahora) con sus fechas y su taxonomía.
 * @param {string} root raíz del proyecto
 */
export function leerArticulos(root) {
  const dir = join(root, 'src/content/blog');
  const categorias = JSON.parse(readFileSync(join(root, 'src/data/categories.json'), 'utf8'));
  const etiquetas = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));
  const ahora = new Date();
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const fm = readFileSync(join(dir, f), 'utf8').split(/^---\s*$/m)[1] || '';
      const pubDate = new Date(campo(fm, 'pubDate'));
      const updated = campo(fm, 'updatedDate');
      const categoria = campo(fm, 'category');
      const tagBlock = fm.match(/^tags:\s*\n((?:[ \t]+-[ \t]+.*\n?)*)/m)?.[1] || '';
      const tags = [...tagBlock.matchAll(/-[ \t]+"?([^"\n]+)"?/g)].map((m) => m[1].trim());
      return {
        slug: campo(fm, 'wpSlug'),
        noindex: /^noindex:\s*true\s*$/m.test(fm),
        pubDate,
        // Algunas fechas de WordPress tienen updatedDate anterior a pubDate: se usa la mayor.
        modificado: updated && new Date(updated) > pubDate ? new Date(updated) : pubDate,
        categoriaSlug: categorias.find((c) => c.name === categoria)?.slug || slugify(categoria),
        etiquetaSlugs: tags.map((t) => etiquetas.find((e) => e.name === t)?.slug || slugify(t)),
      };
    })
    .filter((a) => a.slug && a.pubDate <= ahora);
}

/**
 * Mapa ruta -> fecha de última modificación para el sitemap: el artículo usa updatedDate o pubDate;
 * las listas (inicio, categoría, etiqueta) usan la fecha más reciente de sus artículos.
 * También devuelve las rutas de etiquetas que no se indexan y la fecha más reciente (lastmod del índice).
 */
export function datosSitemap(root) {
  const articulos = leerArticulos(root);
  const lastmod = new Map();
  const conteoEtiquetas = new Map();
  const max = (ruta, fecha) => {
    const prev = lastmod.get(ruta);
    if (!prev || fecha > prev) lastmod.set(ruta, fecha);
  };
  for (const a of articulos) {
    max('/', a.modificado);
    max(`/${a.slug}/`, a.modificado);
    max(`/category/${a.categoriaSlug}/`, a.modificado);
    for (const t of new Set(a.etiquetaSlugs)) {
      max(`/tag/${t}/`, a.modificado);
      conteoEtiquetas.set(t, (conteoEtiquetas.get(t) || 0) + 1);
    }
  }
  const etiquetasNoIndexables = new Set(
    [...conteoEtiquetas].filter(([, n]) => !ETIQUETAS_INDEXABLES || n < ETIQUETA_MIN_ARTICULOS).map(([t]) => `/tag/${t}/`),
  );
  // Artículos marcados noindex (F7 B2): fuera del sitemap.
  const articulosNoIndexables = new Set(articulos.filter((a) => a.noindex).map((a) => `/${a.slug}/`));
  return { lastmod, etiquetasNoIndexables, articulosNoIndexables, ultimaModificacion: lastmod.get('/') };
}
