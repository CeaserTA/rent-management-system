import { mkdir, writeFile } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import nodemailer from 'nodemailer';
import type { Config } from './config.js';
export interface RecoveryMessage {
  id: string;
  to: string;
  url: string;
}
export interface RecoveryDelivery {
  send(message: RecoveryMessage): Promise<void>;
}
export class DevelopmentSpool implements RecoveryDelivery {
  constructor(readonly c: Config) {
    if (c.NODE_ENV === 'production')
      throw new Error('Development recovery transport is prohibited in production.');
  }
  async send(m: RecoveryMessage) {
    const directory = resolve(this.c.RECOVERY_SPOOL_DIR);
    await mkdir(directory, { recursive: true, mode: 0o700 });
    await writeFile(
      resolve(directory, m.id + '.json'),
      JSON.stringify({ kind: 'SYNTHETIC_LOCAL_RECOVERY_NOT_EMAIL_SENT', ...m }),
      { encoding: 'utf8', mode: 0o600, flag: 'wx' },
    );
  }
}
export class SmtpRecovery implements RecoveryDelivery {
  readonly transport;
  constructor(readonly c: Config) {
    this.transport = nodemailer.createTransport({
      host: c.SMTP_HOST,
      port: c.SMTP_PORT,
      secure: c.SMTP_PORT === 465,
      requireTLS: true,
      auth: { user: c.SMTP_USER!, pass: c.SMTP_PASSWORD! },
      tls: {
        minVersion: 'TLSv1.2',
        rejectUnauthorized: true,
        ...(c.SMTP_TLS_CA_FILE ? { ca: readFileSync(c.SMTP_TLS_CA_FILE) } : {}),
        ...(c.SMTP_TLS_SERVERNAME ? { servername: c.SMTP_TLS_SERVERNAME } : {}),
      },
      connectionTimeout: 10000,
      socketTimeout: 10000,
    });
  }
  async send(m: RecoveryMessage) {
    await this.transport.sendMail({
      from: this.c.SMTP_FROM,
      to: m.to,
      subject: 'Reset your rental workspace password',
      text:
        'Use this single-use link to choose a new password:\n' +
        m.url +
        '\nIf you did not request this, ignore this message.',
    });
  }
}
