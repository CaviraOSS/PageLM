import type { ReactNode } from 'react';
import WorkspaceShell from './_components/WorkspaceShell';

// Every workspace route gets the same shell. If you're adding a page outside
// this layout, you're probably doing something wrong, fucko.
export default function Layout({ children }: { children: ReactNode }) {
  return <WorkspaceShell>{children}</WorkspaceShell>;
}
