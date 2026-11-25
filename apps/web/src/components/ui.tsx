'use client';
import * as Dialog from '@radix-ui/react-dialog';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Download,
  FileText,
  Inbox,
  LoaderCircle,
  Search,
  X,
} from 'lucide-react';
import {
  Children,
  cloneElement,
  isValidElement,
  useId,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react';
export function Button({
  children,
  variant = 'primary',
  ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: 'primary' | 'secondary' | 'ghost' | 'danger';
}) {
  return (
    <button {...props} className={'button ' + variant + ' ' + (props.className ?? '')}>
      {children}
    </button>
  );
}
export function Badge({ children, tone }: { children: ReactNode; tone?: string }) {
  const text = String(children).toLowerCase();
  const color =
    tone ??
    (/active|verified|paid$|authorized|approved|closed|100|occupied/.test(text)
      ? 'green'
      : /overdue|failed|rejected|revoked|suspended|cancelled|canceled/.test(text)
        ? 'red'
        : /pending|draft|prospect|unknown|reserved|part paid|queued/.test(text)
          ? 'amber'
          : 'neutral');
  return <span className={'badge ' + color}>{children}</span>;
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const generated = useId();
  const controlId = 'field-' + generated;
  return (
    <div className="field">
      <label htmlFor={controlId}>{label}</label>
      {Children.map(children, (child, index) =>
        isValidElement(child) && index === 0
          ? cloneElement(
              child as React.ReactElement<{ id?: string; 'aria-describedby'?: string }>,
              { id: controlId, 'aria-describedby': hint ? controlId + '-hint' : undefined },
            )
          : child,
      )}
      {hint && <small id={controlId + '-hint'}>{hint}</small>}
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
  return <input {...props} />;
}
export function Form({
  children,
  onSubmit,
  submit = 'Save changes',
  onCancel,
  confirm,
}: {
  children: ReactNode;
  onSubmit: (f: FormData) => Promise<void> | void;
  submit?: string;
  onCancel: () => void;
  confirm?: string;
}) {
  const [error, setError] = useState(''),
    [busy, setBusy] = useState(false);
  async function send(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await onSubmit(new FormData(e.currentTarget));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'The change could not be saved.');
    } finally {
      setBusy(false);
    }
  }
  return (
    <form onSubmit={send}>
      <fieldset disabled={busy} className="form-fields">
        {children}
        {confirm && (
          <label className="confirm">
            <input type="checkbox" required />
            <span>{confirm}</span>
          </label>
        )}
        {error && (
          <div role="alert" className="alert error">
            <AlertCircle size={18} />
            {error}
          </div>
        )}
        <div className="form-actions">
          <Button variant="secondary" type="button" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="submit" disabled={busy}>
            {busy ? (
              <>
                <LoaderCircle className="spin" size={16} />
                Saving…
              </>
            ) : (
              submit
            )}
          </Button>
        </div>
      </fieldset>
    </form>
  );
}
export function Drawer({
  title,
  description,
  children,
  onClose,
  wide = false,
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
  title = 'No records found',
  description = 'Try another filter or create the first record.',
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
  placeholder = 'Search records…',
  filters,
  empty,
  defaultSort = 0,
}: {
  rows: T[];
  columns: Column<T>[];
  search?: boolean;
  placeholder?: string;
  filters?: ReactNode;
  empty?: string;
  defaultSort?: number;
}) {
  const [query, setQuery] = useState(''),
    [page, setPage] = useState(0),
    [sort, setSort] = useState(defaultSort),
    [desc, setDesc] = useState(false);
  useEffect(() => setPage(0), [query, rows.length]);
  const found = rows.filter((r) => JSON.stringify(r).toLowerCase().includes(query.toLowerCase()));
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
  const pages = Math.max(1, Math.ceil(found.length / 8)),
    current = Math.min(page, pages - 1),
    slice = found.slice(current * 8, current * 8 + 8);
  return (
    <div className="data-table">
      {(search || filters) && (
        <div className="table-toolbar">
          {search && (
            <label className="search-box">
              <Search size={17} />
              <input
                aria-label="Search records"
                placeholder={placeholder}
                value={query}
                onChange={(e) => setQuery(e.target.value)}
              />
            </label>
          )}
          <div className="table-filters">{filters}</div>
        </div>
      )}
      {!found.length ? (
        <Empty title={empty ?? 'No matching records'} description="Try another search or filter." />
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
                      aria-sort={i === sort ? (desc ? 'descending' : 'ascending') : undefined}
                    >
                      {c.value ? (
                        <button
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
                      ) : (
                        c.label
                      )}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {slice.map((r) => (
                  <tr key={r.id}>
                    {columns.map((c) => (
                      <td key={c.label} className={c.className}>
                        {c.render(r)}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="table-footer">
            <span>
              Showing {current * 8 + 1}–{Math.min((current + 1) * 8, found.length)} of{' '}
              {found.length}
            </span>
            <div>
              <Button
                variant="ghost"
                aria-label="Previous page"
                disabled={current === 0}
                onClick={() => setPage(current - 1)}
              >
                <ChevronLeft size={16} />
              </Button>
              <span>
                Page {current + 1} of {pages}
              </span>
              <Button
                variant="ghost"
                aria-label="Next page"
                disabled={current >= pages - 1}
                onClick={() => setPage(current + 1)}
              >
                <ChevronRight size={16} />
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
    <div className={'alert ' + tone} role={tone === 'error' ? 'alert' : tone === 'success' ? 'status' : undefined}>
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
    <div className="inline-actions">
      <Button variant="secondary" onClick={() => downloadCSV(name, rows)}>
        <Download size={16} />
        CSV
      </Button>
      <Button variant="secondary" onClick={() => window.print()}>
        <FileText size={16} />
        Print / PDF
      </Button>
    </div>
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
