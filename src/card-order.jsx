import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { ChevronDown, ChevronUp, GripVertical, Lock, X } from 'lucide-react';
import { t } from './i18n/index.js';
import { Button } from './ui.jsx';
import { mergeOrder, moveToTarget, readOrder, reorder, writeOrder } from './card-order.js';

// Kaartide järjekord lehe kaupa. `defaults` on vaikejärjekord (ainult hetkel olemas
// olevad kaardid); salvestatud järjekord pannakse selle peale.
export function useCardOrder(page, defaults) {
  const signature = defaults.join('|');
  // Salvestatud järjekord või null, kui kasutaja pole veel järjekorda salvestanud.
  // Nulli korral järgime alati vaikejärjekorda, mis võib andmete saabudes muutuda
  // (nt vigade kontekst või ilmakaart) – nii ei lähe uus kaart ootamatult lõppu.
  const [saved, setSaved] = useState(() => {
    const stored = readOrder(page);
    return stored.length ? mergeOrder(defaults, stored) : null;
  });
  const [open, setOpen] = useState(false);
  useEffect(() => {
    setSaved(current => current == null ? current : mergeOrder(defaults, current));
  }, [signature]); // eslint-disable-line react-hooks/exhaustive-deps
  const order = useMemo(() => saved == null ? defaults : mergeOrder(defaults, saved), [signature, saved]); // eslint-disable-line react-hooks/exhaustive-deps
  const save = ids => {
    const next = mergeOrder(defaults, ids);
    setSaved(next);
    writeOrder(page, next);
    setOpen(false);
  };
  return { order, save, open, openDialog: () => setOpen(true), closeDialog: () => setOpen(false) };
}

export function CardOrderTrigger({ onClick, hero = false }) {
  const [slot, setSlot] = useState(null);
  useEffect(() => { setSlot(document.getElementById('soojus-page-actions')); }, []);
  const button = <button type="button" className="co-trigger" onClick={onClick}><GripVertical size={14}/>{t('layout.button')}</button>;
  if (slot) return createPortal(button, slot);
  return <div className={`co-triggerbar${hero ? ' hero' : ''}`}>{button}</div>;
}

export function CardOrderDialog(props) {
  if (!props.open) return null;
  return <CardOrderDialogBody {...props}/>;
}

function CardOrderDialogBody({ onClose, onSave, items, order, defaultOrder, pinned = [], notify }) {
  const dialogRef = useRef(null);
  const listRef = useRef(null);
  const rowRefs = useRef(new Map());
  const [draft, setDraft] = useState(() => mergeOrder(items.map(item => item.id), order));
  const [drag, setDrag] = useState(null);
  const [drop, setDrop] = useState(null);
  const titleId = useId();
  const byId = useMemo(() => new Map(items.map(item => [item.id, item])), [items]);
  const rows = draft.filter(id => byId.has(id));

  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, []);

  const move = (id, delta) => {
    const from = rows.indexOf(id), to = from + delta;
    if (from < 0 || to < 0 || to >= rows.length) return;
    setDraft(reorder(rows, from, to));
    setDrag(null); setDrop(null);
  };

  const startDrag = (event, id) => {
    if (drag || (event.button != null && event.button !== 0)) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    const from = rows.indexOf(id);
    setDrag({ id, pointerId: event.pointerId, startY: event.clientY, dy: 0, moved: false });
    setDrop(from);
  };

  const onPointerMove = event => {
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dy = event.clientY - drag.startY;
    const moved = drag.moved || Math.abs(dy) > 3;
    setDrag({ ...drag, dy, moved });
    const list = listRef.current;
    if (list) {
      const rect = list.getBoundingClientRect();
      if (event.clientY < rect.top + 36) list.scrollTop -= 12;
      else if (event.clientY > rect.bottom - 36) list.scrollTop += 12;
    }
    const others = rows.filter(item => item !== drag.id);
    let target = others.length;
    for (let index = 0; index < others.length; index++) {
      const element = rowRefs.current.get(others[index]);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      if (event.clientY < rect.top + rect.height / 2) { target = index; break; }
    }
    setDrop(target);
  };

  const endDrag = event => {
    if (!drag || (event?.pointerId != null && event.pointerId !== drag.pointerId)) return;
    if (drag.moved && drop != null) setDraft(moveToTarget(rows, drag.id, drop));
    setDrag(null); setDrop(null);
  };

  const cancelDrag = () => { setDrag(null); setDrop(null); };

  let dropTop = null;
  if (drag && drag.moved && drop != null) {
    const others = rows.filter(item => item !== drag.id);
    if (drop < others.length) {
      const element = rowRefs.current.get(others[drop]);
      if (element) dropTop = element.offsetTop;
    } else if (others.length) {
      const element = rowRefs.current.get(others[others.length - 1]);
      if (element) dropTop = element.offsetTop + element.offsetHeight;
    } else dropTop = 0;
  }

  return <dialog ref={dialogRef} className={`edit-dialog co-dialog${drag ? ' dragging' : ''}`} aria-labelledby={titleId}
    onCancel={event => { event.preventDefault(); onClose(); }}
    onClick={event => { if (event.target === dialogRef.current) onClose(); }}>
    <div className="co-head">
      <div>
        <h2 id={titleId}>{t('layout.title')}</h2>
        <p>{t('layout.hint')}</p>
      </div>
      <button type="button" className="co-close" aria-label={t('layout.close')} onClick={onClose}><X size={16}/></button>
    </div>

    <div className="co-list" ref={listRef}>
      {pinned.map((item, index) => <div className="co-row pinned" key={`pinned-${index}`}>
        <span className="co-grip locked"><Lock size={14}/></span>
        <div className="co-row-title"><b>{item.title}</b>{item.detail && <small>{item.detail}</small>}</div>
        <span className="co-pin">{t('layout.pinned')}</span>
      </div>)}
      {rows.map((id, index) => {
        const item = byId.get(id);
        return <div key={id} data-card-id={id}
          className={`co-row${drag?.id === id ? ' dragging' : ''}`}
          ref={element => { if (element) rowRefs.current.set(id, element); else rowRefs.current.delete(id); }}
          style={drag?.id === id ? { transform: `translateY(${drag.dy}px)` } : undefined}>
          <button type="button" className="co-grip" aria-label={t('layout.drag')} title={t('layout.drag')}
            onPointerDown={event => startDrag(event, id)}
            onPointerMove={onPointerMove}
            onPointerUp={endDrag}
            onPointerCancel={cancelDrag}><GripVertical size={16}/></button>
          <div className="co-row-title" onPointerDown={event => { if (event.pointerType === 'mouse') startDrag(event, id); }}
            onPointerMove={onPointerMove} onPointerUp={endDrag} onPointerCancel={cancelDrag}><b>{item.title}</b>{item.detail && <small>{item.detail}</small>}</div>
          <div className="co-arrows">
            <button type="button" className="co-arrow" aria-label={t('layout.moveUp')} title={t('layout.moveUp')} disabled={index === 0} onClick={() => move(id, -1)}><ChevronUp size={14}/></button>
            <button type="button" className="co-arrow" aria-label={t('layout.moveDown')} title={t('layout.moveDown')} disabled={index === rows.length - 1} onClick={() => move(id, 1)}><ChevronDown size={14}/></button>
          </div>
        </div>;
      })}
      {dropTop != null && <div className="co-drop" style={{ top: dropTop }}/>}
    </div>

    <div className="co-foot">
      <button type="button" className="text-button" onClick={() => { setDraft(defaultOrder.filter(id => byId.has(id))); setDrag(null); setDrop(null); }}>{t('layout.reset')}</button>
      <div className="co-foot-actions">
        <Button type="button" onClick={onClose}>{t('layout.cancel')}</Button>
        <Button kind="primary" type="button" onClick={() => { onSave(rows); notify?.(t('layout.saved')); }}>{t('layout.save')}</Button>
      </div>
    </div>
  </dialog>;
}
