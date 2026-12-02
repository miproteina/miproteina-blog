#!/usr/bin/env node
/**
 * Revisa y corrige los enlaces del blog hacia la tienda (miproteina.com.co)
 * y los enlaces internos del propio blog.
 *
 * Regla para la tienda: cada enlace apunta a la URL final viva (sin pasar por
 * una redirección) y solo si el destino es equivalente (el mismo producto o la
 * categoría del mismo tipo de producto). Si no hay destino legítimo, se quita el
 * enlace y se conserva el texto.
 *
 * Fuentes de verdad (rama SEO de la tienda):
 *   --tienda-dist <dir>   build local de la tienda (una ruta existe si tiene index.html)
 *   --redirects <file>    reglas 301 de la tienda (_redirects de Cloudflare Pages)
 * Decisiones manuales: scripts/enlaces-tienda-decisiones.json
 *   rutas:  ruta normalizada -> { destino | null, motivo }
 *   anclas: [{ archivo, ancla, antes, destino | null, motivo }] para un enlace concreto (tiene prioridad).
 *
 * Uso:
 *   node scripts/enlaces-tienda.mjs --tienda-dist ../tienda/dist --redirects ../tienda/static/_redirects \
 *     [--produccion] [--aplicar] [--informe informe.csv]
 *
 *   --produccion  comprueba en producción (GET, 1 petición/s) que cada destino final responde 200
 *                 y no es un soft-404 (canonical o título del inicio en una ruta que no es el inicio).
 *   --aplicar     reescribe los .md. Sin esta opción solo informa.
 *   --informe     CSV por enlace: archivo, línea, ancla, antes, después, acción, motivo, verificación.
 */
import { readFileSync, writeFileSync, readdirSync, existsSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const CONTENT_DIR = join(ROOT, 'src/content/blog');
const DECISIONES = join(ROOT, 'scripts/enlaces-tienda-decisiones.json');
const STORE_HOST = 'miproteina.com.co';
const STORE_ORIGIN = `https://${STORE_HOST}`;
const BLOG_HOST = 'blog.miproteina.com.co';

// ── Argumentos ──────────────────────────────────────────────────────────
const args = process.argv.slice(2);
const opt = (name) => {
  const i = args.indexOf(name);
  return i >= 0 ? args[i + 1] : undefined;
};
const flag = (name) => args.includes(name);
const tiendaDist = opt('--tienda-dist');
const redirectsFile = opt('--redirects');
const informe = opt('--informe');
const aplicar = flag('--aplicar');
const produccion = flag('--produccion');
if (!tiendaDist || !redirectsFile) {
  console.error('Faltan --tienda-dist y --redirects');
  process.exit(2);
}

// ── Datos de la tienda ──────────────────────────────────────────────────
const existeEnTienda = (path) => {
  if (path === '/') return existsSync(join(tiendaDist, 'index.html'));
  return existsSync(join(tiendaDist, path, 'index.html'));
};
const redirects = new Map();
for (const raw of readFileSync(redirectsFile, 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  const [from, to, code] = line.split(/\s+/);
  if (code && code !== '301') continue;
  redirects.set(from, to);
}
const decisiones = JSON.parse(readFileSync(DECISIONES, 'utf8'));

// ── Datos del blog ──────────────────────────────────────────────────────
const files = readdirSync(CONTENT_DIR).filter((f) => f.endsWith('.md')).sort();
const blogSlugs = new Set();
const blogCategorias = new Set();
const blogTags = new Set();
const categoriesData = JSON.parse(readFileSync(join(ROOT, 'src/data/categories.json'), 'utf8'));
const tagsData = JSON.parse(readFileSync(join(ROOT, 'src/data/tags.json'), 'utf8'));
const slugify = (s) => String(s).toLowerCase().replace(/\s+/g, '-');
for (const f of files) {
  const fm = readFileSync(join(CONTENT_DIR, f), 'utf8').split('---')[1] || '';
  const slug = fm.match(/^wpSlug:\s*"?([^"\n]+)"?/m)?.[1];
  if (slug) blogSlugs.add(slug);
  const cat = fm.match(/^category:\s*"?([^"\n]+)"?/m)?.[1];
  if (cat) blogCategorias.add(categoriesData.find((c) => c.name === cat)?.slug || slugify(cat));
  const tagBlock = fm.match(/^tags:\s*\n((?:\s+-\s+.*\n?)*)/m)?.[1] || '';
  for (const m of tagBlock.matchAll(/-\s+"?([^"\n]+)"?/g)) {
    blogTags.add(tagsData.find((t) => t.name === m[1])?.slug || slugify(m[1]));
  }
}
const existeEnBlog = (path) => {
  const p = path.replace(/^\/+|\/+$/g, '');
  if (p === '') return true;
  if (blogSlugs.has(p)) return true;
  const [tipo, slug, ...resto] = p.split('/');
  if (resto.length) return existsSync(join(ROOT, 'public', p));
  if (tipo === 'category') return blogCategorias.has(slug);
  if (tipo === 'tag') return blogTags.has(slug);
  return existsSync(join(ROOT, 'public', p));
};

// ── Resolución de un enlace a la tienda ─────────────────────────────────
const conBarra = (p) => (p.endsWith('/') || /\.[a-z0-9]+$/i.test(p) ? p : `${p}/`);
function resolverTienda(href, contexto = {}) {
  const url = new URL(href);
  const path = conBarra(decodeURIComponent(url.pathname));
  // El parámetro ?id= es del sitio anterior; la ficha actual no lo usa.
  const params = new URLSearchParams(url.search);
  params.delete('id');
  const query = params.toString() ? `?${params}` : '';
  const limpio = `${STORE_ORIGIN}${path}${query}`;

  const dec =
    (decisiones.anclas || []).find(
      (d) => d.archivo === contexto.archivo && d.antes === href && d.ancla === contexto.ancla,
    ) || (decisiones.rutas || {})[path];
  if (dec) {
    if (dec.destino === null) return { accion: 'quitado', despues: '', motivo: dec.motivo, final: null };
    const final = `${STORE_ORIGIN}${dec.destino}`;
    return { accion: final === href ? 'conservado' : 'reescrito', despues: final, motivo: dec.motivo, final: dec.destino };
  }
  if (existeEnTienda(path)) {
    // El inicio sin barra final ya es la URL viva; no se toca.
    const despues = href === STORE_ORIGIN ? href : limpio;
    if (despues === href) return { accion: 'conservado', despues, motivo: 'URL viva en la tienda', final: path };
    return { accion: 'reescrito', despues, motivo: 'URL viva; se normaliza (sin ?id= del sitio anterior, barra final)', final: path };
  }
  const destino = redirects.get(path) ?? redirects.get(path.replace(/\/$/, ''));
  if (destino) {
    if (!existeEnTienda(destino)) {
      return { accion: 'quitado', despues: '', motivo: `la redirección apunta a ${destino}, que no existe en el build`, final: null };
    }
    return {
      accion: 'reescrito',
      despues: `${STORE_ORIGIN}${destino}`,
      motivo: `ya no existe; la tienda lo redirige (301) a la categoría o ficha equivalente ${destino}`,
      final: destino,
    };
  }
  return { accion: 'quitado', despues: '', motivo: 'ya no existe y no hay destino equivalente (la tienda responde 404)', final: null };
}

// ── Resolución de un enlace interno del blog ────────────────────────────
function resolverBlog(href) {
  const absoluto = /^https?:\/\//.test(href);
  const url = new URL(href, `https://${BLOG_HOST}`);
  let path = url.pathname;
  if (existeEnBlog(path)) return { accion: 'conservado', despues: href, motivo: 'URL viva en el blog' };
  // Enlaces escritos con el prefijo /blog/ del sitio anterior.
  if (path.startsWith('/blog/')) {
    const sinPrefijo = path.slice('/blog'.length);
    if (existeEnBlog(sinPrefijo)) {
      const despues = absoluto ? `https://${BLOG_HOST}${sinPrefijo}` : sinPrefijo;
      return { accion: 'reescrito', despues, motivo: 'ruta /blog/… inexistente; el artículo vive en la raíz del blog' };
    }
  }
  return { accion: 'quitado', despues: '', motivo: 'la ruta no existe en el blog' };
}

// ── Extracción de enlaces ───────────────────────────────────────────────
// HTML: <a ... href="URL" ...>ANCLA</a>   Markdown: [ANCLA](URL){rel="noopener"}
const RE_HTML = /<a\b([^>]*?)\bhref="([^"]+)"([^>]*)>([\s\S]*?)<\/a>/g;
const RE_MD = /(?<!!)\[((?:[^\[\]]|\[[^\]]*\])+)\]\(([^)\s]+)\)(\{rel=["“”][^}]*["“”]\})?/g;
const esTienda = (href) => {
  try {
    const h = new URL(href).hostname.replace(/^www\./, '');
    return h === STORE_HOST;
  } catch {
    return false;
  }
};
const esBlog = (href) => {
  if (href.startsWith('/') && !href.startsWith('//')) return true;
  try {
    return new URL(href).hostname === BLOG_HOST;
  } catch {
    return false;
  }
};
const textoPlano = (html) => html.replace(/<[^>]+>/g, '').replace(/\s+/g, ' ').trim();

const filas = [];
const cambiosPorArchivo = new Map();
for (const f of files) {
  const ruta = join(CONTENT_DIR, f);
  const original = readFileSync(ruta, 'utf8');
  const lineaDe = (idx) => original.slice(0, idx).split('\n').length;
  const reemplazos = [];

  const registrar = (idx, len, href, ancla, construir, tipo) => {
    const r = tipo === 'tienda' ? resolverTienda(href, { archivo: f, ancla: textoPlano(ancla) }) : resolverBlog(href);
    filas.push({ archivo: f, linea: lineaDe(idx), tipo, ancla: textoPlano(ancla), antes: href, ...r });
    const nuevo = construir(r);
    if (nuevo !== original.slice(idx, idx + len)) reemplazos.push({ idx, len, nuevo });
  };

  for (const m of original.matchAll(RE_HTML)) {
    const [todo, pre, href, post, inner] = m;
    const tipo = esTienda(href) ? 'tienda' : esBlog(href) ? 'blog' : null;
    if (!tipo || href.startsWith('#')) continue;
    registrar(m.index, todo.length, href, inner, (r) =>
      r.accion === 'quitado' ? inner : `<a${pre}href="${r.despues}"${post}>${inner}</a>`, tipo);
  }
  for (const m of original.matchAll(RE_MD)) {
    const [todo, ancla, href] = m;
    const tipo = esTienda(href) ? 'tienda' : esBlog(href) ? 'blog' : null;
    if (!tipo) continue;
    // El sufijo {rel="noopener"} no es sintaxis Markdown válida aquí: se publica como texto visible.
    registrar(m.index, todo.length, href, ancla, (r) =>
      r.accion === 'quitado' ? ancla : `[${ancla}](${r.despues})`, tipo);
  }
  if (reemplazos.length) cambiosPorArchivo.set(ruta, { original, reemplazos });
}

// ── Verificación en producción (solo lectura, 1 petición/s) ─────────────
const verificacion = new Map();
if (produccion) {
  const finales = [...new Set(filas.filter((r) => r.tipo === 'tienda' && r.final).map((r) => r.despues))].sort();
  const dormir = (ms) => new Promise((res) => setTimeout(res, ms));
  let tituloInicio = null;
  for (const u of [STORE_ORIGIN + '/', ...finales]) {
    if (verificacion.has(u)) continue;
    try {
      const res = await fetch(u, { redirect: 'manual', headers: { 'user-agent': 'miproteina-blog-linkcheck/1.0' } });
      const body = res.status === 200 ? await res.text() : '';
      const titulo = body.match(/<title[^>]*>([^<]*)<\/title>/i)?.[1]?.trim() ?? '';
      const canonical = body.match(/<link[^>]+rel="canonical"[^>]+href="([^"]+)"/i)?.[1] ?? '';
      if (u === STORE_ORIGIN + '/') tituloInicio = titulo;
      const esInicio = new URL(u).pathname === '/';
      const soft404 = !esInicio && res.status === 200 && (titulo === tituloInicio || /^https:\/\/miproteina\.com\.co\/?$/.test(canonical));
      let estado = res.status === 200 && !soft404 ? 'produccion 200' : soft404 ? 'produccion soft-404' : `produccion ${res.status}`;
      if (estado !== 'produccion 200') {
        const path = new URL(u).pathname;
        estado += existeEnTienda(path) ? '; existe solo en la rama SEO' : '; no existe en la rama SEO';
      }
      verificacion.set(u, { estado, titulo, canonical });
    } catch (e) {
      verificacion.set(u, { estado: `error ${e.message}`, titulo: '', canonical: '' });
    }
    await dormir(1100);
  }
}

// ── Aplicación ──────────────────────────────────────────────────────────
if (aplicar) {
  for (const [ruta, { original, reemplazos }] of cambiosPorArchivo) {
    let out = original;
    for (const r of reemplazos.sort((a, b) => b.idx - a.idx)) {
      out = out.slice(0, r.idx) + r.nuevo + out.slice(r.idx + r.len);
    }
    writeFileSync(ruta, out);
  }
}

// ── Informe ─────────────────────────────────────────────────────────────
const csv = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
const cabecera = ['archivo', 'linea', 'tipo', 'ancla', 'antes', 'despues', 'accion', 'motivo', 'verificacion'];
const lineas = [cabecera.join(',')];
for (const r of filas) {
  const v = r.tipo === 'tienda' && r.final ? verificacion.get(r.despues)?.estado ?? (existeEnTienda(r.final) ? 'existe en la rama SEO (sin consulta a producción)' : '') : '';
  lineas.push([r.archivo, r.linea, r.tipo, r.ancla, r.antes, r.despues, r.accion, r.motivo, v].map(csv).join(','));
}
if (informe) writeFileSync(informe, lineas.join('\n') + '\n');

const resumen = {};
for (const r of filas) resumen[`${r.tipo}:${r.accion}`] = (resumen[`${r.tipo}:${r.accion}`] || 0) + 1;
const unicos = (tipo, accion) => new Set(filas.filter((r) => r.tipo === tipo && r.accion === accion).map((r) => r.antes)).size;
console.log(JSON.stringify({
  enlaces: filas.length,
  porAccion: resumen,
  urlsUnicasTienda: {
    reescritas: unicos('tienda', 'reescrito'),
    quitadas: unicos('tienda', 'quitado'),
    conservadas: unicos('tienda', 'conservado'),
  },
  archivosModificados: aplicar ? cambiosPorArchivo.size : 0,
  verificadasEnProduccion: verificacion.size,
}, null, 2));
