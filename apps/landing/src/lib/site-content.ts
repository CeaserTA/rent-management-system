export type BillingCycle = 'monthly' | 'annually';

export const signupPreview = {
  label: 'Create an account',
  submitLabel: 'Preview sign-up',
} as const;

// Existing system capabilities, not approved inclusions or differences between plans.
export const systemCapabilities = ['Buildings and unit records', 'Tenant and lease details', 'Invoices and cash receipts', 'Deposit and expense records', 'Portfolio reports', 'In-app support'] as const;

// Design placeholders only. Replace with the approved catalog before enabling billing.
export const pricing = {
  draft: true,
  currency: 'UGX',
  plans: [
    {id: 'starter', name: 'Starter', monthly: null, annually: null},
    {id: 'growth', name: 'Growth', monthly: null, annually: null},
    {id: 'portfolio', name: 'Portfolio', monthly: null, annually: null},
  ],
} as const;

export type PlanId = typeof pricing.plans[number]['id'];

export const questions = [
  {question: 'Who is Rent Management System for?', answer: 'Independent landlords managing their own rental portfolios. You can work on your own or give an accountant or assistant access to the parts of your portfolio they need.'},
  {question: 'Can I manage more than one building?', answer: 'Yes. Keep buildings, units, tenants and leases together in one landlord workspace, with a separate record for each building.'},
  {question: 'Does it support joint ownership?', answer: 'Yes. You can record sole or joint ownership. Ownership shares and access permissions are managed separately, so sharing ownership does not automatically give someone account access.'},
  {question: 'How are rent payments recorded?', answer: 'The current application records cash payments, receipts and allocations against invoices. This landing page does not collect rent or process subscription payments.'},
  {question: 'Can tenants see their own information?', answer: 'The application includes a tenant portal for authorised tenants to view their own lease, invoices, receipts and notices.'},
  {question: 'Can I sign up from this page?', answer: 'The sign-up form is ready to preview. Account creation will become available after the registration API is connected. For now, details stay in the current browser tab and no account or payment is created.'},
];
