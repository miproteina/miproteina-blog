import { type CollectionEntry, getCollection } from 'astro:content';
import categoriesData from '../data/categories.json';
import tagsData from '../data/tags.json';
import { CDN_URL, SITE_URL } from '../consts';
import { ETIQUETA_MIN_ARTICULOS, ETIQUETAS_INDEXABLES, esPublicable } from './contenido.mjs';
import { recortar } from './titulos';

export type Post = CollectionEntry<'blog'>;

const slugify = (s: string) => String(s).toLowerCase().replace(/\s+/g, '-');

export const slugCategoria = (nombre: string) =>
  categoriesData.find((c) => c.name === nombre)?.slug || slugify(nombre);

export const slugEtiqueta = (nombre: string) =>
  tagsData.find((t) => t.name === nombre)?.slug || slugify(nombre);

/**
 * Marca de dato pendiente en los borradores (fase IX, A11). Un artículo publicado que la contenga
 * hace fallar el build: así un borrador fusionado o programado no sale con datos sin comprobar.
 * Se busca en el texto fuente (body), también dentro de tablas y comentarios.
 */
export const MARCA_PENDIENTE = 'POR CONFIRMAR';

/**
 * Artículos que publica este build, del más reciente al más antiguo: estado «aprobado» o «publicado» y
 * pubDate <= ahora (esPublicable, la misma regla que usan el sitemap y validar-build). Incluye los noindex,
 * que conservan su URL con noindex,follow; para listados, relacionados y feeds usar articulosVisibles().
 */
export async function articulosPublicados(): Promise<Post[]> {
  const ahora = new Date();
  const publicados = (await getCollection('blog')).filter((p) => esPublicable(p.data.estado, p.data.pubDate, ahora));
  const pendientes = publicados.filter((p) => p.body?.includes(MARCA_PENDIENTE)).map((p) => p.data.wpSlug);
  // PERMITIR_PENDIENTES=1 solo para revisar borradores en local; el build de CI y de despliegue no lo define.
  const permitir = (globalThis as { process?: { env?: Record<string, string | undefined> } }).process?.env
    ?.PERMITIR_PENDIENTES === '1';
  if (pendientes.length && !permitir) {
    throw new Error(`Artículos publicados con «${MARCA_PENDIENTE}»: ${pendientes.join(', ')}. Completa los datos, mueve pubDate al futuro o pasa el estado a «en-revision».`);
  }
  return publicados.sort((a, b) => b.data.pubDate.valueOf() - a.data.pubDate.valueOf());
}

/**
 * Artículos que se muestran y se enlazan desde las plantillas (portada, categorías, etiquetas, relacionados,
 * RSS y posts.json): los publicados sin noindex. Un artículo noindex conserva su URL pero ninguna página lo enlaza
 * (E3, 13-dic: los 11 noindex salían en la portada, en 8 categorías y en los relacionados de 14 artículos).
 */
export const articulosVisibles = (posts: Post[]): Post[] => posts.filter((p) => !p.data.noindex);

export interface Grupo {
  slug: string;
  nombre: string;
  posts: Post[];
}

/**
 * Agrupa por slug, no por nombre: dos nombres pueden compartir slug (p. ej. «Suplementos» y «Proteinas»
 * en /category/proteinas/), y antes Astro descartaba una de las dos páginas con sus artículos.
 * El nombre visible es el de src/data si existe; si no, el primero encontrado.
 */
function agrupar(
  posts: Post[],
  nombres: (p: Post) => string[],
  slugDe: (n: string) => string,
  datos: { name: string; slug: string }[],
): Grupo[] {
  const grupos = new Map<string, Grupo>();
  for (const p of posts) {
    for (const nombre of new Set(nombres(p))) {
      const slug = slugDe(nombre);
      const g = grupos.get(slug) ?? { slug, nombre, posts: [] };
      if (datos.some((d) => d.name === nombre && d.slug === slug)) g.nombre = nombre;
      if (!g.posts.includes(p)) g.posts.push(p);
      grupos.set(slug, g);
    }
  }
  return [...grupos.values()];
}

export const agruparCategorias = (posts: Post[]) =>
  agrupar(posts, (p) => [p.data.category], slugCategoria, categoriesData);

export const agruparEtiquetas = (posts: Post[]) =>
  agrupar(posts, (p) => p.data.tags, slugEtiqueta, tagsData);

/**
 * Etiquetas: noindex,follow si no se indexan etiquetas (Fase IX) o si tienen pocos artículos visibles (SEO-BLOG-06).
 * Categorías: noindex,follow si no tienen ningún artículo visible (E3). El sitemap usa la misma regla (contenido.mjs).
 */
export const etiquetaIndexable = (g: Grupo) =>
  ETIQUETAS_INDEXABLES && articulosVisibles(g.posts).length >= ETIQUETA_MIN_ARTICULOS;
export const categoriaIndexable = (g: Grupo) => articulosVisibles(g.posts).length > 0;

/**
 * Artículos relacionados con la taxonomía real: +3 por compartir categoría, +1 por cada etiqueta
 * compartida. Desempata el más reciente. Solo entran artículos con al menos una coincidencia.
 */
export function relacionados(post: Post, posts: Post[], n = 3): Post[] {
  const cat = slugCategoria(post.data.category);
  const tags = new Set(post.data.tags.map(slugEtiqueta));
  return posts
    .filter((p) => p.id !== post.id)
    .map((p) => {
      let score = slugCategoria(p.data.category) === cat ? 3 : 0;
      for (const t of new Set(p.data.tags.map(slugEtiqueta))) if (tags.has(t)) score += 1;
      return { p, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score || b.p.data.pubDate.valueOf() - a.p.data.pubDate.valueOf())
    .slice(0, n)
    .map((x) => x.p);
}

/** URL absoluta de la imagen principal de un artículo. */
export function urlImagen(image: string): string {
  if (image.startsWith('http')) return image;
  if (image.startsWith('/blog/infographics/')) return `${SITE_URL}${image}`;
  return `${CDN_URL}${image}`;
}

/** Texto plano del cuerpo (HTML o Markdown) para derivar una descripción. */
function textoPlano(body: string): string {
  return body
    .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<[^>]+>/g, ' ')
    .replace(/!\[[^\]]*\]\([^)]*\)/g, ' ')
    .replace(/\[([^\]]*)\]\([^)]*\)/g, '$1')
    .replace(/^#+\s.*$/gm, ' ')
    .replace(/[*_`>#|]/g, ' ')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&#8230;|&hellip;/g, '…')
    .replace(/&#[0-9]+;|&[a-z]+;/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * Meta description de un artículo. La de WordPress viene a veces cortada («pot.......»);
 * en ese caso se toma el inicio del propio artículo. No cambia el texto publicado.
 */
export function descripcionArticulo(post: Post): string {
  const d = post.data.description.trim();
  const cortada = /(\.{2,}|…|\[&hellip;\]|\[…\])$/.test(d);
  if (d && !cortada) return d;
  const cuerpo = textoPlano(post.body ?? '');
  return recortar(cuerpo || d.replace(/(\.{2,}|…)$/, ''));
}
