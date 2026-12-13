// JSON-LD del blog. Solo datos que existen en el contenido: nada de FAQPage, reseñas ni valoraciones.
import { ORGANIZACION, SITE_DESCRIPTION, SITE_TITLE, SITE_URL } from '../consts';

type Nodo = Record<string, unknown>;

export function organizacion(): Nodo {
  return {
    '@type': 'Organization',
    '@id': `${ORGANIZACION.url}#organization`,
    name: ORGANIZACION.nombre,
    url: ORGANIZACION.url,
    logo: { '@type': 'ImageObject', ...ORGANIZACION.logo },
    sameAs: ORGANIZACION.sameAs,
  };
}

/** Autor visible del artículo. «Equipo …» o la marca se declaran como organización; el resto, como persona. */
function autor(nombre: string): Nodo {
  if (/^(equipo\b|miproteina$)/i.test(nombre.trim())) {
    return { '@type': 'Organization', name: nombre, url: ORGANIZACION.url };
  }
  return { '@type': 'Person', name: nombre };
}

export interface MiguitaDePan {
  nombre: string;
  url: string;
}

export function breadcrumbList(items: MiguitaDePan[]): Nodo {
  return {
    '@type': 'BreadcrumbList',
    itemListElement: items.map((it, i) => ({
      '@type': 'ListItem',
      position: i + 1,
      name: it.nombre,
      item: it.url,
    })),
  };
}

export function blogPosting(a: {
  url: string;
  titulo: string;
  descripcion: string;
  imagen?: string;
  publicado: Date;
  modificado?: Date;
  autor: string;
  seccion?: string;
  etiquetas?: string[];
  /** Fuentes visibles al final del artículo (frontmatter `fuentes`). */
  fuentes?: { titulo: string; url: string }[];
}): Nodo {
  return {
    '@type': 'BlogPosting',
    '@id': `${a.url}#article`,
    headline: a.titulo,
    description: a.descripcion,
    ...(a.imagen ? { image: [a.imagen] } : {}),
    datePublished: a.publicado.toISOString(),
    dateModified: (a.modificado ?? a.publicado).toISOString(),
    author: autor(a.autor),
    publisher: { '@id': `${ORGANIZACION.url}#organization` },
    mainEntityOfPage: { '@type': 'WebPage', '@id': a.url },
    url: a.url,
    inLanguage: 'es-CO',
    isPartOf: { '@id': `${SITE_URL}/#blog` },
    ...(a.seccion ? { articleSection: a.seccion } : {}),
    ...(a.etiquetas?.length ? { keywords: a.etiquetas.join(', ') } : {}),
    ...(a.fuentes?.length
      ? { citation: a.fuentes.map((f) => ({ '@type': 'CreativeWork', name: f.titulo, url: f.url })) }
      : {}),
  };
}

export function blog(): Nodo {
  return {
    '@type': 'Blog',
    '@id': `${SITE_URL}/#blog`,
    name: SITE_TITLE,
    description: SITE_DESCRIPTION,
    url: `${SITE_URL}/`,
    inLanguage: 'es-CO',
    publisher: { '@id': `${ORGANIZACION.url}#organization` },
  };
}

/** Documento JSON-LD con @graph. La organización va siempre porque los demás nodos la referencian. */
export function grafo(nodos: Nodo[]): string {
  const doc = { '@context': 'https://schema.org', '@graph': [organizacion(), ...nodos] };
  // Evita que un «</script>» dentro de un texto cierre la etiqueta.
  return JSON.stringify(doc).replace(/</g, '\\u003c');
}
