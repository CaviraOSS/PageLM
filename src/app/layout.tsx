import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'PageLM',
  description: 'A space for learning.'
};

export default function layout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
