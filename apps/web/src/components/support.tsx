'use client';
import {useEffect, useState, type FormEvent} from 'react';
import {ArrowLeft, CheckCircle2, Clock3, Ticket, Send} from 'lucide-react';
import {supportClient, type SupportMessage, type SupportReply, type SupportStatus, type SupportReplyResult} from '@/lib/support-client';
import {formatDateTime} from '@/lib/display';
import {ActionMenu, Alert, AlertDialog, AlertDialogContent, AlertDialogHeader, AlertDialogTitle, AlertDialogDescription, AlertDialogFooter, AlertDialogCancel, Badge, Button, Card, CopyReference, DataTable, DisabledActionHint, Field, Metric, PageHeading} from './ui';

const statuses: SupportStatus[] = ['pending', 'in_progress', 'solved'];
const statusLabel: Record<SupportStatus, string> = {pending: 'Pending', in_progress: 'In progress', solved: 'Solved'};
const ticketNumber = (value: string) => 'SUP-' + String(value).padStart(6, '0');
function TicketStatus({status}: {status: SupportStatus}) {
  return <Badge tone={status === 'solved' ? 'green' : status === 'pending' ? 'amber' : 'neutral'}>{statusLabel[status]}</Badge>;
}

export function LandlordSupport({accountId}: {accountId: string}) {
  const [subject, setSubject] = useState('');
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [sent, setSent] = useState('');
  const [historyVersion, setHistoryVersion] = useState(0);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!subject.trim() || !message.trim() || busy) return;
    setBusy(true); setError(''); setSent('');
    try {
      const result = await supportClient.send(accountId, message.trim(), subject.trim());
      setSubject(''); setMessage(''); setSent(result.ticketNumber ? 'Your ticket ' + ticketNumber(result.ticketNumber) + ' has been sent to support.' : 'Your message has been sent to the platform admin.');
      setHistoryVersion(value => value + 1);
    } catch (error) {setError((error as Error).message);}
    finally {setBusy(false);}
  }
  const disabledReason = busy ? 'Sending your message…' : !subject.trim() ? 'Add a subject to send' : 'Type a message to send';
  return <div className="support-tickets-page support-landlord-page">
    <Card title="Contact support" className="landlord-support">
      <div className="support-body">
        <p className="muted">For support, feedback or an inquiry, send us a message below.</p>
        <form onSubmit={send}><fieldset className="form-fields" disabled={busy}>
          <Field label="Subject"><input name="subject" required maxLength={160} value={subject} placeholder="What do you need help with?" onChange={event => {setSubject(event.target.value); setSent('');}} /></Field>
          <Field label="Your message" hint="We usually reply within 24 hours"><textarea name="message" required maxLength={4000} rows={5} value={message} placeholder="Describe the issue so our team can help." onChange={event => {setMessage(event.target.value); setSent('');}} /></Field>
          {error && <Alert tone="error">{error}</Alert>}{sent && <Alert tone="success">{sent}</Alert>}
          <div className="form-actions"><DisabledActionHint disabled={busy || !subject.trim() || !message.trim()} reason={disabledReason}>
            <Button type="submit" disabled={busy || !subject.trim() || !message.trim()} disabledReason={disabledReason}><Send size={16} aria-hidden="true" />{busy ? 'Sending…' : 'Send message'}</Button>
          </DisabledActionHint></div>
        </fieldset></form>
      </div>
    </Card>
    <LandlordSupportHistory key={accountId} accountId={accountId} version={historyVersion} />
  </div>;
}

export function PlatformSupportInbox() {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const [selected, setSelected] = useState<string | null>(null);
  const [filter, setFilter] = useState<SupportStatus | 'all'>('all');
  const [actionBusy, setActionBusy] = useState(false);
  const [deleting, setDeleting] = useState<SupportMessage | null>(null);
  const [deleteError, setDeleteError] = useState('');
  useEffect(() => {
    let current = true;
    setBusy(true); setError(''); setMessages([]); setAfter(null);
    supportClient.inbox().then(page => {if(current) {setMessages(page.items); setAfter(page.nextAfter);}})
      .catch(error => {if(current) setError(error.message);}).finally(() => {if(current) setBusy(false);});
    return () => {current = false;};
  }, [retry]);
  const item = messages.find(message => message.id === selected);
  const count = (status: SupportStatus) => messages.filter(message => message.status === status).length;
  async function changeStatus(message: SupportMessage, status: SupportStatus) {
    setActionBusy(true); setError('');
    try {
      const result = await supportClient.status(message.id, status, message.version);
      setMessages(old => old.map(row => row.id === message.id && result.version >= row.version ? {...row, status: result.status, version: result.version} : row));
    } catch (error) {setError((error as Error).message);}
    finally {setActionBusy(false);}
  }
  async function remove() {
    if (!deleting || actionBusy) return;
    setActionBusy(true); setDeleteError('');
    try {
      await supportClient.delete(deleting.id, deleting.version);
      setMessages(old => old.filter(row => row.id !== deleting.id));
      if (selected === deleting.id) setSelected(null);
      setDeleting(null);
    } catch (error) {setDeleteError((error as Error).message);}
    finally {setActionBusy(false);}
  }
  return <section className="support-tickets-page support-inbox-page" aria-label="Support inbox">
    <PageHeading title="Support messages" description="Review landlord tickets and help resolve their inquiries.">
      <Button variant="secondary" disabled={busy || actionBusy} disabledReason="Wait for the current request to finish" onClick={() => setRetry(value => value + 1)}>Refresh messages</Button>
    </PageHeading>
    {error && <Alert tone="error">{error}</Alert>}
    {busy && <p role="status">Loading messages…</p>}
    {item && <>
      <Button variant="ghost" className="support-ticket-back" onClick={() => setSelected(null)}><ArrowLeft size={16} aria-hidden="true" />Back to tickets</Button>
      <div className="support-ticket-reader">
        <Card title={ticketNumber(item.ticketNumber) + ' · ' + item.subject} className="support-ticket-thread">
          <article className="support-body support-detail">
            <div className="support-thread-summary"><TicketStatus status={item.status} /><span className="muted">{item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}</span></div>
            <MessageBubble item={item} />
            <SupportConversation key={item.id} messageId={item.id} onReplied={result => setMessages(old => old.map(row => row.id === item.id ? {...row, status: result.version >= row.version ? result.status : row.status, version: Math.max(row.version, result.version), replyCount: Math.max(row.replyCount, result.replyCount)} : row))} />
          </article>
        </Card>
        <Card title="Ticket details" className="support-ticket-details"><div className="support-body">
          <dl className="support-ticket-facts">
            <div><dt>Requested by</dt><dd>{item.senderName}</dd></div>
            <div><dt>Email</dt><dd className="support-email" title={item.senderEmail}>{item.senderEmail}</dd></div>
            <div><dt>Ticket ID</dt><dd><CopyReference value={ticketNumber(item.ticketNumber)} revealLabel={ticketNumber(item.ticketNumber)} buttonLabel="Copy" /></dd></div>
            <div><dt>Account</dt><dd><AccountHeading item={item} /></dd></div>
            <div><dt>Created</dt><dd><time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></dd></div>
          </dl>
          <Field label="Ticket status"><select value={item.status} disabled={actionBusy} title={actionBusy ? 'Wait for the current action to finish' : undefined} onChange={event => void changeStatus(item, event.target.value as SupportStatus)}>{statuses.map(status => <option key={status} value={status}>{statusLabel[status]}</option>)}</select></Field>
          <p className="muted support-ticket-note">The first reply moves a pending ticket to In progress. Mark it Solved when the issue is resolved.</p>
          <ActionMenu label="Ticket actions" disabled={actionBusy} items={[
            {label: 'Mark as solved', disabled: item.status === 'solved', onSelect: () => void changeStatus(item, 'solved')},
            {label: 'Delete', tone: 'danger', onSelect: () => {setDeleteError(''); setDeleting(item);}},
          ]} />
        </div></Card>
      </div>
    </>}
    <div hidden={Boolean(item)}>
      <div className="metrics-grid three support-ticket-metrics">
        <Metric label="Loaded tickets" value={messages.length.toLocaleString('en-GB')} detail="Tickets included in search and filters" icon={<Ticket size={20} aria-hidden="true" />} />
        <Metric label="Pending tickets" value={count('pending').toLocaleString('en-GB')} detail="Awaiting the support team's attention" tone="amber" icon={<Clock3 size={20} aria-hidden="true" />} />
        <Metric label="Solved tickets" value={count('solved').toLocaleString('en-GB')} detail="Marked solved by the support team" tone="green" icon={<CheckCircle2 size={20} aria-hidden="true" />} />
      </div>
      <Card title="Support tickets" className="support-ticket-table-card">
        <p className="support-ticket-list-description muted">{after ? 'Search, filters and counts cover loaded tickets. Load more to include older tickets.' : 'Search and review your support tickets.'}</p>
        <DataTable rows={filter === 'all' ? messages : messages.filter(row => row.status === filter)} pageSize={25} mobileSort className="support-ticket-table"
          searchLabel="Search tickets" placeholder="Ticket ID, sender, account or subject"
          searchValue={row => [ticketNumber(row.ticketNumber), row.senderName, row.senderEmail, row.accountName, row.subject, row.message].join(' ')}
          clearSearchLabel="Clear filters" hasActiveFilters={filter !== 'all'} resetPageKey={filter} onClearFilters={() => setFilter('all')}
          empty="No support tickets yet" emptyDescription="Tickets sent by landlords will appear here."
          emptyAction={filter !== 'all' ? <Button variant="secondary" onClick={() => setFilter('all')}>Clear filters</Button> : undefined}
          filters={<div className="support-ticket-filters" aria-label="Filter tickets by status">{(['all', ...statuses] as const).map(status => <Button key={status} variant="ghost" aria-pressed={filter === status} onClick={() => setFilter(status)}>{status === 'all' ? 'All' : statusLabel[status]} <span>{status === 'all' ? messages.length : count(status)}</span></Button>)}</div>}
          columns={[
            {label: 'Ticket ID', render: row => <Button className="support-ticket-id" variant="ghost" onClick={() => setSelected(row.id)}>{ticketNumber(row.ticketNumber)}</Button>},
            {label: 'Requested by', render: row => <div className="support-ticket-person"><span className="support-ticket-avatar" aria-hidden="true">{row.senderName.split(' ').map(part => part[0]).join('').slice(0,2)}</span><span><strong>{row.senderName}</strong><small className="support-email muted" title={row.senderEmail}>{row.senderEmail}</small></span></div>},
            {label: 'Subject', render: row => <div className="support-ticket-subject"><strong title={row.subject}>{row.subject}</strong><small className="muted" title={row.accountName}>{row.accountName}</small><small className="muted">{row.replyCount} {row.replyCount === 1 ? 'reply' : 'replies'}</small></div>},
            {label: 'Created', value: row => Date.parse(row.createdAt), render: row => <time dateTime={row.createdAt}>{formatDateTime(row.createdAt)}</time>},
            {label: 'Status', value: row => statuses.indexOf(row.status), render: row => <TicketStatus status={row.status} />},
            {label: 'Actions', render: row => <ActionMenu iconOnly portal variant="ghost" ariaLabel={'Actions for ' + ticketNumber(row.ticketNumber)} disabled={actionBusy} items={[
              {label: 'Reply', onSelect: () => setSelected(row.id)},
              {label: 'Mark as solved', disabled: row.status === 'solved', onSelect: () => void changeStatus(row, 'solved')},
              {label: 'Delete', tone: 'danger', onSelect: () => {setDeleteError(''); setDeleting(row);}},
            ]} />},
          ]} />
      </Card>
      {after && <div className="support-ticket-load"><Button variant="secondary" disabled={busy} disabledReason="Messages are loading" onClick={async () => {
        setBusy(true); setError('');
        try {const page = await supportClient.inbox(after); setMessages(old => [...old, ...page.items]); setAfter(page.nextAfter);}
        catch(error) {setError((error as Error).message);} finally {setBusy(false);}
      }}>Load more messages</Button></div>}
    </div>
    <AlertDialog open={Boolean(deleting)} onOpenChange={open => {if (!open && !actionBusy) setDeleting(null);}}>
      <AlertDialogContent><AlertDialogHeader><div><AlertDialogTitle>Delete {deleting ? ticketNumber(deleting.ticketNumber) : 'ticket'}?</AlertDialogTitle><AlertDialogDescription>This removes the ticket from both Support lists. The conversation and audit history are retained. You cannot undo this here.</AlertDialogDescription></div></AlertDialogHeader>
        {deleteError && <Alert tone="error">{deleteError}</Alert>}
        <AlertDialogFooter><AlertDialogCancel disabled={actionBusy} /><Button variant="danger" disabled={actionBusy} disabledReason="Deleting the ticket" onClick={() => void remove()}>{actionBusy ? 'Deleting…' : 'Delete ticket'}</Button></AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </section>;
}

function LandlordSupportHistory({accountId, version}: {accountId: string; version: number}) {
  const [messages, setMessages] = useState<SupportMessage[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [after, setAfter] = useState<string | null>(null);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  useEffect(() => {
    let current = true;
    setBusy(true); setError(''); setMessages([]); setAfter(null);
    supportClient.own(accountId).then(page => {if(current) {
      setMessages(page.items); setAfter(page.nextAfter);
      setSelected(old => page.items.some(item => item.id === old) ? old : null);
    }}).catch(error => {if(current) setError(error.message);}).finally(() => {if(current) setBusy(false);});
    return () => {current = false;};
  }, [accountId, version, retry]);
  return <section className="support-history" aria-label="Your support messages">
    <Card title="Your tickets" action={<Button variant="secondary" disabled={busy} disabledReason="Messages are loading" onClick={() => setRetry(value => value + 1)}>Refresh messages</Button>}>
      {busy && <p className="support-body" role="status">Loading your tickets…</p>}
      {error && <div className="support-body"><Alert tone="error">{error}</Alert></div>}
      <DataTable rows={messages} search={false} pageSize={10} selectedId={selected} className="support-list-table support-landlord-list"
        empty="No messages yet" emptyDescription="Send us a message above and our team will reply here."
        columns={[{label: 'Your tickets', render: item => <article className="support-body support-history-item">
          <div className="support-landlord-ticket-heading"><div><strong>{item.subject}</strong><small className="muted">{ticketNumber(item.ticketNumber)} · <time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></small></div><TicketStatus status={item.status} /></div>
          <div className="support-row-action"><small className="muted">{item.replyCount} {item.replyCount === 1 ? 'reply' : 'replies'}</small><Button variant="ghost" aria-expanded={selected === item.id} onClick={() => setSelected(old => old === item.id ? null : item.id)}>{selected === item.id ? 'Close conversation' : 'View replies'}</Button></div>
          {selected === item.id && <><MessageBubble item={item} own /><SupportConversation key={item.id + ':' + retry} messageId={item.id} accountId={accountId} /></>}
        </article>}]} />
      {after && <div className="support-body"><Button variant="secondary" disabled={busy} disabledReason="Messages are loading" onClick={async () => {
        setBusy(true); setError('');
        try {const page = await supportClient.own(accountId, after); setMessages(old => [...old, ...page.items]); setAfter(page.nextAfter);}
        catch(error) {setError((error as Error).message);} finally {setBusy(false);}
      }}>Load more messages</Button></div>}
    </Card>
  </section>;
}

function SupportConversation({ messageId, accountId, onReplied }: {messageId: string; accountId?: string; onReplied?: (result: SupportReplyResult) => void}) {
  const [replies, setReplies] = useState<SupportReply[]>([]);
  const [after, setAfter] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [draft, setDraft] = useState('');
  const [sent, setSent] = useState(false);
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);
  const platform = !accountId;
  useEffect(() => {
    let current = true;
    setLoading(true); setError(''); setReplies([]); setAfter(null);
    supportClient.replies(messageId, accountId).then(page => {
      if(current) { setReplies(page.items); setAfter(page.nextAfter); }
    }).catch(error => { if(current) setError(error.message); }).finally(() => { if(current) setLoading(false); });
    return () => { current = false; };
  }, [messageId, accountId, retry]);
  async function send(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if(!draft.trim() || sending) return;
    setSending(true); setError(''); setSent(false);
    try {
      const result = await supportClient.reply(messageId, draft.trim());
      if (result.status) onReplied?.(result);
      setDraft(''); setSent(true); setRetry(value => value + 1);
    } catch(error) { setError((error as Error).message); }
    finally { setSending(false); }
  }
  return <div className="support-conversation" role="region" aria-label="Support conversation">
    <div className="between support-replies-heading"><div><h3>Admin replies</h3>
      {!loading && !error && <div className="support-thread-status"><small className="muted">{replies.length}{after ? ' loaded' : ''} {replies.length === 1 ? 'reply' : 'replies'}</small></div>}
      </div>
      <Button variant="ghost" disabledReason={sending ? 'Wait for the reply to send' : 'Replies are refreshing'} disabled={loading || sending} onClick={() => setRetry(value => value + 1)}>Refresh replies</Button>
    </div>
    {error && <Alert tone="error">{error}</Alert>}
    {loading && <p role="status">Loading replies…</p>}
    {!loading && !error && !replies.length && <p className="muted">{platform ? 'No replies yet.' : 'No reply yet. Your message has been sent to support.'}</p>}
    {after && <Button variant="secondary" disabled={loading} disabledReason="Replies are loading" onClick={async () => {
      setLoading(true); setError('');
      try { const page = await supportClient.replies(messageId, accountId, after); setReplies(old => [...old, ...page.items]); setAfter(page.nextAfter); }
      catch(error) { setError((error as Error).message); }
      finally { setLoading(false); }
    }}>Load earlier replies</Button>}
    {[...replies].reverse().map(reply => <div className="support-reply" key={reply.id}>
      <p className="support-reply-author"><strong>{reply.responderName}</strong><small>Support team</small></p>
      <p className="muted"><time dateTime={reply.createdAt}>{formatDateTime(reply.createdAt)}</time></p>
      <p className="support-reply-text">{reply.message}</p>
    </div>)}
    {platform && <form onSubmit={send}>
      <fieldset className="form-fields" disabled={sending}>
        <Field label="Your reply"><textarea name="reply" rows={4} required maxLength={4000} value={draft}
          onChange={event => { setDraft(event.target.value); setSent(false); }} placeholder="Write a reply to this landlord…" /></Field>
        {sent && <Alert tone="success">Reply sent to the landlord.</Alert>}
        <div className="form-actions"><Button type="submit" disabledReason={sending ? 'Sending your reply…' : 'Type a reply to send'} disabled={sending || !draft.trim()}>{sending ? 'Sending…' : 'Send reply'}</Button></div>
      </fieldset>
    </form>}
  </div>;
}

function MessageBubble({item, own = false}: {item: SupportMessage; own?: boolean}) {
  return <div className={'support-original-bubble' + (own ? ' support-own-bubble' : '')}>
    <div className="support-bubble-meta"><strong>{own ? 'You' : item.senderName}</strong><time dateTime={item.createdAt}>{formatDateTime(item.createdAt)}</time></div>
    <p className="support-message-text">{item.message}</p>
  </div>;
}

function AccountHeading({item}: {item: SupportMessage}) {
  const match = /^(.*) ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})$/i.exec(item.accountName);
  return <div className="support-account-heading" title={item.accountName}>
    <h3>{match ? match[1] : item.accountName}</h3>
    {match && <>{' '}<CopyReference value={match[2]} revealLabel={match[2]} buttonLabel="Copy ID" /></>}
  </div>;
}
