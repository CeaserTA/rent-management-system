'use client';
import { command } from './accounts-client';
import { foundationClient } from './foundation-client';

export type SupportMessage = {
  id: string;
  accountId: string;
  accountName: string;
  senderName: string;
  senderEmail: string;
  message: string;
  createdAt: string;
  ticketNumber: string;
  subject: string;
  status: SupportStatus;
  version: number;
  replyCount: number;
};
export type SupportStatus = 'pending' | 'in_progress' | 'solved';
export type SupportTicketChange = {id: string; status: SupportStatus; version: number; deleted: boolean};
export type SupportReplyResult = {id: string; createdAt: string; status: SupportStatus; version: number; replyCount: number};
export type SupportReply = {
  id: string;
  messageId: string;
  responderName: string;
  message: string;
  createdAt: string;
};
type Page<T> = {items: T[]; nextAfter: string | null};
const query = (after?: string) => after ? '?after=' + encodeURIComponent(after) : '';
export const supportClient = {
  send: (accountId: string, message: string, subject = 'General support') => command<{id: string; createdAt: string; ticketNumber: string}>(
    '/accounts/' + accountId + '/support-messages', { message, subject },
  ),
  inbox: (after?: string) => foundationClient.request<{items: SupportMessage[]; nextAfter: string | null}>(
    '/platform/support-messages' + (after ? '?after=' + encodeURIComponent(after) : ''),
  ),
  own: (accountId: string, after?: string) => foundationClient.request<Page<SupportMessage>>(
    '/accounts/' + accountId + '/support-messages' + query(after),
  ),
  replies: (messageId: string, accountId?: string, after?: string) => foundationClient.request<Page<SupportReply>>(
    (accountId ? '/accounts/' + accountId : '/platform') + '/support-messages/' + messageId + '/replies' + query(after),
  ),
  reply: (messageId: string, message: string) => command<SupportReplyResult>(
    '/platform/support-messages/' + messageId + '/replies', {message},
  ),
  status: (messageId: string, status: SupportStatus, version: number) => command<SupportTicketChange>(
    '/platform/support-messages/' + messageId + '/status', {status, version},
  ),
  delete: (messageId: string, version: number) => command<SupportTicketChange>(
    '/platform/support-messages/' + messageId + '/delete', {version},
  ),
};
