import type { Metadata } from 'next';
import { Provider } from '@/components/store';
import './globals.css';
export const metadata: Metadata = {
  title: 'Ndaru Rentals',
  description: 'Private property management workspace for Ndaru Rentals.',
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
