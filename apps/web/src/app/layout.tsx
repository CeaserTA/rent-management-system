import type { Metadata } from 'next';
import { Provider } from '@/components/store';
import './globals.css';
export const metadata: Metadata = {
  title: 'Rent Management System',
  description: 'A workspace for independent landlords and their rental portfolios.',
  robots: { index: false, follow: false },
};
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>
        <Provider>{children}</Provider>
      </body>
    </html>
  );
}
