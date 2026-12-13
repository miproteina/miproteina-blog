import type { APIRoute } from 'astro';
import { CDN_URL, SITE_URL } from '../../consts';
import { articulosPublicados, articulosVisibles } from '../../lib/taxonomia';

function resolveHeroImage(image: string): string {
  if (image.startsWith('http')) return image;
  if (image.startsWith('/blog/infographics/')) return `${SITE_URL}${image}`;
  return `${CDN_URL}${image}`;
}

export const GET: APIRoute = async () => {
  // Los 4 más recientes de la portada (publicables y sin noindex). Lo consume la tienda.
  const posts = articulosVisibles(await articulosPublicados())
    .slice(0, 4)
    .map((post) => {
      const heroImage = post.data.heroImage || '';
      const image = heroImage
        ? resolveHeroImage(heroImage)
        : 'https://unsplash.it/350/200';

      return {
        title: post.data.title,
        description: post.data.description,
        date: post.data.pubDate,
        link: `${SITE_URL}/${post.data.wpSlug}/`,
        image,
      };
    });

  return new Response(JSON.stringify(posts), {
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'public, max-age=300, s-maxage=600',
    },
  });
};
