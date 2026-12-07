export const paymentMethods = ['cash', 'mobile_money', 'bank_transfer'] as const;

const labels: Record<(typeof paymentMethods)[number], string> = {
  cash: 'Cash',
  mobile_money: 'Mobile money',
  bank_transfer: 'Bank transfer',
};

export function paymentMethodLabel(method: string | null | undefined) {
  return labels[method as keyof typeof labels] ?? labels.cash;
}
