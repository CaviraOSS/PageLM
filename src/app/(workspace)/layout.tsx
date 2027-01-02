import type { ReactNode } from 'react';
import Shell from './_design/Shell';

// Every workspace route gets the same shell.
export default function Layout({ children }: { children: ReactNode }) {
  return <Shell>{children}</Shell>;
}
