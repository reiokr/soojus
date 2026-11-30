import React, { useCallback, useState } from 'react';
import { ChevronDown } from 'lucide-react';

// Kokkuklapitavad kaardid. Avatud/suletud seis salvestub brauserisse (localStorage),
// seega järgmisel avamisel on sama vaade, mille kasutaja jättis.
const STORAGE_KEY = 'soojus.panes';

const readPanes = () => {
  try {
    const raw = JSON.parse(localStorage.getItem(STORAGE_KEY) || '{}');
    return raw && typeof raw === 'object' && !Array.isArray(raw) ? raw : {};
  } catch { return {}; }
};

const writePane = (id, open) => {
  try { localStorage.setItem(STORAGE_KEY, JSON.stringify({ ...readPanes(), [id]: open })); } catch { /* privaatne režiim */ }
};

// [avatud, vaheta] – sama võti tähendab sama kaarti kõikjal rakenduses.
export function usePane(id, defaultOpen = false) {
  const [open, setOpen] = useState(() => {
    const saved = readPanes()[id];
    return typeof saved === 'boolean' ? saved : defaultOpen;
  });
  const toggle = useCallback(() => setOpen(current => {
    const next = !current;
    writePane(id, next);
    return next;
  }), [id]);
  return [open, toggle];
}

// Kaart, mille pealkirja klõpsates saab sisu kokku klappida. Pealkiri on päris
// <h2>/<h3>, seega ekraanilugeja ja otsing näevad seda nagu tavalist kaardi pealkirja.
// `extra` (nt perioodi valik) jääb pealkirja kõrvale ja ei klapi kaarti kokku.
export function Pane({ id, title, subtitle, icon, extra, level = 3, defaultOpen = false, open: controlledOpen, onToggle, className = '', children }) {
  const [storedOpen, toggleStored] = usePane(id, defaultOpen);
  const open = controlledOpen ?? storedOpen;
  const toggle = () => { if (onToggle) onToggle(!open); else toggleStored(); };
  const bodyId = `pane-${String(id).replace(/[^a-zA-Z0-9_-]/g, '-')}`;
  const text = typeof subtitle === 'function' ? subtitle(open) : subtitle;
  const Heading = `h${Math.min(6, Math.max(2, Number(level) || 3))}`;
  return <section className={`panel pane${open ? ' open' : ''}${className ? ` ${className}` : ''}`}>
    <div className="pane-head">
      <Heading className="pane-heading">
        <button type="button" className="pane-toggle" aria-expanded={open} aria-controls={bodyId} onClick={toggle}>
          {icon && <span className="pane-icon">{icon}</span>}
          <span className="pane-title"><b>{title}</b>{text && <small>{text}</small>}</span>
          <ChevronDown size={20}/>
        </button>
      </Heading>
      {extra && <div className="pane-extra">{extra}</div>}
    </div>
    {open && <div className="pane-body" id={bodyId}>{children}</div>}
  </section>;
}
