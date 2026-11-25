import { randomUUID } from 'node:crypto';

export interface SmsProviderConfig {
  providerDriver: string;
  senderId?: string | null;
  apiEndpoint?: string | null;
  apiKey?: string | null;
  apiKeyHash?: string | null;
  testAllowlist: string[];
  isActive: boolean;
}

export interface SendSmsRequest {
  accountId: string;
  to: string;
  text: string;
  senderId?: string | null;
  config: SmsProviderConfig;
}

export interface SendSmsResponse {
  success: boolean;
  providerReference?: string;
  errorCode?: string;
  errorMessage?: string;
  rawResponse?: unknown;
}

export interface DeliveryStatusWebhook {
  providerReference: string;
  status: 'delivered' | 'failed' | 'undelivered';
  errorCode?: string | null;
  errorMessage?: string | null;
}

/**
 * Provider-independent SMS Adapter interface.
 *
 * Any new SMS provider (e.g. Twilio, Africa's Talking, AWS SNS, Infobip,
 * or custom gateway) implements this contract and registers with SmsProviderRegistry.
 * The core notification engine (reminders, deduplication, dynamic balance check,
 * receipts, retries, attempts history) NEVER needs to be rewritten when adding
 * or swapping providers.
 */
export interface SmsProvider {
  readonly name: string;
  send(req: SendSmsRequest): Promise<SendSmsResponse>;
  parseDeliveryWebhook?(payload: unknown, headers?: Record<string, string | string[] | undefined>): DeliveryStatusWebhook | null;
}

/**
 * Registry holding pluggable SMS provider adapters.
 */
export class SmsProviderRegistry {
  private readonly providers = new Map<string, SmsProvider>();

  register(provider: SmsProvider): this {
    if (!provider || typeof provider.name !== 'string' || !provider.name.trim()) {
      throw new Error('SmsProvider must have a valid non-empty name.');
    }
    this.providers.set(provider.name.toLowerCase().trim(), provider);
    return this;
  }

  get(name: string): SmsProvider {
    const key = (name || '').toLowerCase().trim();
    const provider = this.providers.get(key);
    if (!provider) {
      const disabled = this.providers.get('disabled');
      if (disabled) return disabled;
      throw new Error(`SmsProvider "${name}" is not registered.`);
    }
    return provider;
  }

  has(name: string): boolean {
    return this.providers.has((name || '').toLowerCase().trim());
  }

  registeredNames(): string[] {
    return Array.from(this.providers.keys());
  }
}

/**
 * Default Mock Provider for local development, tests, and CI without credentials.
 */
export class MockSmsProvider implements SmsProvider {
  readonly name = 'mock';

  async send(req: SendSmsRequest): Promise<SendSmsResponse> {
    if (req.config.testAllowlist.length > 0 && !req.config.testAllowlist.includes(req.to)) {
      return {
        success: false,
        errorCode: 'NOT_IN_TEST_ALLOWLIST',
        errorMessage: 'Recipient phone is not in account test allowlist',
      };
    }
    return {
      success: true,
      providerReference: 'mock-sms-' + randomUUID(),
    };
  }

  parseDeliveryWebhook(payload: unknown): DeliveryStatusWebhook | null {
    if (typeof payload === 'object' && payload !== null && 'providerReference' in payload && 'status' in payload) {
      const p = payload as { providerReference: string; status: 'delivered' | 'failed' | 'undelivered'; errorCode?: string; errorMessage?: string };
      return {
        providerReference: p.providerReference,
        status: p.status,
        errorCode: p.errorCode || null,
        errorMessage: p.errorMessage || null,
      };
    }
    return null;
  }
}

/**
 * Generic HTTP REST webhook provider for arbitrary gateways without vendor SDKs.
 */
export class GenericHttpSmsProvider implements SmsProvider {
  readonly name = 'generic_http';

  async send(req: SendSmsRequest): Promise<SendSmsResponse> {
    if (!req.config.apiEndpoint) {
      return {
        success: false,
        errorCode: 'MISSING_ENDPOINT',
        errorMessage: 'API endpoint required for generic HTTP SMS driver',
      };
    }
    if (req.config.testAllowlist.length > 0 && !req.config.testAllowlist.includes(req.to)) {
      return {
        success: false,
        errorCode: 'NOT_IN_TEST_ALLOWLIST',
        errorMessage: 'Recipient phone is not in account test allowlist',
      };
    }
    try {
      const res = await fetch(req.config.apiEndpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(req.config.apiKey ? { Authorization: 'Bearer ' + req.config.apiKey } : {}),
        },
        body: JSON.stringify({
          to: req.to,
          from: req.senderId || 'RENTAL',
          message: req.text,
        }),
      });
      if (res.ok) {
        return {
          success: true,
          providerReference: 'http-sms-' + randomUUID(),
        };
      }
      return {
        success: false,
        errorCode: 'HTTP_' + res.status,
        errorMessage: await res.text().catch(() => 'HTTP error ' + res.status),
      };
    } catch (e: any) {
      return {
        success: false,
        errorCode: 'NETWORK_ERROR',
        errorMessage: e?.message || 'Generic HTTP SMS dispatch failed',
      };
    }
  }

  parseDeliveryWebhook(payload: unknown): DeliveryStatusWebhook | null {
    if (typeof payload === 'object' && payload !== null && 'providerReference' in payload && 'status' in payload) {
      const p = payload as { providerReference: string; status: 'delivered' | 'failed' | 'undelivered'; errorCode?: string; errorMessage?: string };
      return {
        providerReference: p.providerReference,
        status: p.status,
        errorCode: p.errorCode || null,
        errorMessage: p.errorMessage || null,
      };
    }
    return null;
  }
}

/**
 * Safe disabled fallback provider.
 */
export class DisabledSmsProvider implements SmsProvider {
  readonly name = 'disabled';

  async send(): Promise<SendSmsResponse> {
    return {
      success: false,
      errorCode: 'SMS_DISABLED',
      errorMessage: 'SMS provider is disabled for this account',
    };
  }
}

/**
 * Creates registry initialized with default development drivers.
 */
export function createDefaultSmsRegistry(): SmsProviderRegistry {
  const registry = new SmsProviderRegistry();
  registry.register(new MockSmsProvider());
  registry.register(new GenericHttpSmsProvider());
  registry.register(new DisabledSmsProvider());
  return registry;
}
