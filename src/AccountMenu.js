import { useEffect, useRef, useState } from 'react';
export default function AccountMenu({ user, onSettings }) {
  const [open, setOpen] = useState(false), root = useRef(null), button = useRef(null);
  useEffect(() => { if (!open) return; const close = (event) => { if (!root.current?.contains(event.target)) setOpen(false); }; document.addEventListener('pointerdown', close); return () => document.removeEventListener('pointerdown', close); }, [open]);
  return <div className="account-menu" ref={root} onKeyDown={(event) => { if (event.key === 'Escape') { setOpen(false); button.current.focus(); } }}>
    <button type="button" className="account-name-button" ref={button} aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><strong>{user.displayName || user.username}</strong><span>{user.role === 'staff' ? 'Staff portal' : 'Provider portal'} ▾</span></button>
    {open && <div className="account-dropdown" role="menu" aria-label="Account menu"><button role="menuitem" onClick={() => { setOpen(false); onSettings(); }}>Settings</button></div>}
  </div>;
}
