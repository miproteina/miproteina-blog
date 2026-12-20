import { SITE_TITLE } from '../consts';

/** <title> con el nombre del blog al final si cabe (≤ 60 caracteres, lo que Google suele mostrar); si no, solo el título. */
export function tituloPagina(titulo: string): string {
  const conMarca = `${titulo} | ${SITE_TITLE}`;
  return conMarca.length <= 60 ? conMarca : titulo;
}

/** Recorta en un límite de palabra (para meta descriptions). */
export function recortar(texto: string, max = 155): string {
  const t = texto.replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const corte = t.slice(0, max - 1);
  return `${corte.slice(0, corte.lastIndexOf(' ')).replace(/[\s,;:.]+$/, '')}…`;
}
