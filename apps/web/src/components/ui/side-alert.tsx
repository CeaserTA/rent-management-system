'use client';
import { CheckCircle2, X } from 'lucide-react';
import { useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

export function SideAlert({
  children,
  title = 'Success',
  onClose,
  duration = 5000,
}: {
  children: ReactNode;
  title?: string;
  onClose?: () => void;
  duration?: number;
}) {
  const [mounted, setMounted] = useState(false);
  const [dismissed, setDismissed] = useState(false);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    setDismissed(false);
  }, [children]);

  useEffect(() => {
    if (dismissed || paused || duration <= 0) return;
    const timer = window.setTimeout(() => {
      if (onClose) onClose();
      else setDismissed(true);
    }, duration);
    return () => window.clearTimeout(timer);
  }, [children, dismissed, paused, duration, onClose]);

  if (!children || dismissed) return null;

  const content = (
    <div
      className="side-alert-viewport"
      role="status"
      aria-live="polite"
      onMouseEnter={() => setPaused(true)}
      onMouseLeave={() => setPaused(false)}
    >
      <div className="side-alert side-alert-success">
        <span className="side-alert-icon" aria-hidden="true">
          <CheckCircle2 size={18} />
        </span>
        <div className="side-alert-body">
          <strong className="side-alert-title">{title}</strong>
          <div className="side-alert-description">{children}</div>
        </div>
        <button
          type="button"
          className="side-alert-close"
          aria-label="Dismiss notification"
          onClick={() => {
            if (onClose) onClose();
            else setDismissed(true);
          }}
        >
          <X size={16} />
        </button>
      </div>
    </div>
  );

  return mounted ? createPortal(content, document.body) : null;
}
