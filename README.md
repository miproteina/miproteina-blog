# Blog Miproteina

## Estado editorial (obligatorio)

Cada archivo de `src/content/blog/` y `src/content/paginas/` lleva `estado:` en el frontmatter:

| estado | ¿Se publica? |
|---|---|
| `borrador` | No, aunque `pubDate` haya pasado |
| `en-revision` | No |
| `aprobado` | Sí, cuando `pubDate` <= hora del build (con fecha futura queda programado) |
| `publicado` | Sí, cuando `pubDate` <= hora del build |
| `retirado` | No. Añadir un 301 en `public/_redirects` o la URL dará 404 |

La regla está en `src/lib/contenido.mjs` (`esPublicable`) y la usan las páginas, el sitemap, el RSS,
`api/posts.json`, las categorías y las etiquetas. `scripts/validar-build.mjs` (también en CI) falla si un
contenido no publicable llega a `dist/` o si falta el estado. Los artículos con `noindex: true` conservan
su URL pero no se enlazan desde la portada, los listados, los relacionados ni los feeds.

Campos opcionales del artículo: `enCorto` (2 a 5 puntos), `indice` (por defecto con 4 o más H2),
`productos` (fichas o categorías de la tienda, sin precios) y `fuentes` (con fecha de consulta).
El repo es público: un borrador aquí no se publica, pero su texto queda a la vista en GitHub.

---

# Astro Starter Kit: Blog

```sh
npm create astro@latest -- --template blog
```

> 🧑‍🚀 **Seasoned astronaut?** Delete this file. Have fun!

Features:

- ✅ Minimal styling (make it your own!)
- ✅ 100/100 Lighthouse performance
- ✅ SEO-friendly with canonical URLs and Open Graph data
- ✅ Sitemap support
- ✅ RSS Feed support
- ✅ Markdown & MDX support

## 🚀 Project Structure

Inside of your Astro project, you'll see the following folders and files:

```text
├── public/
├── src/
│   ├── assets/
│   ├── components/
│   ├── content/
│   ├── layouts/
│   └── pages/
├── astro.config.mjs
├── README.md
├── package.json
└── tsconfig.json
```

Astro looks for `.astro` or `.md` files in the `src/pages/` directory. Each page is exposed as a route based on its file name.

There's nothing special about `src/components/`, but that's where we like to put any Astro/React/Vue/Svelte/Preact components.

The `src/content/` directory contains "collections" of related Markdown and MDX documents. Use `getCollection()` to retrieve posts from `src/content/blog/`, and type-check your frontmatter using an optional schema. See [Astro's Content Collections docs](https://docs.astro.build/en/guides/content-collections/) to learn more.

Any static assets, like images, can be placed in the `public/` directory.

## 🧞 Commands

All commands are run from the root of the project, from a terminal:

| Command                   | Action                                           |
| :------------------------ | :----------------------------------------------- |
| `npm install`             | Installs dependencies                            |
| `npm run dev`             | Starts local dev server at `localhost:4321`      |
| `npm run build`           | Build your production site to `./dist/`          |
| `npm run preview`         | Preview your build locally, before deploying     |
| `npm run astro ...`       | Run CLI commands like `astro add`, `astro check` |
| `npm run astro -- --help` | Get help using the Astro CLI                     |

## Weekly auto deploy

This project includes `.github/workflows/weekly-deploy.yml`.

- Schedule: every Monday at 12:55 UTC (07:55 Colombia, UTC-5)
- Trigger: sends a POST request to Coolify deploy webhook

Required GitHub secret:

- `COOLIFY_DEPLOY_WEBHOOK`: deploy webhook URL from Coolify

## 👀 Want to learn more?

Check out [our documentation](https://docs.astro.build) or jump into our [Discord server](https://astro.build/chat).

## Credit

This theme is based off of the lovely [Bear Blog](https://github.com/HermanMartinus/bearblog/).
