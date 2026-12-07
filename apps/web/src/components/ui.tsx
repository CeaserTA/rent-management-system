'use client';
import * as Dialog from '@radix-ui/react-dialog';
import { createPortal } from 'react-dom';
import {
  AlertCircle,
  Calendar,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  Eye,
  EyeOff,
  FileText,
  Inbox,
  MoreHorizontal,
  RefreshCw,
  RotateCcw,
  Search,
  Upload,
  X,
} from 'lucide-react';
import {
  Children,
  cloneElement,
  createContext,
  isValidElement,
  useContext,
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
  type ReactNode,
} from 'react';
import { badgeToneFor, formatDate, isCompleteIsoDate } from '@/lib/display';
import { ApiFailure } from '@/lib/foundation-client';

const FormErrorsContext = createContext<Record<string, string>>({});

export function Button({
  children,
  variant = 'primary',
  disabledReason,
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
  disabledReason?: string;
}) {
  const effectiveTitle = props.disabled && disabledReason ? disabledReason : props.title;
  return (
    <button
      {...props}
      title={effectiveTitle}
      className={'button ' + variant + ' ' + (props.className ?? '')}
    >
      {children}
    </button>
  );
}

export function DisabledActionHint({
  disabled,
  reason,
  children,
}: {
  disabled: boolean;
  reason?: string;
  children: ReactNode;
}) {
  return (
    <div className="disabled-action-wrap">
      {children}
      {disabled && reason && <small className="button-disabled-hint">{reason}</small>}
    </div>
  );
}

export function RefreshButton({
  label,
  busy = false,
  disabled = false,
  onClick,
}: {
  label: string;
  busy?: boolean;
  disabled?: boolean;
  onClick: () => void;
}) {
  return (
    <Button
      type="button"
      variant="secondary"
      className="app-refresh-btn"
      aria-label={label}
      title={label}
      disabled={busy || disabled}
      onClick={onClick}
    >
      <RefreshCw size={17} className={busy ? 'spin' : ''} aria-hidden="true" />
    </Button>
  );
}

export interface ActionMenuItem {
  label: string;
  description?: string;
  icon?: ReactNode;
  tone?: 'default' | 'danger';
  disabled?: boolean;
  onSelect: () => void;
}

export function ActionMenu({
  label,
  ariaLabel,
  icon,
  items,
  variant = 'secondary',
  disabled = false,
  iconOnly = false,
  align = 'right',
  portal = false,
  keyboardFocus = false,
}: {
  label?: string;
  ariaLabel?: string;
  icon?: ReactNode;
  items: ActionMenuItem[];
  variant?: 'secondary' | 'ghost';
  disabled?: boolean;
  iconOnly?: boolean;
  align?: 'left' | 'right';
  portal?: boolean;
  keyboardFocus?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const menuRef = useRef<HTMLDivElement | null>(null);
  const [menuPosition, setMenuPosition] = useState<{top: number; left: number} | null>(null);
  const itemRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    if (!open) return;
    function onDocMouseDown(e: MouseEvent) {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node) && !menuRef.current?.contains(e.target as Node)) {
        setOpen(false);
      }
    }
    function onDocKeyDown(e: globalThis.KeyboardEvent) {
      if (e.key === 'Escape') {setOpen(false); wrapRef.current?.querySelector('button')?.focus();}
    }
    document.addEventListener('mousedown', onDocMouseDown);
    document.addEventListener('keydown', onDocKeyDown);
    return () => {
      document.removeEventListener('mousedown', onDocMouseDown);
      document.removeEventListener('keydown', onDocKeyDown);
    };
  }, [open]);
  useLayoutEffect(() => {
    if (!open || !portal) return;
    function place() {
      const bounds = wrapRef.current?.getBoundingClientRect();
      if (!bounds) return;
      const menuWidth = Math.min(245, window.innerWidth - 16);
      const menuHeight = items.length * 46 + 14;
      const top = window.innerHeight - bounds.bottom >= menuHeight + 8
        ? bounds.bottom + 6 : Math.max(8, bounds.top - menuHeight - 6);
      setMenuPosition({top, left: Math.max(8, Math.min(bounds.right - menuWidth, window.innerWidth - menuWidth - 8))});
    }
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {window.removeEventListener('resize', place); window.removeEventListener('scroll', place, true);};
  }, [open, portal, items.length]);
  useEffect(() => {
    if (!open || (!portal && !keyboardFocus)) return;
    const frame = requestAnimationFrame(() => itemRefs.current.find(item => item && !item.disabled)?.focus({preventScroll: true}));
    return () => cancelAnimationFrame(frame);
  }, [open, portal, keyboardFocus]);

  function onMenuKeyDown(e: ReactKeyboardEvent<HTMLDivElement>) {
    const enabledIndices = items
      .map((item, idx) => (!item.disabled ? idx : -1))
      .filter((idx) => idx >= 0);
    if (!enabledIndices.length) return;
    const currentIdx = itemRefs.current.findIndex((el) => el === document.activeElement);
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const pos = enabledIndices.indexOf(currentIdx);
      const next = enabledIndices[(pos + 1) % enabledIndices.length];
      itemRefs.current[next]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const pos = enabledIndices.indexOf(currentIdx);
      const next = enabledIndices[(pos - 1 + enabledIndices.length) % enabledIndices.length];
      itemRefs.current[next]?.focus();
    }
  }

  if (!items.length) return null;
  const menu = (<div ref={menuRef}
          style={portal ? {position: 'fixed', top: menuPosition?.top, left: menuPosition?.left, right: 'auto', zIndex: 100, maxWidth: 'calc(100vw - 16px)'} : undefined}
          className={'app-action-dropdown ' + (portal ? 'app-portalled-menu' : align === 'left' ? 'align-left-menu' : '')}
          role="menu"
          aria-label={ariaLabel ?? label ?? 'Actions'}
          onKeyDown={onMenuKeyDown}
        >
          {items.map((item, idx) => (
            <button
              key={item.label}
              ref={(el) => {
                itemRefs.current[idx] = el;
              }}
              type="button"
              role="menuitem"
              disabled={item.disabled}
              className={'app-action-item ' + (item.tone === 'danger' ? 'danger' : '')}
              onClick={() => {
                setOpen(false);
                if (keyboardFocus) wrapRef.current?.querySelector('button')?.focus({ preventScroll: true });
                item.onSelect();
              }}
            >
              {item.icon && <span className="app-action-item-icon">{item.icon}</span>}
              <span>
                <strong>{item.label}</strong>
                {item.description && <small>{item.description}</small>}
              </span>
            </button>
          ))}
        </div>);

  return (
    <div className="app-action-menu" ref={wrapRef}>
      <Button
        type="button"
        variant={variant}
        className={iconOnly ? 'app-more-btn' : ''}
        aria-label={ariaLabel ?? (iconOnly ? (label ?? 'More actions') : undefined)}
        title={ariaLabel ?? label}
        aria-haspopup="menu"
        aria-expanded={open}
        disabled={disabled}
        onClick={() => setOpen((prev) => !prev)}
        onKeyDown={(event) => {
          if (keyboardFocus && event.key === 'ArrowDown') {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        {iconOnly ? (
          (icon ?? <MoreHorizontal size={17} aria-hidden="true" />)
        ) : (
          <>
            {icon}
            {label}
            <ChevronDown size={15} aria-hidden="true" />
          </>
        )}
      </Button>
      {open && (portal ? menuPosition && createPortal(menu, document.body) : menu)}
    </div>
  );
}

export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const color = tone ?? badgeToneFor(String(children));
  return <span className={'badge ' + color}>{children}</span>;
}

export function Field({
  label,
  children,
  hint,
  error,
  fieldName,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
  error?: string;
  fieldName?: string;
}) {
  const generated = useId();
  const controlId = 'field-' + generated;
  const formErrors = useContext(FormErrorsContext);
  const firstChild = Children.toArray(children)[0];
  const childName =
    fieldName ??
    (isValidElement(firstChild)
      ? ((firstChild.props as { name?: string }).name ?? undefined)
      : undefined);
  const resolvedError = error ?? (childName ? formErrors[childName] : undefined);
  const describedBy = [
    hint ? controlId + '-hint' : null,
    resolvedError ? controlId + '-error' : null,
  ]
    .filter(Boolean)
    .join(' ') || undefined;
  return (
    <div className={'field' + (resolvedError ? ' field-has-error' : '')}>
      <label htmlFor={controlId}>{label}</label>
      {Children.map(children, (child, index) =>
        isValidElement(child) && index === 0
          ? cloneElement(
              child as React.ReactElement<{
                id?: string;
                'aria-describedby'?: string;
                'aria-invalid'?: boolean;
              }>,
              {
                id: controlId,
                'aria-describedby': describedBy,
                ...(resolvedError ? { 'aria-invalid': true } : {}),
              },
            )
          : child,
      )}
      {hint && <small id={controlId + '-hint'}>{hint}</small>}
      {resolvedError && (
        <small id={controlId + '-error'} className="field-error" role="alert">
          {resolvedError}
        </small>
      )}
    </div>
  );
}

export function Select(props: React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <span className="select-wrap">
      <select {...props} />
      <ChevronDown size={16} aria-hidden="true" />
    </span>
  );
}

export function Input(props: React.InputHTMLAttributes<HTMLInputElement>) {
  return props.type === 'password' ? <PasswordInput {...props} /> : <input {...props} />;
}

function PasswordInput(props: React.InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  return (
    <span className="password-input">
      <input {...props} type={visible ? 'text' : 'password'} />
      <button
        type="button"
        aria-label={visible ? 'Hide password' : 'Show password'}
        aria-controls={props.id}
        disabled={props.disabled}
        onClick={() => setVisible((current) => !current)}
      >
        {visible ? <EyeOff size={18} aria-hidden="true" /> : <Eye size={18} aria-hidden="true" />}
      </button>
    </span>
  );
}

export function DateInput({
  label,
  value,
  defaultValue,
  name,
  required,
  readOnly,
  min,
  max,
  placeholder = 'Select date',
  hint,
  disabled,
  onChange,
}: {
  label: string;
  value?: string;
  defaultValue?: string;
  name?: string;
  required?: boolean;
  readOnly?: boolean;
  min?: string;
  max?: string;
  placeholder?: string;
  hint?: string;
  disabled?: boolean;
  onChange?: (next: string) => void;
}) {
  const inputId = useId();
  const [internal, setInternal] = useState(defaultValue ?? '');
  const [focused, setFocused] = useState(false);
  const currentVal = value !== undefined ? value : internal;
  const displayValue =
    currentVal && isCompleteIsoDate(currentVal) ? formatDate(currentVal, false) : '';

  return (
    <div className="field app-date-field">
      <label htmlFor={inputId}>{label}</label>
      <div
        className={
          'app-date-box ' +
          (focused ? 'is-focused ' : '') +
          (currentVal ? 'has-value' : 'is-empty') +
          (disabled || readOnly ? ' is-disabled' : '')
        }
      >
        <input
          id={inputId}
          name={name}
          type="date"
          value={value !== undefined ? value : undefined}
          defaultValue={value === undefined ? defaultValue : undefined}
          required={required}
          readOnly={readOnly}
          min={min}
          max={max}
          disabled={disabled}
          aria-describedby={hint ? inputId + '-hint' : undefined}
          onFocus={() => setFocused(true)}
          onBlur={() => setFocused(false)}
          onClick={(e) => {
            if (readOnly || disabled) return;
            const el = e.currentTarget as HTMLInputElement & { showPicker?: () => void };
            try {
              el.showPicker?.();
            } catch {
              // Ignore browsers requiring explicit gesture context
            }
          }}
          onChange={(e) => {
            if (value === undefined) setInternal(e.target.value);
            onChange?.(e.target.value);
          }}
        />
        {!focused && (
          <span className="app-date-overlay" aria-hidden="true">
            <span className={displayValue ? 'app-date-text' : 'app-date-placeholder'}>
              {displayValue || placeholder}
            </span>
            <Calendar size={15} />
          </span>
        )}
      </div>
      {hint && <small id={inputId + '-hint'}>{hint}</small>}
    </div>
  );
}

export function DateRangeField({
  groupLabel = 'Date range',
  fromLabel = 'From',
  toLabel = 'To',
  fromValue,
  toValue,
  fromPlaceholder = 'Start date',
  toPlaceholder = 'End date',
  disabled = false,
  onFromChange,
  onToChange,
}: {
  groupLabel?: string;
  fromLabel?: string;
  toLabel?: string;
  fromValue: string;
  toValue: string;
  fromPlaceholder?: string;
  toPlaceholder?: string;
  disabled?: boolean;
  onFromChange: (next: string) => void;
  onToChange: (next: string) => void;
}) {
  return (
    <div className="app-date-range" role="group" aria-label={groupLabel}>
      <DateInput
        label={fromLabel}
        value={fromValue}
        placeholder={fromPlaceholder}
        disabled={disabled}
        onChange={onFromChange}
      />
      <span className="app-date-sep" aria-hidden="true">
        –
      </span>
      <DateInput
        label={toLabel}
        value={toValue}
        placeholder={toPlaceholder}
        disabled={disabled}
        onChange={onToChange}
      />
    </div>
  );
}

export function FilterBar({
  children,
  hasActiveFilters,
  onClearFilters,
  clearDisabled = false,
  warning,
}: {
  children: ReactNode;
  hasActiveFilters: boolean;
  onClearFilters: () => void;
  clearDisabled?: boolean;
  warning?: string;
}) {
  return (
    <div className="app-filter-wrap">
      <div className="app-filter-bar">
        {children}
        {hasActiveFilters && (
          <div className="app-filter-clear-wrap">
            <button
              type="button"
              className="text-link app-filter-clear-btn"
              disabled={clearDisabled}
              onClick={onClearFilters}
            >
              <RotateCcw size={14} aria-hidden="true" />
              Clear filters
            </button>
          </div>
        )}
      </div>
      {warning && (
        <p className="app-filter-warning" role="alert">
          {warning}
        </p>
      )}
    </div>
  );
}

export function FileUploadBox({
  label,
  hint = 'PDF, JPG or PNG file, up to 10 MB.',
  accept = '.pdf,.jpg,.jpeg,.png',
  chosenFile,
  busy = false,
  uploadLabel,
  uploadDisabled = false,
  disabledReason,
  onFileChange,
  onUpload,
}: {
  label: string;
  hint?: string;
  accept?: string;
  chosenFile: File | null;
  busy?: boolean;
  uploadLabel: string;
  uploadDisabled?: boolean;
  disabledReason?: string;
  onFileChange: (file: File | null) => void;
  onUpload: () => void;
}) {
  const inputId = useId();
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const isUploadDisabled = busy || !chosenFile || uploadDisabled;
  const effectiveReason =
    isUploadDisabled && !busy
      ? (disabledReason ?? (!chosenFile ? 'Choose a file first to enable upload.' : undefined))
      : undefined;

  return (
    <div
      className={'app-upload-box ' + (dragging ? 'is-dragging' : '')}
      onDragOver={(e) => {
        e.preventDefault();
        if (!busy) setDragging(true);
      }}
      onDragLeave={() => setDragging(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragging(false);
        if (busy) return;
        const f = e.dataTransfer.files?.[0] ?? null;
        if (f) onFileChange(f);
      }}
    >
      <div className="app-upload-meta">
        <label htmlFor={inputId} className="app-upload-label">
          {label}
        </label>
        <p className="app-upload-hint">
          {hint}{' '}
          <strong>
            {chosenFile ? `Selected: ${chosenFile.name}` : 'Drop a file here or choose a file.'}
          </strong>
        </p>
      </div>
      <input
        ref={inputRef}
        id={inputId}
        type="file"
        className="sr-only-file-input"
        accept={accept}
        disabled={busy}
        onChange={(e) => onFileChange(e.target.files?.[0] ?? null)}
      />
      <div className="app-upload-actions">
        <Button
          type="button"
          variant="secondary"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          Choose file
        </Button>
        <Button
          type="button"
          disabled={isUploadDisabled}
          disabledReason={effectiveReason}
          onClick={onUpload}
        >
          <Upload size={15} aria-hidden="true" />
          {busy ? 'Uploading…' : uploadLabel}
        </Button>
      </div>
      {effectiveReason && <small className="button-disabled-hint">{effectiveReason}</small>}
    </div>
  );
}

export function CopyReference({
  value,
  buttonLabel = 'Copy reference',
  revealLabel,
}: {
  value: string;
  buttonLabel?: string;
  revealLabel?: string;
}) {
  const [copied, setCopied] = useState(false);
  const [shown, setShown] = useState(false);

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 1800);
    } catch {
      setShown(true);
    }
  }

  return (
    <span className="app-copy-control">
      {revealLabel && (
        <span className="app-deemphasised-id" title={value}>
          {revealLabel}
        </span>
      )}
      <Button
        type="button"
        variant="secondary"
        className="app-compact-btn"
        onClick={() => void handleCopy()}
      >
        {copied ? <Check size={15} aria-hidden="true" /> : <Copy size={15} aria-hidden="true" />}
        {copied ? 'Copied' : buttonLabel}
      </Button>
      {!revealLabel && (
        <button
          type="button"
          className="text-link app-toggle-ref"
          aria-expanded={shown}
          onClick={() => setShown((s) => !s)}
        >
          {shown ? 'Hide ID' : 'Show ID'}
        </button>
      )}
      {shown && <code className="record-reference app-ref-code">{value}</code>}
    </span>
  );
}

export function Form({
  children,
  onSubmit,
  validate,
  submit = 'Save changes',
  secondarySubmit,
  submitVariant = 'primary',
  cancelLabel = 'Cancel',
  onCancel,
  confirm,
}: {
  children: ReactNode;
  onSubmit: (f: FormData, intent: 'primary' | 'secondary') => Promise<void> | void;
  validate?: (f: FormData) => Record<string, string> | null;
  submit?: string;
  secondarySubmit?: string;
  submitVariant?: 'primary' | 'danger';
  cancelLabel?: string;
  onCancel: () => void;
  confirm?: string;
}) {
  const [error, setError] = useState(''),
    [fieldErrors, setFieldErrors] = useState<Record<string, string>>({}),
    [busy, setBusy] = useState(false);
  const [hydrated,setHydrated]=useState(false);
  const saving = useRef(false);
  useEffect(()=>{setHydrated(true);},[]);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (saving.current) return;
    const formEl = e.currentTarget;
    const data = new FormData(formEl);
    if (validate) {
      const localErrors = validate(data);
      if (localErrors && Object.keys(localErrors).length > 0) {
        setFieldErrors(localErrors);
        setError('');
        const firstKey = Object.keys(localErrors)[0];
        formEl.querySelector<HTMLElement>(`[name="${firstKey}"]`)?.focus();
        return;
      }
    }
    saving.current = true;
    const submitter = (e.nativeEvent as SubmitEvent).submitter;
    const intent = submitter?.getAttribute('data-form-intent') === 'secondary' ? 'secondary' : 'primary';
    setBusy(true);
    setError('');
    setFieldErrors({});
    try {
      await onSubmit(data, intent);
    } catch (err) {
      if (err instanceof ApiFailure && err.fields && Object.keys(err.fields).length > 0) {
        setFieldErrors(err.fields);
        const firstKey = Object.keys(err.fields)[0];
        formEl.querySelector<HTMLElement>(`[name="${firstKey}"]`)?.focus();
      }
      setError(err instanceof Error ? err.message : 'The change could not be saved.');
    } finally {
      saving.current = false;
      setBusy(false);
    }
  }
  return (
    <FormErrorsContext.Provider value={fieldErrors}>
      <form
        method="post"
        onSubmit={send}
        onChange={(e) => {
          const name = (e.target as unknown as HTMLInputElement)?.name;
          if (name && fieldErrors[name]) {
            setFieldErrors((prev) => {
              const next = { ...prev };
              delete next[name];
              return next;
            });
          }
        }}
      >
        <fieldset disabled={busy || !hydrated} className="form-fields">
        {children}
        {confirm && (
          <label className="confirm">
            <input type="checkbox" required />
            {confirm}
          </label>
        )}
        {error && <Alert tone="error">{error}</Alert>}
        <div className="form-actions">
          <Button type="button" variant="secondary" onClick={onCancel}>
            {cancelLabel}
          </Button>
          <Button type="submit" variant={submitVariant}>{busy ? 'Saving…' : submit}</Button>
          {secondarySubmit && (
            <Button type="submit" variant="secondary" data-form-intent="secondary">{secondarySubmit}</Button>
          )}
        </div>
      </fieldset>
    </form>
    </FormErrorsContext.Provider>
  );
}

export function Drawer({
  title,
  description,
  children,
  onClose,
  wide,
}: {
  title: string;
  description?: string;
  children: ReactNode;
  onClose: () => void;
  wide?: boolean;
}) {
  return (
    <Dialog.Root open onOpenChange={(v) => !v && onClose()}>
      <Dialog.Portal>
        <Dialog.Overlay className="dialog-overlay" />
        <Dialog.Content className={'drawer ' + (wide ? 'wide' : '')}>
          <div className="drawer-heading">
            <div>
              <Dialog.Title>{title}</Dialog.Title>
              <Dialog.Description>
                {description ?? 'Changes are saved in this browser preview only.'}
              </Dialog.Description>
            </div>
            <Dialog.Close asChild>
              <button className="icon-button" aria-label="Close panel">
                <X size={20} />
              </button>
            </Dialog.Close>
          </div>
          <div className="drawer-content">{children}</div>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}

export function PageHeading({
  eyebrow,
  title,
  description,
  children,
}: {
  eyebrow?: string;
  title: string;
  description: string;
  children?: ReactNode;
}) {
  return (
    <div className="page-heading">
      <div>
        {eyebrow && <div className="eyebrow">{eyebrow}</div>}
        <h1>{title}</h1>
        <p>{description}</p>
      </div>
      <div className="heading-actions">{children}</div>
    </div>
  );
}

export function Card({
  title,
  subtitle,
  children,
  action,
  className = '',
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={'card ' + className}>
      {title && (
        <div className="card-heading">
          <div>
            <h2>{title}</h2>
            {subtitle && <p>{subtitle}</p>}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}

export function Empty({
  title = 'Nothing to show here yet',
  description = 'Items for this section will appear once recorded.',
  action,
}: {
  title?: string;
  description?: string;
  action?: ReactNode;
}) {
  return (
    <div className="empty">
      <div className="empty-icon">
        <Inbox size={27} />
      </div>
      <h3>{title}</h3>
      <p>{description}</p>
      {action}
    </div>
  );
}

export function Metric({
  label,
  value,
  detail,
  icon,
  tone = 'teal',
}: {
  label: string;
  value: ReactNode;
  detail: string;
  icon: ReactNode;
  tone?: string;
}) {
  return (
    <div className="metric">
      <div className="metric-top">
        <span>{label}</span>
        <div className={'metric-icon ' + tone}>{icon}</div>
      </div>
      <strong>{value}</strong>
      <p>{detail}</p>
    </div>
  );
}

export interface Column<T> {
  label: string;
  render: (row: T) => ReactNode;
  value?: (row: T) => string | number;
  className?: string;
}

export function DataTable<T extends { id: string }>({
  rows,
  columns,
  search = true,
  searchOnlyWhenPaginated = false,
  searchLabel,
  searchValue,
  clearSearchLabel,
  onClearFilters,
  resetPageKey,
  mobileSort = false,
  placeholder = 'Search records…',
  filters,
  empty,
  emptyDescription,
  hasActiveFilters = false,
  emptyAction,
  selectedId,
  onRowClick,
  pageSize = 10,
  hasMore = false,
  onLoadMore,
  defaultSort = 0,
  className = '',
}: {
  rows: T[];
  columns: Column<T>[];
  search?: boolean;
  searchOnlyWhenPaginated?: boolean;
  searchLabel?: string;
  searchValue?: (row: T) => string;
  clearSearchLabel?: string;
  onClearFilters?: () => void;
  resetPageKey?: string;
  mobileSort?: boolean;
  placeholder?: string;
  filters?: ReactNode;
  empty?: string;
  emptyDescription?: string;
  hasActiveFilters?: boolean;
  emptyAction?: ReactNode;
  selectedId?: string | null;
  onRowClick?: (row: T) => void;
  pageSize?: number;
  hasMore?: boolean;
  onLoadMore?: () => Promise<boolean | void> | boolean | void;
  defaultSort?: number;
  className?: string;
}) {
  const [query, setQuery] = useState(''),
    [page, setPage] = useState(0),
    [loadingMore, setLoadingMore] = useState(false),
    [sort, setSort] = useState(defaultSort),
    [desc, setDesc] = useState(false);
  const searchInputId = useId();
  useEffect(() => setPage(0), [query, resetPageKey]);
  const showSearch =
    search && (!searchOnlyWhenPaginated || rows.length > pageSize || query.length > 0);
  const found = showSearch
    ? rows.filter((r) => (searchValue ? searchValue(r) : JSON.stringify(r)).toLowerCase().includes(query.toLowerCase()))
    : [...rows];
  const value = columns[sort]?.value;
  if (value)
    found.sort((a, b) => {
      const av = value(a),
        bv = value(b);
      return (
        (typeof av === 'number' && typeof bv === 'number'
          ? av - bv
          : String(av).localeCompare(String(bv))) * (desc ? -1 : 1)
      );
    });
  const pages = Math.max(1, Math.ceil(found.length / pageSize)),
    current = Math.min(page, pages - 1),
    slice = found.slice(current * pageSize, current * pageSize + pageSize);

  const trimmedQuery = query.trim();
  const resolvedEmptyTitle = trimmedQuery
    ? `No results for '${trimmedQuery}'`
    : (empty ?? (hasActiveFilters ? 'No matching records' : 'Nothing recorded yet'));
  const resolvedEmptyDesc = trimmedQuery
    ? 'Check your spelling or clear the search to see all records.'
    : hasActiveFilters
      ? 'Clear or adjust the active filters above to broaden results.'
      : (emptyDescription ?? 'Records for this section appear here once added.');
  const resolvedEmptyAction = trimmedQuery ? (
    <Button type="button" variant="secondary" onClick={() => setQuery('')}>
      Clear search
    </Button>
  ) : (
    emptyAction
  );

  async function handleNext() {
    if (current < pages - 1) {
      setPage(current + 1);
      return;
    }
    if (hasMore && onLoadMore) {
      setLoadingMore(true);
      try {
        const res = await onLoadMore();
        if (res !== false) setPage(current + 1);
      } finally {
        setLoadingMore(false);
      }
    }
  }

  return (
    <div className={'data-table ' + className}>
      {(showSearch || filters) && (
        <div className="table-toolbar">
          {showSearch && (
            <div className="search-field-group">
              {searchLabel ? (
                <>
                  <label className="search-visible-label" htmlFor={searchInputId}>
                    {searchLabel}
                  </label>
                  <div className="search-box">
                    <Search size={17} aria-hidden="true" />
                    <input
                      id={searchInputId}
                      placeholder={placeholder}
                      value={query}
                      onChange={(e) => setQuery(e.target.value)}
                    />
                  </div>
                </>
              ) : (
                <label className="search-box" htmlFor={searchInputId}>
                  <Search size={17} aria-hidden="true" />
                  <input
                    id={searchInputId}
                    aria-label="Search records"
                    placeholder={placeholder}
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                  />
                </label>
              )}
            </div>
          )}
          {filters && <div className="table-filters">{filters}</div>}
          {mobileSort && <label className="table-mobile-sort">Sort tickets
            <select aria-label="Sort tickets" value={columns[sort]?.value ? sort + ':' + String(desc) : 'default'} onChange={event => {
              if (event.target.value === 'default') {setSort(defaultSort); setDesc(false);}
              else {const [index, direction] = event.target.value.split(':'); setSort(Number(index)); setDesc(direction === 'true');}
            }}>
              <option value="default">Newest tickets first</option>
              {columns.flatMap((column, index) => column.value ? [
                <option key={index + ':false'} value={index + ':false'}>{column.label} — ascending</option>,
                <option key={index + ':true'} value={index + ':true'}>{column.label} — descending</option>,
              ] : [])}
            </select>
          </label>}
          {clearSearchLabel && (query || hasActiveFilters) && <Button type="button" variant="ghost" onClick={() => { setQuery(''); onClearFilters?.(); }}>{clearSearchLabel}</Button>}
        </div>
      )}
      {!found.length ? (
        <Empty
          title={resolvedEmptyTitle}
          description={resolvedEmptyDesc}
          action={resolvedEmptyAction}
        />
      ) : (
        <>
          <div
            className="table-scroll"
            tabIndex={0}
            role="region"
            aria-label={columns.map((c) => c.label).join(', ') + ' table'}
          >
            <table>
              <thead>
                <tr>
                  {columns.map((c, i) => (
                    <th
                      key={c.label}
                      scope="col"
                      className={c.className}
                      aria-sort={i === sort && c.value ? (desc ? 'descending' : 'ascending') : undefined}
                    >
                      {c.value ? (
                        <>
                        {mobileSort && <span className="table-mobile-heading">{c.label}</span>}
                        <button
                          className={mobileSort ? 'table-sort-desktop' : undefined}
                          type="button"
                          onClick={() => {
                            if (i === sort) setDesc(!desc);
                            else {
                              setSort(i);
                              setDesc(false);
                            }
                          }}
                        >
                          {c.label}
                          <ChevronDown size={12} />
                        </button>
                        </>
                      ) : (
                        c.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => {
                  const isSelected = Boolean(selectedId && r.id === selectedId);
                  return (
                    <tr
                      key={r.id}
                      className={
                        (isSelected ? 'row-selected ' : '') + (onRowClick ? 'row-clickable' : '')
                      }
                      data-selected={isSelected ? 'true' : undefined}
                      onClick={
                        onRowClick
                          ? (event) => {
                              const target = event.target as HTMLElement | null;
                              if (target?.closest('button,a,input,select,label,[role="menuitem"]'))
                                return;
                              onRowClick(r);
                            }
                          : undefined
                      }
                    >
                      {columns.map((c) => (
                        <td key={c.label} className={c.className} data-label={c.label}>
                          {c.render(r)}
                        </td>
                      ))}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing {current * pageSize + 1}–{Math.min((current + 1) * pageSize, found.length)} of{' '}
              {found.length}
              {hasMore && !trimmedQuery ? '+' : ''}
            </span>
            <div className="table-pager">
              <Button
                type="button"
                variant="secondary"
                className="table-pager-btn"
                aria-label="Previous page"
                disabledReason={loadingMore ? 'Loading records…' : 'You are on the first page'}
                disabled={current === 0 || loadingMore}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={15} aria-hidden="true" />
                Previous
              </Button>
              <Button
                type="button"
                variant="secondary"
                className="table-pager-btn"
                aria-label="Next page"
                disabledReason={loadingMore ? 'Loading records…' : 'You are on the last page'}
                disabled={(current >= pages - 1 && (!hasMore || Boolean(trimmedQuery))) || loadingMore}
                onClick={() => void handleNext()}
              >
                {loadingMore ? 'Loading…' : 'Next'}
                <ChevronRight size={15} aria-hidden="true" />
              </Button>
            </div>
          </div>
        </>
      )}
    </div>
  );
}

export function KV({ items }: { items: [string, ReactNode][] }) {
  return (
    <dl className="key-values">
      {items.map(([k, v]) => (
        <div key={k}>
          <dt>{k}</dt>
          <dd>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function Alert({
  children,
  tone = 'info',
}: {
  children: ReactNode;
  tone?: 'info' | 'error' | 'success';
}) {
  return (
    <div
      className={'alert ' + tone}
      role={tone === 'error' ? 'alert' : tone === 'success' ? 'status' : undefined}
    >
      {tone === 'success' ? <CheckCircle2 size={18} /> : <AlertCircle size={18} />}
      <div>{children}</div>
    </div>
  );
}

export function FilePicker({
  onChange,
  label = 'Attach sample evidence',
}: {
  onChange: (files: { name: string; size: number; type: string }[]) => void;
  label?: string;
}) {
  const [names, setNames] = useState<string[]>([]);
  return (
    <Field
      label={label}
      hint="PDF, JPG or PNG, up to 10 MB each. Preview stores filenames only; no file is uploaded."
    >
      <input
        type="file"
        accept=".pdf,.jpg,.jpeg,.png"
        multiple
        onChange={(e) => {
          const files = [...(e.target.files ?? [])];
          if (files.some((f) => !/\.(pdf|jpe?g|png)$/i.test(f.name))) {
            e.target.setCustomValidity('Choose PDF, JPG or PNG files.');
            e.target.reportValidity();
            return;
          }
          if (files.some((f) => f.size > 10 * 1024 * 1024)) {
            e.target.setCustomValidity('Each file must be 10 MB or smaller.');
            e.target.reportValidity();
            return;
          }
          e.target.setCustomValidity('');
          setNames(files.map((f) => f.name));
          onChange(files.map((f) => ({ name: f.name, size: f.size, type: f.type })));
        }}
      />
      {names.map((n) => (
        <small key={n}>
          <FileText size={13} />
          {n} · local metadata
        </small>
      ))}
    </Field>
  );
}

export function downloadCSV(name: string, rows: (string | number)[][]) {
  const text = rows
    .map((row) =>
      row
        .map((v) => {
          const s = String(v);
          return '"' + (/^[=+\-@\t\r]/.test(s) ? "'" : '') + s.replaceAll('"', '""') + '"';
        })
        .join(','),
    )
    .join('\r\n');
  const blob = new Blob(['\ufeff' + text], { type: 'text/csv;charset=utf-8;' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = name + '.csv';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export function ExportButtons({ name, rows }: { name: string; rows: (string | number)[][] }) {
  return (
    <ActionMenu
      label="Export"
      ariaLabel="Export records"
      icon={<Download size={16} aria-hidden="true" />}
      items={[
        {
          label: 'CSV',
          description: 'Download spreadsheet',
          icon: <Download size={15} aria-hidden="true" />,
          onSelect: () => downloadCSV(name, rows),
        },
        {
          label: 'Print / PDF',
          description: 'Print or save as PDF',
          icon: <FileText size={15} aria-hidden="true" />,
          onSelect: () => window.print(),
        },
      ]}
    />
  );
}

export function Checklist({ items }: { items: string[] }) {
  return (
    <div className="policy-list">
      {items.map((t) => (
        <div key={t}>
          <Check size={17} />
          <span>{t}</span>
        </div>
      ))}
    </div>
  );
}

export {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  LogoutConfirmDialog,
} from './ui/alert-dialog';
export { SideAlert } from './ui/side-alert';
