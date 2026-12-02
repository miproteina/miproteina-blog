#!/usr/bin/env node
/**
 * Valida el HTML generado en dist/ (ejecutar después de `npm run build`).
 *
 * Comprueba por página: un canonical absoluto igual a la URL de la página, un solo H1, <title> y
 * meta description, og:image absoluta, JSON-LD que se puede parsear (BlogPosting completo en
 * artículos, BreadcrumbList) y que no hay tipos inventados (FAQPage, Review, AggregateRating).
 * Comprueba el sitemap (índice, lastmod, URLs existentes e indexables) y que los enlaces internos
 * y los enlaces a la tienda existen. Con --tienda-dist valida también los destinos de la tienda.
 *
 * Uso: node scripts/validar-build.mjs [--tienda-dist ../tienda/dist] [--json salida.json]
 */
import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join, dirname, relative } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DIST = join(ROOT, 'dist');
const SITE = 'https://blog.miproteina.com.co';
const STORE = 'https://miproteina.com.co';
const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const tiendaDist = opt('--tienda-dist');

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

  // Enlaces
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
    } else if (u.hostname.replace(/^www\./, '') === 'miproteina.com.co') {
      enlacesTienda.set(u.href, [...(enlacesTienda.get(u.href) || []), rel]);
    }
  }
  for (const m of doc.matchAll(/<img\b[^>]*\bsrc="([^"]+)"/g)) {
    const u = new URL(m[1], urlPagina);
    if (u.origin === SITE && !existeEnDist(u.pathname)) err(rel, `imagen interna rota ${m[1]}`);
  }
  if (/\{rel=/.test(doc.replace(/<script[\s\S]*?<\/script>/g, ''))) err(rel, 'texto «{rel=…}» visible');
}

// Sitemap
const indice = readFileSync(join(DIST, 'sitemap-index.xml'), 'utf8');
const sitemaps = [...indice.matchAll(/<sitemap><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)];
if (!sitemaps.length) err('sitemap-index.xml', 'vacío');
let urlsSitemap = 0;
for (const [, loc, lm] of sitemaps) {
  if (!lm || Number.isNaN(Date.parse(lm))) err('sitemap-index.xml', `sin lastmod válido para ${loc}`);
  const archivo = join(DIST, new URL(loc).pathname);
  if (!existsSync(archivo)) {
    err('sitemap-index.xml', `${loc} no existe`);
    continue;
  }
  for (const [, u, l] of readFileSync(archivo, 'utf8').matchAll(/<url><loc>([^<]+)<\/loc>(?:<lastmod>([^<]+)<\/lastmod>)?/g)) {
    urlsSitemap++;
    const p = new URL(u).pathname;
    if (!existeEnDist(p)) err('sitemap', `${u} no existe en dist`);
    if (noindex.has(u)) err('sitemap', `${u} es noindex`);
    if (!l || Number.isNaN(Date.parse(l))) err('sitemap', `${u} sin lastmod válido`);
  }
}
const robots = readFileSync(join(DIST, 'robots.txt'), 'utf8');
if (!robots.includes(`Sitemap: ${SITE}/sitemap-index.xml`)) err('robots.txt', 'no declara sitemap-index.xml');
if (existsSync(join(DIST, 'sitemap.xml'))) err('dist', 'sitemap.xml existe como archivo (debe ser 301 en _redirects)');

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
  errores: errores.length,
  avisos: avisos.length,
};
const salida = opt('--json');
if (salida) writeFileSync(salida, JSON.stringify({ resumen, errores, avisos, enlacesTienda: [...enlacesTienda.keys()].sort() }, null, 2));
console.log(JSON.stringify(resumen, null, 2));
for (const e of errores.slice(0, 50)) console.error('ERROR', e);
for (const a of avisos.slice(0, 20)) console.warn('AVISO', a);
process.exit(errores.length ? 1 : 0);
