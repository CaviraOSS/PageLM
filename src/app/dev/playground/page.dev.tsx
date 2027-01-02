import { notFound } from 'next/navigation';
import Playground from './Playground';

export const metadata = {
  title: 'Component playground (dev) — PageLM',
  robots: { index: false, follow: false },
};

export default function PlaygroundPage() {
  if (process.env.NODE_ENV !== 'development') notFound();
  return <Playground />;
}
