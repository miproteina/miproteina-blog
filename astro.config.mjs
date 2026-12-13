// @ts-check

import sitemap from '@astrojs/sitemap';
import { defineConfig } from 'astro/config';
import { fileURLToPath } from 'node:url';

import tailwindcss from '@tailwindcss/vite';
import { datosSitemap } from './src/lib/contenido.mjs';
import rehypeEncabezados from './src/lib/rehype-encabezados.mjs';
import rehypeTablas from './src/lib/rehype-tablas.mjs';

const { lastmod, etiquetasNoIndexables, articulosNoIndexables, categoriasNoIndexables, ultimaModificacion } = datosSitemap(fileURLToPath(new URL('.', import.meta.url)));
const ruta = (/** @type {string} */ url) => new URL(url).pathname;

// https://astro.build/config
export default defineConfig({
  site: 'https://blog.miproteina.com.co',
  output: 'static',
  integrations: [
    sitemap({
      // lastmod de cada sitemap en sitemap-index.xml: el último cambio de contenido.
      lastmod: ultimaModificacion,
      // Etiquetas con pocos artículos: noindex,follow en la página y fuera del sitemap (SEO-BLOG-06).
      // Artículos con noindex en el frontmatter (F7 B2) y categorías sin artículos indexables (E3): también fuera.
      // Los artículos que no son publicables (estado o pubDate) ni se generan (src/lib/contenido.mjs).
      filter: (url) =>
        !etiquetasNoIndexables.has(ruta(url)) && !articulosNoIndexables.has(ruta(url)) && !categoriasNoIndexables.has(ruta(url)),
      // lastmod desde updatedDate o pubDate (SEO-BLOG-09).
      serialize(item) {
        const fecha = lastmod.get(ruta(item.url));
        if (fecha) item.lastmod = fecha.toISOString();
        return item;
      },
    }),
  ],
  markdown: {
    // El cuerpo de cada artículo empieza en h2 bajo el H1 del título (ver el plugin).
    // Tablas con scroll horizontal accesible en móvil (ver el plugin).
    rehypePlugins: [rehypeEncabezados, rehypeTablas],
  },
  i18n: {
    defaultLocale: 'es',
    locales: ['es'],
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
