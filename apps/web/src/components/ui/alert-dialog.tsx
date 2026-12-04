'use client';
import * as Dialog from '@radix-ui/react-dialog';
import { LoaderCircle, LogOut } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Button } from '../ui';

export function AlertDialog({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      {children}
    </Dialog.Root>
  );
}

export function AlertDialogContent({
  children,
  className = '',
  onCloseAutoFocus,
}: {
  children: ReactNode;
  className?: string;
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dialog.Portal>
      <Dialog.Overlay className="alert-dialog-overlay" />
      <Dialog.Content
        role="alertdialog"
        className={'alert-dialog-content ' + className}
        onCloseAutoFocus={onCloseAutoFocus}
        onPointerDownOutside={(event) => event.preventDefault()}
      >
        {children}
      </Dialog.Content>
    </Dialog.Portal>
  );
}

export function AlertDialogHeader({ children }: { children: ReactNode }) {
  return <div className="alert-dialog-header">{children}</div>;
}

export function AlertDialogTitle({ children }: { children: ReactNode }) {
  return <Dialog.Title className="alert-dialog-title">{children}</Dialog.Title>;
}

export function AlertDialogDescription({ children }: { children: ReactNode }) {
  return (
    <Dialog.Description className="alert-dialog-description">{children}</Dialog.Description>
  );
}

export function AlertDialogFooter({ children }: { children: ReactNode }) {
  return <div className="alert-dialog-footer">{children}</div>;
}

export function AlertDialogCancel({
  children = 'Cancel',
  disabled = false,
}: {
  children?: ReactNode;
  disabled?: boolean;
}) {
  return (
    <Dialog.Close asChild>
      <Button type="button" variant="secondary" disabled={disabled}>
        {children}
      </Button>
    </Dialog.Close>
  );
}

export function AlertDialogAction({
  children,
  onClick,
  disabled = false,
  variant = 'danger',
}: {
  children: ReactNode;
  onClick: () => void | Promise<void>;
  disabled?: boolean;
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <Button type="button" variant={variant} disabled={disabled} onClick={onClick}>
      {children}
    </Button>
  );
}

export function LogoutConfirmDialog({
  open,
  onOpenChange,
  onConfirm,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConfirm: () => Promise<void> | void;
}) {
  const [busy, setBusy] = useState(false);

  async function handleConfirm() {
    setBusy(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } finally {
      setBusy(false);
    }
  }

  return (
    <AlertDialog open={open} onOpenChange={(next) => !busy && onOpenChange(next)}>
      <AlertDialogContent>
        <AlertDialogHeader>
          <div className="alert-dialog-icon" aria-hidden="true">
            <LogOut size={20} />
          </div>
          <div>
            <AlertDialogTitle>Sign out of your account?</AlertDialogTitle>
            <AlertDialogDescription>
              You will be signed out of this session and returned to the sign-in screen. Any
              unsaved changes will be lost.
            </AlertDialogDescription>
          </div>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction variant="danger" disabled={busy} onClick={() => void handleConfirm()}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={16} />
                Signing out…
              </>
            ) : (
              'Sign out'
            )}
          </AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
