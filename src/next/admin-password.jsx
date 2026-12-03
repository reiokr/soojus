import React, { useEffect, useId, useRef, useState } from 'react';
import { AlertCircle, KeyRound, ShieldCheck } from 'lucide-react';
import { t } from '../i18n/index.js';
import { Button } from '../ui.jsx';

// Ühine administraatori parooli dialoog kõigile pumba kirjutustele.
export default function AdminPasswordDialog({ open, onClose, onConfirm, busy, error, title, body, hint, confirmLabel, cancelLabel, backupNote, adminHint }) {
  const ref = useRef(null);
  const hintId = useId();
  const [password, setPassword] = useState('');
  useEffect(() => {
    if (!open) return undefined;
    const dialog = ref.current;
    if (dialog && !dialog.open) dialog.showModal();
    return () => { if (dialog?.open) dialog.close(); };
  }, [open]);
  useEffect(() => { if (!open) setPassword(''); }, [open]);
  if (!open) return null;
  const submit = event => { event.preventDefault(); if (password) onConfirm(password); };
  return <dialog ref={ref} className="edit-dialog circ-dialog" onCancel={event => { event.preventDefault(); onClose(); }} onClick={event => { if (event.target === ref.current) onClose(); }}>
    <form onSubmit={submit}>
      <div className="circ-dialog-head"><span className="circ-dialog-icon"><KeyRound size={20}/></span><div><h2>{title || t('circ.confirmTitle')}</h2><p>{body}</p></div></div>
      <p className="circ-backup-note"><ShieldCheck size={14}/>{backupNote || t('circ.backupNote')}</p>
      <label className="field"><span>{t('circ.password')}</span><input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} autoFocus aria-describedby={hintId}/></label>
      <small className="field-help" id={hintId}>{hint || t('circ.passwordHint')}</small>
      {adminHint && <p className="circ-admin-hint">{adminHint}</p>}
      {error && <p className="inline-error" role="alert"><AlertCircle size={15}/>{error}</p>}
      <div className="modal-actions"><Button type="button" onClick={onClose} disabled={busy}>{cancelLabel || t('circ.cancel')}</Button><Button kind="primary" type="submit" busy={busy} disabled={!password}>{confirmLabel || t('circ.confirm')}</Button></div>
    </form>
  </dialog>;
}
