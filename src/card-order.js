// Kaartide järjekord: puhas loogika ja localStorage. Eraldi fail, et node-test saaks
// lugeda ilma JSX-i/Reactita. Iga leht hoiab oma järjekorda võtme all.
const key = page => `soojus.cardOrder.${page}`;

const hasStorage = () => { try { return typeof localStorage !== 'undefined'; } catch { return false; } };

export function readOrder(page) {
  if (!hasStorage()) return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(key(page)) || '[]');
    return Array.isArray(parsed) ? parsed.filter(id => typeof id === 'string') : [];
  } catch { return []; }
}

export function writeOrder(page, ids) {
  if (!hasStorage()) return;
  try { localStorage.setItem(key(page), JSON.stringify(ids)); } catch { /* privaatne režiim */ }
}

// Salvestatud järjekord + vaikejärjekord. Tundmatud id-d visatakse välja; puuduvad
// (nt uus või tingimuslik kaart) lisatakse vaikejärjekorras lõppu. Nii ei muutu
// kasutaja valitud järjekord uue kaardi ilmumisel.
export function mergeOrder(defaults, saved) {
  const known = new Set(defaults);
  const order = (Array.isArray(saved) ? saved : []).filter(id => known.has(id));
  for (const id of defaults) if (!order.includes(id)) order.push(id);
  return order;
}

// Nooltega liigutamine: eemalda ja sisesta uude kohta.
export function reorder(list, from, to) {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}

// Lohistamise lõpp: targetIndex on positsioon teiste kaartide seas (ilma lohistatava kaardita).
export function moveToTarget(list, id, targetIndex) {
  const from = list.indexOf(id);
  if (from < 0) return list;
  const rest = list.filter(item => item !== id);
  const at = Math.max(0, Math.min(rest.length, targetIndex));
  return [...rest.slice(0, at), id, ...rest.slice(at)];
}
