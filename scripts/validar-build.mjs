#!/usr/bin/env node
/**
 * Valida el HTML generado en dist/ (ejecutar después de `npm run build`).
 *
 * Comprueba por página: un canonical absoluto igual a la URL de la página, un solo H1, <title> y
 * meta description, og:image absoluta, JSON-LD que se puede parsear (BlogPosting completo en
 * artículos, BreadcrumbList) y que no hay tipos inventados (FAQPage, Review, AggregateRating).
 * Comprueba el sitemap (índice, lastmod, URLs existentes e indexables) y que los enlaces internos
 * y los enlaces a la tienda existen. Con --tienda-dist valida también los destinos de la tienda.
 * Estado editorial: todo artículo tiene un `estado` válido y ninguno que no sea publicable (estado distinto de
 * aprobado/publicado o pubDate futura) aparece en dist/: ni su página, ni en el sitemap, el RSS, posts.json o un enlace.
 * Noindex: ninguna página indexable enlaza (fuera del cuerpo del artículo) a una página noindex.
 *
 * Uso: node scripts/validar-build.mjs [--tienda-dist ../tienda/dist] [--json salida.json]
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import { ESTADOS, leerTodos } from '../src/lib/contenido.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE = 'https://blog.miproteina.com.co';
const STORE = 'https://miproteina.com.co';
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const tiendaDist = opt('--tienda-dist');
// La hora del build: los programados se comprueban contra ella (FECHA_BUILD=ISO para validar un dist simulado).
const ahoraBuild = process.env.FECHA_BUILD ? new Date(process.env.FECHA_BUILD) : new Date();

const errores = [];
const avisos = [];
const err = (pagina, msg) => errores.push(`${pagina}: ${msg}`);

function html(dir) {
  const out = [];
  for (const e of readdirSync(dir)) {
    const p = join(dir, e);
    if (statSync(p).isDirectory()) out.push(...html(p));
    else if (e.endsWith('.html')) out.push(p);
  }
  return out;
}

const redirects = new Set(
  readFileSync(join(DIST, '_redirects'), 'utf8')
    .split('\n')
    .filter((l) => l.trim() && !l.startsWith('#'))
    .map((l) => l.split(/\s+/)[0]),
);
const existeEnDist = (path) => {
  const p = decodeURIComponent(path.split(/[?#]/)[0]);
  if (redirects.has(p)) return true;
  const f = join(DIST, p);
  return (existsSync(f) && statSync(f).isFile()) || existsSync(join(f, 'index.html'));
};
const attr = (tag, name) => tag.match(new RegExp(`${name}="([^"]*)"`))?.[1];
const metas = (doc, key, value) =>
  [...doc.matchAll(/<meta\b[^>]*>/g)].map((m) => m[0]).filter((t) => attr(t, key) === value).map((t) => attr(t, 'content'));

const paginas = html(DIST).filter((f) => !f.endsWith('404.html'));
const titulos = new Map();
const descripciones = new Map();
const noindex = new Set();
const enlacesTienda = new Map();
const tipos = {};
const enlacesInternos = [];
let articulos = 0;

for (const f of paginas) {
  const doc = readFileSync(f, 'utf8');
  const rel = '/' + relative(DIST, f).replace(/index\.html$/, '');
  const urlPagina = SITE + rel;

  if (/<meta[^>]+http-equiv="refresh"/i.test(doc)) err(rel, 'página con meta refresh');

  const canonicals = [...doc.matchAll(/<link[^>]+rel="canonical"[^>]*>/g)].map((m) => attr(m[0], 'href'));
  if (canonicals.length !== 1) err(rel, `canonical: ${canonicals.length}`);
  else if (canonicals[0] !== urlPagina) err(rel, `canonical ${canonicals[0]} ≠ ${urlPagina}`);

  const h1 = (doc.match(/<h1\b/g) || []).length;
  if (h1 !== 1) err(rel, `H1: ${h1}`);

  const title = doc.match(/<title>([^<]*)<\/title>/)?.[1]?.trim();
  if (!title) err(rel, 'sin <title>');
  const desc = metas(doc, 'name', 'description')[0];
  if (!desc) err(rel, 'sin meta description');
  const robots = metas(doc, 'name', 'robots')[0] ?? '';
  if (/noindex/.test(robots)) noindex.add(urlPagina);
  else {
    titulos.set(title, [...(titulos.get(title) || []), rel]);
    descripciones.set(desc, [...(descripciones.get(desc) || []), rel]);
  }

  const og = metas(doc, 'property', 'og:image')[0];
  if (!og || !/^https:\/\//.test(og)) err(rel, `og:image no absoluta: ${og}`);
  if (metas(doc, 'property', 'og:url')[0] !== urlPagina) err(rel, 'og:url distinta del canonical');
  if (!metas(doc, 'name', 'twitter:image')[0]) err(rel, 'sin twitter:image');

  // JSON-LD
  const bloques = [...doc.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)].map((m) => m[1]);
  if (!bloques.length) err(rel, 'sin JSON-LD');
  const nodos = [];
  for (const b of bloques) {
    try {
      const j = JSON.parse(b);
      nodos.push(...(j['@graph'] || [j]));
    } catch (e) {
      err(rel, `JSON-LD no parsea: ${e.message}`);
    }
  }
  for (const n of nodos) tipos[n['@type']] = (tipos[n['@type']] || 0) + 1;
  for (const prohibido of ['FAQPage', 'Review', 'AggregateRating', 'Product', 'HowTo']) {
    if (nodos.some((n) => n['@type'] === prohibido) || bloques.some((b) => b.includes(`"${prohibido}"`))) err(rel, `JSON-LD con ${prohibido}`);
  }
  if (!nodos.some((n) => n['@type'] === 'BreadcrumbList')) err(rel, 'sin BreadcrumbList');
  const bp = nodos.find((n) => n['@type'] === 'BlogPosting');
  if (metas(doc, 'property', 'og:type')[0] === 'article') {
    articulos++;
    if (!bp) err(rel, 'artículo sin BlogPosting');
    else {
      for (const k of ['headline', 'datePublished', 'dateModified', 'author', 'publisher', 'image', 'mainEntityOfPage']) {
        if (!bp[k]) err(rel, `BlogPosting sin ${k}`);
      }
      if (bp.mainEntityOfPage?.['@id'] !== urlPagina) err(rel, 'mainEntityOfPage ≠ canonical');
      if (Number.isNaN(Date.parse(bp.datePublished)) || Number.isNaN(Date.parse(bp.dateModified))) err(rel, 'fechas inválidas');
      if (Date.parse(bp.dateModified) < Date.parse(bp.datePublished)) err(rel, 'dateModified < datePublished');
      if (bp.headline !== doc.match(/<h1[^>]*>([^<]*)<\/h1>/)?.[1]?.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")) {
        avisos.push(`${rel}: headline distinto del H1 (revisar entidades HTML)`);
      }
    }
    const org = nodos.find((n) => n['@type'] === 'Organization');
    if (!org?.logo?.url) err(rel, 'Organization sin logo');
  }

  // Enlaces. El cuerpo del artículo va entre las marcas data-cuerpo de BlogPost.astro: lo que enlaza el texto
  // es contenido (aviso); lo que enlaza la plantilla (portada, listados, relacionados) es error si apunta a un noindex.
  const ini = doc.indexOf('data-cuerpo="inicio"');
  const fin = doc.indexOf('data-cuerpo="fin"');
  const internos = { pagina: rel, indexable: !/noindex/.test(robots), plantilla: new Set(), cuerpo: new Set() };
  enlacesInternos.push(internos);
  for (const m of doc.matchAll(/<a\b[^>]*\bhref="([^"]+)"/g)) {
    const href = m[1].replace(/&amp;/g, '&');
    if (href.startsWith('#') || href.startsWith('mailto:') || href.startsWith('tel:')) continue;
    let u;
    try {
      u = new URL(href, urlPagina);
    } catch {
      err(rel, `href inválido ${href}`);
      continue;
    }
    if (u.origin === SITE) {
      if (!existeEnDist(u.pathname)) err(rel, `enlace interno roto ${href}`);
      const enCuerpo = ini >= 0 && fin > ini && m.index > ini && m.index < fin;
      (enCuerpo ? internos.cuerpo : internos.plantilla).add(decodeURIComponent(u.pathname));
    } else if (u.hostname.replace(/^www\./, '') === 'miproteina.com.co') {
      enlacesTienda.set(u.href, [...(enlacesTienda.get(u.href) || []), rel]);
    }
  }
  for (const m of doc.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const u = new URL(m[1], urlPagina);
    if (u.origin === SITE && !existeEnDist(u.pathname)) err(rel, `imagen interna rota ${m[1]}`);
  }
  if (/\{rel=/.test(doc.replace(/<script[\s\S]*?<\/script>/g, ''))) err(rel, 'texto «{rel=…}» visible');
  // Índice del artículo: cada enlace apunta a un id que existe en la página.
  const indice = doc.match(/<nav class="indice"[\s\S]*?<\/nav>/)?.[0] ?? '';
  for (const [, ancla] of indice.matchAll(/href="#([^"]+)"/g)) {
    const id = ancla.replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'");
    if (!doc.includes(`id="${ancla}"`) && !doc.includes(`id="${id}"`)) err(rel, `índice: no existe el ancla #${id}`);
  }
}

// Sitemap
const indice = readFileSync(join(DIST, 'sitemap-index.xml'), 'utf8');
const sitemaps = [...indice.matchAll(/<sitemap><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)];
if (!sitemaps.length) err('sitemap-index.xml', 'vacío');
let urlsSitemap = 0;
const enSitemap = new Set();
for (const [, loc, lm] of sitemaps) {
  if (!lm || Number.isNaN(Date.parse(lm))) err('sitemap-index.xml', `sin lastmod válido para ${loc}`);
  const archivo = join(DIST, new URL(loc).pathname);
  if (!existsSync(archivo)) {
    err('sitemap-index.xml', `${loc} no existe`);
    continue;
  }
  for (const [, u, l] of readFileSync(archivo, 'utf8').matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) {
    urlsSitemap++;
    enSitemap.add(u);
    const p = new URL(u).pathname;
    if (!existeEnDist(p)) err('sitemap', `${u} no existe en dist`);
    if (noindex.has(u)) err('sitemap', `${u} es noindex`);
    if (!l || Number.isNaN(Date.parse(l))) err('sitemap', `${u} sin lastmod válido`);
  }
}
const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${SITE}/sitemap-index.xml`)) err('robots.txt', 'no declara sitemap-index.xml');
if (existsSync(join(DIST, 'sitemap.xml'))) err('dist', 'sitemap.xml existe como archivo (debe ser 301 en _redirects)');

// Noindex: ninguna página indexable lo enlaza desde la plantilla (E3, 13-dic).
const rutasNoindex = new Set([...noindex].map((u) => new URL(u).pathname));
let enlacesANoindex = 0;
for (const { pagina, indexable, plantilla, cuerpo } of enlacesInternos) {
  if (!indexable) continue;
  for (const p of plantilla) if (rutasNoindex.has(p)) (enlacesANoindex++, err(pagina, `enlaza a la página noindex ${p} desde la plantilla`));
  for (const p of cuerpo) if (rutasNoindex.has(p)) avisos.push(`${pagina}: el texto del artículo enlaza a la página noindex ${p}`);
}

// Estado editorial: solo los artículos publicables (estado aprobado/publicado y pubDate <= hora del build) llegan a dist/.
const rss = existsSync(join(DIST, 'rss.xml')) ? readFileSync(join(DIST, 'rss.xml'), 'utf8') : '';
const postsJson = existsSync(join(DIST, 'api/posts.json')) ? readFileSync(join(DIST, 'api/posts.json'), 'utf8') : '';
const enlazadas = new Set(enlacesInternos.flatMap((e) => [...e.plantilla, ...e.cuerpo]));
const estados = {};
let noPublicables = 0;
for (const a of leerTodos(ROOT, ahoraBuild)) {
  const donde = `src/content/blog/${a.archivo}`;
  estados[a.estado ?? '(sin estado)'] = (estados[a.estado ?? '(sin estado)'] || 0) + 1;
  if (!ESTADOS.includes(a.estado)) err(donde, `estado «${a.estado ?? ''}» no válido (${ESTADOS.join(' | ')})`);
  if (!a.slug) {
    err(donde, 'sin wpSlug');
    continue;
  }
  const ruta = `/${a.slug}/`;
  const url = SITE + ruta;
  const pagina = join(DIST, a.slug, 'index.html');
  if (a.publicable) {
    if (!existsSync(pagina)) err(donde, `es publicable (${a.estado}) y no está en dist (${ruta})`);
    continue;
  }
  noPublicables++;
  if (a.estado === 'publicado' && a.pubDate > ahoraBuild) avisos.push(`${donde}: estado «publicado» con pubDate futura (usar «aprobado» para programar)`);
  if (a.estado === 'retirado' && !redirects.has(ruta)) avisos.push(`${donde}: retirado sin 301 en public/_redirects (${ruta} dará 404)`);
  const motivo = `no publicable (estado ${a.estado}, pubDate ${a.pubDate.toISOString()})`;
  if (existsSync(pagina)) err(donde, `${motivo} y su página está en dist (${ruta})`);
  if (enSitemap.has(url)) err(donde, `${motivo} y está en el sitemap`);
  if (rss.includes(url)) err(donde, `${motivo} y está en rss.xml`);
  if (postsJson.includes(url)) err(donde, `${motivo} y está en api/posts.json`);
  if (enlazadas.has(ruta) && !redirects.has(ruta)) err(donde, `${motivo} y alguna página de dist lo enlaza`);
}

// Tienda
const tiendaNoExiste = [];
if (tiendaDist) {
  for (const u of enlacesTienda.keys()) {
    const p = new URL(u).pathname;
    const ok = p === '/' || existsSync(join(tiendaDist, decodeURIComponent(p), 'index.html'));
    if (!ok) tiendaNoExiste.push(u);
  }
  for (const u of tiendaNoExiste) err('tienda', `${u} no existe en el build de la tienda (${enlacesTienda.get(u).join(', ')})`);
}

for (const [t, ps] of titulos) if (ps.length > 1) avisos.push(`title duplicado «${t}»: ${ps.join(', ')}`);
for (const [d, ps] of descripciones) if (ps.length > 1) avisos.push(`description duplicada «${d.slice(0, 60)}…»: ${ps.join(', ')}`);

const resumen = {
  paginas: paginas.length,
  articulos,
  noindex: noindex.size,
  urlsSitemap,
  tiposJsonLd: tipos,
  enlacesTiendaUnicos: enlacesTienda.size,
  estados,
  articulosNoPublicables: noPublicables,
  enlacesPlantillaANoindex: enlacesANoindex,
  errores: errores.length,
  avisos: avisos.length,
};
const salida = opt('--json');
if (salida) writeFileSync(salida, JSON.stringify({ resumen, errores, avisos, enlacesTienda: [...enlacesTienda.keys()].sort() }, null, 2));
console.log(JSON.stringify(resumen, null, 2));
for (const e of errores.slice(0, 50)) console.error('ERROR', e);
for (const a of avisos.slice(0, 20)) console.warn('AVISO', a);
process.exit(errores.length ? 1 : 0);
