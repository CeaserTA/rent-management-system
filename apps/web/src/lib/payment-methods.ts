export const paymentMethods = {
  cash: 'Cash',
  mobile_money: 'Mobile money',
  bank_transfer: 'Bank transfer',
} as const;

export type PaymentMethod = keyof typeof paymentMethods;

export function paymentMethodLabel(value: string | null | undefined) {
  return paymentMethods[value as PaymentMethod] ?? paymentMethods.cash;
}
