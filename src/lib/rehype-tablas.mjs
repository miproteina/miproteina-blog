// Tablas responsive y accesibles en el cuerpo de los artículos, al renderizar (sin tocar los .md).
// Cada <table> se envuelve en un contenedor que hace scroll horizontal en móvil:
//   <div class="tabla-desplazable" role="region" aria-label="Tabla: …" tabindex="0" style="--columnas: N">
// - role=region + aria-label + tabindex=0: el contenedor con scroll se puede enfocar y recorrer con el teclado
//   (WCAG 2.1.1 y la regla scrollable-region-focusable de axe).
// - --columnas fija un ancho mínimo por columna en el CSS (global.css): una tabla de 7 columnas hace scroll en
//   lugar de aplastar el texto en 390 px.
// - Los <th> de la cabecera reciben scope="col" (la auditoría td-has-header de Lighthouse).
// Trata las tablas Markdown (elementos). Las tablas en HTML crudo de WordPress (nodos raw) solo se envuelven.

const textoDe = (n) =>
  n.type === 'text' ? n.value : Array.isArray(n.children) ? n.children.map(textoDe).join('') : '';

function hijos(n, tag) {
  return (n.children || []).filter((h) => h.type === 'element' && h.tagName === tag);
}

function etiqueta(tabla) {
  const caption = hijos(tabla, 'caption')[0];
  if (caption) return textoDe(caption).trim();
  const thead = hijos(tabla, 'thead')[0];
  const fila = thead && hijos(thead, 'tr')[0];
  const ths = fila ? hijos(fila, 'th').map((th) => textoDe(th).trim()).filter(Boolean) : [];
  const t = ths.join(', ');
  return t ? `Tabla: ${t.length > 90 ? `${t.slice(0, 89)}…` : t}` : 'Tabla';
}

function columnas(tabla) {
  let max = 0;
  const visitar = (n) => {
    if (n.type === 'element' && n.tagName === 'tr') max = Math.max(max, hijos(n, 'th').length + hijos(n, 'td').length);
    else for (const h of n.children || []) visitar(h);
  };
  visitar(tabla);
  return max || 1;
}

const RAW_TABLA = /<table\b[\s\S]*?<\/table>/gi;

export default function rehypeTablas() {
  return (tree) => {
    const visitar = (nodo) => {
      if (!Array.isArray(nodo.children)) return;
      nodo.children = nodo.children.map((h) => {
        if (h.type === 'raw' && /<table\b/i.test(h.value) && !/tabla-desplazable/.test(h.value)) {
          h.value = h.value.replace(
            RAW_TABLA,
            (t) => `<div class="tabla-desplazable" role="region" aria-label="Tabla" tabindex="0">${t}</div>`,
          );
          return h;
        }
        if (h.type === 'element' && h.tagName === 'table') {
          const thead = hijos(h, 'thead')[0];
          for (const tr of thead ? hijos(thead, 'tr') : []) {
            for (const th of hijos(tr, 'th')) th.properties = { ...th.properties, scope: 'col' };
          }
          return {
            type: 'element',
            tagName: 'div',
            properties: {
              className: ['tabla-desplazable'],
              role: 'region',
              ariaLabel: etiqueta(h),
              tabIndex: 0,
              style: `--columnas: ${columnas(h)}`,
            },
            children: [h],
          };
        }
        visitar(h);
        return h;
      });
    };
    visitar(tree);
  };
}
