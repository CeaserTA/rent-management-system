'use client';

import * as Dialog from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { useRef, type ReactNode } from 'react';
import { formatEnumLabel } from '@/lib/display';
import type { LeaseDetail } from '@/lib/leases-client';
import { Alert, Badge, Empty } from '../ui';

export type LeaseDetailTab = 'summary' | 'schedule' | 'documents' | 'history' | 'moveout';
export type LeaseTab = { id: LeaseDetailTab; label: string; count?: number };

export function LeaseDetailSheet({
  lease, loading, error, message, actions, tabs, activeTab, onTabChange, onClose, onRestoreFocus, children,
}: {
  lease: LeaseDetail | null;
  loading: boolean;
  error: string;
  message: string;
  actions: ReactNode;
  tabs: LeaseTab[];
  activeTab: LeaseDetailTab;
  onTabChange: (tab: LeaseDetailTab) => void;
  onClose: () => void;
  onRestoreFocus: () => void;
  children: ReactNode;
}) {
  const tabRefs = useRef<Partial<Record<LeaseDetailTab, HTMLButtonElement | null>>>({});
  return (
    <Dialog.Root open onOpenChange={(open) => !open && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay lease-sheet-overlay" />
        <Dialog.Content
          className="drawer lease-detail-sheet w-full sm:max-w-[680px]"
          onCloseAutoFocus={(event) => { event.preventDefault(); onRestoreFocus(); }}
          onEscapeKeyDown={(event) => {
            if ((document.activeElement as HTMLElement | null)?.closest('.app-action-menu:has([aria-expanded="true"])')) {
              event.preventDefault();
            }
          }}
        >
          <header className="lease-sheet-header">
            <div className="lease-sheet-title">
              <div className="min-w-0">
                <div className="inline-actions">
                  <Dialog.Title>{lease?.tenantName ?? 'Lease details'}</Dialog.Title>
                  {lease && <><Badge>{formatEnumLabel(lease.state)}</Badge><Badge tone="neutral">{lease.currency}</Badge></>}
                </div>
                <Dialog.Description>
                  {lease ? `${lease.propertyName} · ${lease.unitName}` : 'Review lease terms, schedule and history.'}
                </Dialog.Description>
              </div>
              <Dialog.Close asChild>
                <button type="button" className="icon-button lease-sheet-close" aria-label="Close lease details">
                  <X size={20} aria-hidden="true" />
                </button>
              </Dialog.Close>
            </div>
            {lease && actions}
            {lease && (
              <div className="app-detail-tabs lease-sheet-tabs overflow-x-auto" role="tablist" aria-label="Lease sections">
                {tabs.map(({ id, label, count }, index) => (
                  <button
                    key={id}
                    ref={(element) => { tabRefs.current[id] = element; }}
                    type="button"
                    role="tab"
                    id={`lease-tab-${id}`}
                    aria-controls={`lease-tabpanel-${id}`}
                    aria-selected={id === activeTab}
                    tabIndex={id === activeTab ? 0 : -1}
                    className={'app-detail-tab ' + (id === activeTab ? 'active' : '')}
                    onClick={() => onTabChange(id)}
                    onKeyDown={(event) => {
                      const target = event.key === 'Home' ? tabs[0]
                        : event.key === 'End' ? tabs[tabs.length - 1]
                        : event.key === 'ArrowRight' ? tabs[(index + 1) % tabs.length]
                        : event.key === 'ArrowLeft' ? tabs[(index - 1 + tabs.length) % tabs.length]
                        : undefined;
                      if (!target) return;
                      event.preventDefault();
                      onTabChange(target.id);
                      tabRefs.current[target.id]?.focus();
                    }}
                  >
                    {label}
                    {count !== undefined && <span className="invoice-tab-pill">{count}</span>}
                  </button>
                ))}
              </div>
            )}
          </header>
          <div className="lease-sheet-body">
            {error && <Alert tone="error">{error}</Alert>}
            {message && <Alert tone="success">{message}</Alert>}
            {lease ? children : loading ? (
              <div role="status" className="lease-stat-grid" aria-label="Loading lease details">
                {Array.from({ length: 4 }, (_, index) => <div key={index} className="lease-stat animate-pulse" aria-hidden="true" />)}
              </div>
            ) : <Empty title="Lease details unavailable" description="Close this panel and choose a lease from the list." />}
          </div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
