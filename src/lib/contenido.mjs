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

/**
 * Estado editorial de un artículo (campo obligatorio `estado` del frontmatter):
 * - borrador: en redacción. No se publica aunque su pubDate haya pasado.
 * - en-revision: esperando la revisión del propietario o del asesor. No se publica.
 * - aprobado: aprobado por el propietario; se publica en cuanto pubDate <= hora del build (programado si es futura).
 * - publicado: ya publicado (o publicado y actualizado). Se publica si pubDate <= hora del build.
 * - retirado: fuera del sitio. No se genera su página: añadir un 301 en public/_redirects (si no, da 404).
 * Solo «aprobado» y «publicado» llegan a dist/ (páginas, sitemap, RSS, posts.json, categorías y etiquetas).
 */
export const ESTADOS = ['borrador', 'en-revision', 'aprobado', 'publicado', 'retirado'];
export const ESTADOS_PUBLICABLES = new Set(['aprobado', 'publicado']);

/** true si el artículo se publica en un build hecho en `ahora`: estado publicable y pubDate vencida. */
export const esPublicable = (estado, pubDate, ahora = new Date()) =>
  ESTADOS_PUBLICABLES.has(estado) && pubDate instanceof Date && !Number.isNaN(pubDate.valueOf()) && pubDate <= ahora;

function campo(fm, nombre) {
  const m = fm.match(new RegExp(`^${nombre}:\\s*"?([^"\\n]*)"?\\s*$`, 'm'));
  return m ? m[1].trim() : undefined;
}

/**
 * Todos los artículos de src/content/blog con su estado, sus fechas y su taxonomía, se publiquen o no.
 * `publicable` dice si el build de `ahora` los publica (ver esPublicable).
 * @param {string} root raíz del proyecto
 * @param {Date} [ahora]
 */
export function leerTodos(root, ahora = new Date()) {
  const dir = join(root, 'src/content/blog');
  const categorias = JSON.parse(readFileSync(join(root, 'src/data/categories.json'), 'utf8'));
  const etiquetas = JSON.parse(readFileSync(join(root, 'src/data/tags.json'), 'utf8'));
  return readdirSync(dir)
    .filter((f) => f.endsWith('.md'))
    .map((f) => {
      const fm = readFileSync(join(dir, f), 'utf8').split(/^---\s*$/m)[1] || '';
      const pubDate = new Date(campo(fm, 'pubDate'));
      const updated = campo(fm, 'updatedDate');
      const categoria = campo(fm, 'category');
      const tagBlock = fm.match(/^tags:\s*\n((?:[ \t]+-[ \t]+.*\n?)*)/m)?.[1] || '';
      const tags = [...tagBlock.matchAll(/-[ \t]+"?([^"\n]+)"?/g)].map((m) => m[1].trim());
      const estado = campo(fm, 'estado');
      return {
        archivo: f,
        slug: campo(fm, 'wpSlug'),
        estado,
        publicable: esPublicable(estado, pubDate, ahora),
        noindex: /^noindex:\s*true\s*$/m.test(fm),
        pubDate,
        // Algunas fechas de WordPress tienen updatedDate anterior a pubDate: se usa la mayor.
        modificado: updated && new Date(updated) > pubDate ? new Date(updated) : pubDate,
        categoriaSlug: categorias.find((c) => c.name === categoria)?.slug || slugify(categoria),
        etiquetaSlugs: tags.map((t) => etiquetas.find((e) => e.name === t)?.slug || slugify(t)),
      };
    });
}

/**
 * Artículos que publica el build (estado aprobado o publicado y pubDate <= ahora).
 * @param {string} root raíz del proyecto
 */
export function leerArticulos(root) {
  return leerTodos(root).filter((a) => a.slug && a.publicable);
}

/**
 * Mapa ruta -> fecha de última modificación para el sitemap: el artículo usa updatedDate o pubDate;
 * las listas (inicio, categoría, etiqueta) usan la fecha más reciente de los artículos que muestran (los indexables).
 * También devuelve las rutas que no se indexan (y salen del sitemap) y la fecha más reciente (lastmod del índice):
 * - artículos con noindex en el frontmatter (F7 B2);
 * - etiquetas: todas mientras ETIQUETAS_INDEXABLES sea false, o las de menos de ETIQUETA_MIN_ARTICULOS (SEO-BLOG-06);
 * - categorías sin ningún artículo indexable (E3, 13-dic: /category/precursores/, /diabeticos/, /ganar-masa-muscular/).
 *   Siguen respondiendo 200 con noindex,follow y sin enlazar a los artículos noindex.
 * La regla de las páginas está en src/lib/taxonomia.ts (listaIndexable); las dos deben coincidir.
 */
export function datosSitemap(root) {
  const articulos = leerArticulos(root);
  const lastmod = new Map();
  const conteoEtiquetas = new Map();
  const categorias = new Set();
  const etiquetas = new Set();
  const max = (ruta, fecha) => {
    const prev = lastmod.get(ruta);
    if (!prev || fecha > prev) lastmod.set(ruta, fecha);
  };
  for (const a of articulos) {
    max(`/${a.slug}/`, a.modificado);
    categorias.add(`/category/${a.categoriaSlug}/`);
    for (const t of a.etiquetaSlugs) etiquetas.add(t);
    if (a.noindex) continue;
    max('/', a.modificado);
    max(`/category/${a.categoriaSlug}/`, a.modificado);
    for (const t of new Set(a.etiquetaSlugs)) {
      max(`/tag/${t}/`, a.modificado);
      conteoEtiquetas.set(t, (conteoEtiquetas.get(t) || 0) + 1);
    }
  }
  const etiquetasNoIndexables = new Set(
    [...etiquetas]
      .filter((t) => !ETIQUETAS_INDEXABLES || (conteoEtiquetas.get(t) || 0) < ETIQUETA_MIN_ARTICULOS)
      .map((t) => `/tag/${t}/`),
  );
  const articulosNoIndexables = new Set(articulos.filter((a) => a.noindex).map((a) => `/${a.slug}/`));
  const categoriasNoIndexables = new Set([...categorias].filter((r) => !lastmod.has(r)));
  return { lastmod, etiquetasNoIndexables, articulosNoIndexables, categoriasNoIndexables, ultimaModificacion: lastmod.get('/') };
}
