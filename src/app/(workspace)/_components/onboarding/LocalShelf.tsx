'use client';

import { useEffect, useState } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { platform, type NativeSetupLocations } from '../../../../modules/platform';
import { Icon } from '../Icon';
import { Button } from '../ui-kit/components/motion/button';
import { Bookshelf, type BookshelfBook } from '../ui-kit/components/motion/bookshelf';
import { EASE_OUT } from '../ui-kit/lib/ease';
import { storageBooks } from './data';

const books: BookshelfBook[] = storageBooks.map(book => ({
  id: book.id,
  title: book.title,
  author: book.author,
  color: book.color,
  thickness: book.thickness,
}));

export default function LocalShelf({ reduce }: { reduce: boolean }) {
  const [open, setOpen] = useState<string | null>('settings');
  const [native, setNative] = useState(false);
  const [locations, setLocations] = useState<NativeSetupLocations | null>(null);
  const [status, setStatus] = useState('');
  const [busy, setBusy] = useState(false);
  const active = storageBooks.find(book => book.id === open) ?? storageBooks[0];

  useEffect(() => {
    const isNative = platform.runtime.isTauri();
    setNative(isNative);
    if (!isNative) return;
    let live = true;
    void platform.setup.locations().then(next => { if (live && next) setLocations(next); });
    return () => { live = false; };
  }, []);

  const reveal = async () => {
    if (busy) return;
    setBusy(true);
    setStatus('');
    try {
      const opened = await platform.setup.reveal();
      setStatus(opened ? `Opened ${opened}` : 'PageLM couldn’t open the app folder.');
    } catch {
      setStatus('PageLM couldn’t open the app folder.');
    } finally {
      setBusy(false);
    }
  };

  const resolved = active.id === 'settings'
    ? locations?.settings
    : active.id === 'sources' ? locations?.files : undefined;

  return (
    <section className="ob-local" aria-label="Local workspace">
      <header className="ob-local-head">
        <p className="ob-kicker">On this device</p>
        <h1 className="ob-title">Your workspace lives in your folders.</h1>
        <p className="ob-lede">Pull a book off the shelf to see what PageLM keeps there. Nothing here needs an account to open.</p>
      </header>

      <div className="ob-local-grid">
        <div className="ob-shelf" data-reduce={reduce ? 'true' : 'false'}>
          <Bookshelf
            books={books}
            value={open}
            onValueChange={id => { setOpen(id); setStatus(''); }}
            height={264}
            gap={4}
            openGap={20}
            sound={false}
            labels={{ label: 'PageLM local folders' }}
          />
          <p className="ob-shelf-hint">Click a book to pull it out. Arrow keys browse the shelf.</p>
        </div>

        <div className="ob-local-info">
          <div className="ob-local-tree" aria-hidden="true">
            <span><Icon name="folder" size={13} /><code>pagelm/</code></span>
            <ul>
              <li data-active={active.id === 'settings' || undefined}><code>settings.json</code><em>app config</em></li>
              <li data-active={active.id === 'sources' || undefined}><code>files/</code><em>imported sources</em></li>
              <li data-active={(active.id !== 'settings' && active.id !== 'sources') || undefined}><code>storage/</code><em>sessions &amp; study data</em></li>
            </ul>
          </div>

          <AnimatePresence mode="wait" initial={false}>
            <motion.div
              key={active.id}
              className="ob-local-panel"
              initial={reduce ? { opacity: 0 } : { opacity: 0, y: 10 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduce ? { opacity: 0 } : { opacity: 0, y: -8 }}
              transition={{ duration: reduce ? 0.1 : 0.26, ease: EASE_OUT }}
              aria-live="polite"
            >
              <span className="ob-local-where">{active.where}</span>
              <h2>{active.title}</h2>
              <p>{active.body}</p>
              <ul className="ob-local-paths">
                <li><code>{active.path}</code></li>
                {resolved && <li><code>{resolved}</code></li>}
              </ul>
            </motion.div>
          </AnimatePresence>

          <div className="ob-local-inspect">
            <Button variant="secondary" size="sm" onClick={() => void reveal()} disabled={!native || busy}>
              {busy ? 'Opening…' : 'Inspect app folder'}
            </Button>
            <small aria-live="polite">
              {status || (native
                ? (locations ? `App config folder: ${locations.config}` : 'Opens PageLM’s app config folder.')
                : 'Folder reveal is available in the PageLM desktop app.')}
            </small>
          </div>

          <p className="ob-local-privacy">
            <strong>Privacy.</strong> Your library, sessions and settings are stored on this device by default. When you ask a connected AI provider a question, the request and the source passages it needs are sent to that provider; nothing is generated without one.
          </p>
        </div>
      </div>
    </section>
  );
}
