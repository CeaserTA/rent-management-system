import type {Metadata} from 'next';
import './globals.css';
import '../styles/device-mockups.css';
import '../styles/closing-sections.css';
import '../styles/landing-nonhero.css';

export const metadata: Metadata = {
  title: 'Rent Management System — A clearer view of your rentals',
  description: 'One place for your buildings, tenants, leases and rental finances. A rental workspace designed for independent landlords.',
  robots: {index: false, follow: false},
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return <html lang="en"><body>{children}</body></html>;
}
