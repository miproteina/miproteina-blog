import rss from '@astrojs/rss';
import { SITE_DESCRIPTION, SITE_TITLE } from '../consts';
import { articulosPublicados, articulosVisibles } from '../lib/taxonomia';

// Mismos artículos que la portada: publicables (estado y pubDate) y sin noindex.
export async function GET(context) {
  const posts = articulosVisibles(await articulosPublicados());
  return rss({
    title: SITE_TITLE,
    description: SITE_DESCRIPTION,
    site: context.site,
    items: posts.map((post) => ({
      title: post.data.title,
      pubDate: post.data.pubDate,
      description: post.data.description,
      link: `/${post.data.wpSlug}/`,
    })),
  });
}
