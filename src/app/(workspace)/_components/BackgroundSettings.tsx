'use client';

import { useEffect, useRef, useState } from 'react';
import { backgroundModes } from './background-mode';
import { createHomeWallpaper, saveHomeWallpaper, useHomeWallpaper, wallpaperStyle } from './home-wallpaper';
import { Icon } from './Icon';
import { useWorkspace } from './WorkspaceProvider';
import styles from '../../../../styles/workspace/backgrounds.module.css';

export default function BackgroundSettings() {
  const { prefs, setPreferences } = useWorkspace();
  const wallpaper = useHomeWallpaper();
  const fileInput = useRef<HTMLInputElement>(null);
  const chooseButton = useRef<HTMLButtonElement>(null);
  const pending = useRef<AbortController | null>(null);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => () => pending.current?.abort(), []);

  async function importWallpaper(file: File) {
    if (pending.current) return;
    const controller = new AbortController();
    pending.current = controller;
    setBusy(true);
    setMessage('');
    try {
      const image = await createHomeWallpaper(file, controller.signal);
      if (!controller.signal.aborted) {
        saveHomeWallpaper(image);
        setMessage('Wallpaper saved.');
      }
    } catch (error) {
      if (!controller.signal.aborted) setMessage(error instanceof Error ? error.message : 'Couldn’t prepare this image.');
    } finally {
      pending.current = null;
      if (!controller.signal.aborted) setBusy(false);
    }
  }

  function resetWallpaper() {
    if (pending.current) return;
    try {
      saveHomeWallpaper(null);
      chooseButton.current?.focus();
      setMessage('Default Home background restored.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'Couldn’t reset the wallpaper.');
    }
  }

  return <>
    <section>
      <h3>Workspace background</h3>
      <div className={styles.choices}>
        {backgroundModes.map(([mode, name, description]) => (
          <button type="button" key={mode} aria-pressed={prefs.material === mode}
            onClick={() => setPreferences({ material: mode })}>
            <span className={styles.swatch} data-background={mode} aria-hidden="true" />
            <span className={styles.choiceLabel}>{name}{prefs.material === mode && <Icon name="check" size={15} />}</span>
            <small>{description}</small>
          </button>
        ))}
      </div>
    </section>
    <section>
      <h3>Home wallpaper</h3>
      <div className={styles.wallpaperPicker}>
        <div className={styles.preview} data-background={prefs.material} data-wallpaper={wallpaper ? 'preview' : undefined}
          style={wallpaper ? wallpaperStyle(wallpaper) : undefined} role="img"
          aria-label={wallpaper ? 'Preview of your dithered wallpaper' : 'Preview of the default Home background'} />
        <div className={styles.details}>
          <p>{wallpaper ? 'Custom wallpaper' : 'Matches workspace background'}</p>
          <small>JPG or PNG, up to 12 MB. Dithered on import and saved only in this browser.</small>
          <div className={styles.actions}>
            <button type="button" className="chat-link" ref={chooseButton} aria-disabled={busy}
              onClick={() => { if (!pending.current) fileInput.current?.click(); }}>
              <Icon name="plus" size={15} /> {wallpaper ? 'Replace image' : 'Choose image'}
            </button>
            {wallpaper && <button type="button" className="chat-link" aria-disabled={busy} onClick={resetWallpaper}>Reset wallpaper</button>}
          </div>
          <input type="file" ref={fileInput} accept="image/jpeg,image/png" hidden
            onChange={event => {
              const file = event.currentTarget.files?.[0];
              event.currentTarget.value = '';
              if (file) void importWallpaper(file);
            }} />
          <div className={styles.status} role="status">{busy ? 'Preparing wallpaper…' : message}</div>
        </div>
      </div>
    </section>
  </>;
}
