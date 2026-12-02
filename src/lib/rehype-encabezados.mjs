// Estructura de encabezados del cuerpo de los artículos.
// El H1 lo pone la plantilla con el título, así que el cuerpo debe empezar en h2. Los artículos
// migrados de WordPress empiezan en h3 o h4 y algunos traen <h1> vacíos. Este plugin, al
// renderizar (sin tocar los .md):
//   1. quita los encabezados vacíos;
//   2. desplaza todos los niveles para que el menor sea h2, conservando la jerarquía relativa.
// Trata tanto los encabezados Markdown (elementos) como el HTML crudo de WordPress (nodos raw).

const NIVEL = /^h([1-6])$/;
const VACIO_RAW = /<h([1-6])\b[^>]*>(?:\s|&nbsp;|<br\s*\/?>)*<\/h\1>/gi;
const ETIQUETA_RAW = /<(\/?)h([1-6])\b/gi;

const textoDe = (n) =>
  n.type === 'text' ? n.value : Array.isArray(n.children) ? n.children.map(textoDe).join('') : '';

function recorrer(nodo, fn, padre = null) {
  fn(nodo, padre);
  if (Array.isArray(nodo.children)) for (const h of [...nodo.children]) recorrer(h, fn, nodo);
}

export default function rehypeEncabezados() {
  return (tree) => {
    const elementos = [];
    const raws = [];
    const niveles = [];
    recorrer(tree, (n, padre) => {
      if (n.type === 'raw') {
        n.value = n.value.replace(VACIO_RAW, '');
        for (const m of n.value.matchAll(ETIQUETA_RAW)) if (!m[1]) niveles.push(Number(m[2]));
        raws.push(n);
        return;
      }
      if (n.type !== 'element' || !NIVEL.test(n.tagName)) return;
      const tieneImagen = JSON.stringify(n).includes('"tagName":"img"');
      if (!textoDe(n).trim() && !tieneImagen) {
        padre.children.splice(padre.children.indexOf(n), 1);
        return;
      }
      elementos.push(n);
      niveles.push(Number(n.tagName[1]));
    });
    if (!niveles.length) return;
    const desplazamiento = Math.min(...niveles) - 2;
    if (desplazamiento === 0) return;
    const nuevo = (nivel) => Math.min(6, Math.max(2, nivel - desplazamiento));
    for (const n of elementos) n.tagName = `h${nuevo(Number(n.tagName[1]))}`;
    for (const n of raws) n.value = n.value.replace(ETIQUETA_RAW, (_, cierre, nivel) => `<${cierre}h${nuevo(Number(nivel))}`);
  };
}
