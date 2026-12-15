import { Application } from '@/components/application';

export function generateStaticParams() {
  return [
    { route: [] },
    { route: ['login'] },
    { route: ['connected'] },
    { route: ['invitation'] },
    { route: ['forgot-password'] },
    { route: ['reset-password'] },
  ];
}

export default function Page() {
  return <Application />;
}
