import { z } from 'zod';

export const supportMessageInput = z.object({
  message: z.string().trim().min(1, 'Write a message before sending.').max(4000),
}).strict();

// Omitted subjects remain compatible with existing senders and historical messages.
export const supportTicketInput = supportMessageInput.extend({
  subject: z.string().trim().min(1, 'Add a subject.').max(160).default('General support'),
});
export const supportTicketStatusInput = z.object({
  status: z.enum(['pending', 'in_progress', 'solved']),
  version: z.number().int().min(0),
}).strict();
export const supportTicketDeleteInput = z.object({version: z.number().int().min(0)}).strict();
