'use client';

import { useEffect, useRef, useState } from 'react';
import { backgroundModes } from './background-mode';
import { createHomeWallpaper, saveHomeWallpaper, useHomeWallpaper, wallpaperStyle } from './home-wallpaper';
import { Card } from './ui-kit/components/motion/card';
import { RadioGroup, RadioGroupItem } from './ui-kit/components/motion/radio';
import { Button } from './ui-kit/components/wensity/button';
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
      <RadioGroup value={prefs.material} aria-label="Workspace background" className={styles.choices}
        onValueChange={value => setPreferences({ material: value as typeof prefs.material })}>
        {backgroundModes.map(([mode, name, description]) => (
          <Card key={mode} interactive selected={prefs.material === mode} className={styles.choiceCard}>
            <span className={styles.swatch} data-background={mode} aria-hidden="true" />
            <RadioGroupItem value={mode} label={name} description={description} />
          </Card>
        ))}
      </RadioGroup>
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
            <Button type="button" variant="outline" size="sm" ref={chooseButton} disabled={busy}
              onClick={() => { if (!pending.current) fileInput.current?.click(); }}>
              {wallpaper ? 'Replace image' : 'Choose image'}
            </Button>
            {wallpaper && <Button type="button" variant="ghost" size="sm" disabled={busy} onClick={resetWallpaper}>Reset wallpaper</Button>}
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
