export const SITE_TITLE = 'Blog Miproteina';
export const SITE_DESCRIPTION = 'Suplementos deportivos, nutrición, rutinas y tips para tu vida fitness en Colombia';
export const SITE_URL = 'https://blog.miproteina.com.co';
export const STORE_URL = 'https://miproteina.com.co';
export const CDN_URL = 'https://cdn.miproteina.com.co';

/** Entidad que publica el blog. Mismos datos que el Organization de la tienda (logo 600×600). */
export const ORGANIZACION = {
  nombre: 'Miproteina',
  url: `${STORE_URL}/`,
  logo: { url: `${STORE_URL}/img/empresa/logo-google.png`, width: 600, height: 600 },
  sameAs: ['https://www.instagram.com/miproteina.co/', 'https://www.facebook.com/miproteina.co/'],
};

/** Imagen social por defecto (1200×630) para inicio, categorías y etiquetas. */
export const OG_IMAGEN_DEFECTO = {
  url: `${STORE_URL}/img/empresa/logo-miproteina-facebook.jpg`,
  width: 1200,
  height: 630,
  alt: 'Miproteina',
};
