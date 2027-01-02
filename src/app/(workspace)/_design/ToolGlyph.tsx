export type GlyphKind =
  | 'cards' | 'quiz' | 'notes' | 'map' | 'wave' | 'slides' | 'infographic' | 'board'
  | 'film' | 'report' | 'calendar' | 'exam' | 'debate' | 'mic' | 'companion' | 'chart'
  | 'atom' | 'constellation' | 'rubric' | 'stack' | 'viva' | 'sigma' | 'mark' | 'code';

/** Miniature engraved line-scenes for each Studio tool. Strokes animate on row hover. */
export default function ToolGlyph({ kind }: { kind: GlyphKind }) {
  const body = (() => {
    switch (kind) {
      case 'cards':
        return (<>
          <rect x="20" y="14" width="26" height="18" rx="3" className="tg-dim" transform="rotate(-7 33 23)" />
          <rect x="18" y="15" width="26" height="18" rx="3" className="tg-dim" transform="rotate(3 31 24)" />
          <rect x="17" y="14" width="27" height="19" rx="3" className="tg-line" />
          <path d="M22 20h13M22 24h9" className="tg-ember tg-draw" />
        </>);
      case 'quiz':
        return (<>
          <circle cx="14" cy="14" r="4" className="tg-line" />
          <path d="M12.2 14l1.4 1.5 2.4-2.8" className="tg-ember tg-draw" />
          <path d="M23 14h27" className="tg-line" />
          <circle cx="14" cy="25" r="4" className="tg-dim" />
          <path d="M23 25h21" className="tg-dim" />
          <circle cx="14" cy="36" r="4" className="tg-dim" />
          <path d="M23 36h15" className="tg-dim" />
        </>);
      case 'notes':
        return (<>
          <path d="M18 7h20l8 8v22H18Z" className="tg-line" />
          <path d="M38 7v8h8" className="tg-dim" />
          <path d="M24 20h16M24 25h13M24 30h15" className="tg-dim" />
          <path d="M24 16h7" className="tg-ember tg-draw" />
        </>);
      case 'map':
        return (<>
          <circle cx="32" cy="22" r="6" className="tg-line" />
          <circle cx="10" cy="12" r="3" className="tg-ember" />
          <circle cx="55" cy="14" r="3" className="tg-line" />
          <circle cx="52" cy="36" r="3" className="tg-line" />
          <circle cx="13" cy="35" r="3" className="tg-dim" />
          <path d="M15 13l12 6M38 18l14-3M37 25l12 9M27 26l-11 7" className="tg-dim tg-draw" />
        </>);
      case 'wave':
        return (<>
          {[6, 12, 20, 10, 26, 34, 18, 28, 12, 22, 32, 14, 8].map((height, index) => (
            <path key={index} d={`M${8 + index * 4} ${22 - height / 2}V${22 + height / 2}`}
              className={`${index >= 4 && index <= 8 ? 'tg-ember tg-pulse' : 'tg-line'}`} />
          ))}
        </>);
      case 'slides':
        return (<>
          <rect x="10" y="9" width="44" height="24" rx="3" className="tg-line" />
          <path d="M16 15h18" className="tg-ember tg-draw" />
          <path d="M16 20h10M16 24h14" className="tg-dim" />
          <rect x="36" y="15" width="12" height="12" rx="2" className="tg-dim" />
          <circle cx="28" cy="38" r="1.6" className="tg-ember" />
          <circle cx="34" cy="38" r="1.6" className="tg-dim" />
        </>);
      case 'infographic':
        return (<>
          <path d="M10 38V24M18 38V16M26 38V28" className="tg-line" />
          <circle cx="44" cy="20" r="9" className="tg-dim" />
          <path d="M44 11a9 9 0 0 1 9 9h-9Z" className="tg-ember" />
          <path d="M36 34h18" className="tg-dim" />
        </>);
      case 'board':
        return (<>
          <rect x="8" y="8" width="48" height="28" rx="3" className="tg-line" />
          <path d="M14 28c6-12 10 4 16-6s10 2 14-4" className="tg-ember tg-draw" />
          <rect x="40" y="12" width="10" height="8" rx="1.5" className="tg-dim" />
        </>);
      case 'film':
        return (<>
          <rect x="8" y="12" width="48" height="20" rx="2" className="tg-line" />
          <path d="M8 16h48M8 28h48" className="tg-dim" />
          <rect x="15" y="17" width="10" height="10" className="tg-dim" />
          <rect x="27" y="17" width="10" height="10" className="tg-ember" />
          <rect x="39" y="17" width="10" height="10" className="tg-dim" />
        </>);
      case 'report':
        return (<>
          <rect x="16" y="6" width="32" height="32" rx="3" className="tg-line" />
          <path d="M22 14h20M22 20h20M22 26h20M22 32h13" className="tg-dim" />
          <path d="M22 14h8" className="tg-ember tg-draw" />
        </>);
      case 'calendar':
        return (<>
          <rect x="10" y="10" width="44" height="28" rx="3" className="tg-line" />
          <path d="M10 17h44" className="tg-dim" />
          {[0, 1, 2, 3, 4, 5, 6].map(day => (
            <circle key={day} cx={17 + day * 5} cy={24} r="1.2" className="tg-dim" />
          ))}
          {[0, 1, 2, 3].map(day => (
            <circle key={day} cx={17 + day * 5} cy={30} r="1.2" className="tg-dim" />
          ))}
          <circle cx="37" cy="30" r="3" className="tg-ember tg-pulse" />
        </>);
      case 'exam':
        return (<>
          <rect x="14" y="8" width="30" height="30" rx="3" className="tg-line" />
          <path d="M20 16h18M20 22h18M20 28h10" className="tg-dim" />
          <path d="M50 20a7 7 0 1 1-4 10" className="tg-ember tg-draw" />
          <path d="M50 20v5h-5" className="tg-ember tg-draw" />
        </>);
      case 'debate':
        return (<>
          <path d="M8 10h24v14H20l-5 5v-5H8Z" className="tg-line" />
          <path d="M32 20h24v14H40v5l-5-5h-3Z" className="tg-ember tg-draw" />
          <path d="M14 15h12M14 19h8" className="tg-dim" />
          <path d="M38 25h12M38 29h8" className="tg-dim" />
        </>);
      case 'mic':
        return (<>
          <rect x="27" y="6" width="10" height="20" rx="5" className="tg-line" />
          <path d="M20 22a12 12 0 0 0 24 0M32 34v5M26 39h12" className="tg-dim" />
          <path d="M14 26v-4M49 26v-4" className="tg-ember tg-pulse" />
        </>);
      case 'companion':
        return (<>
          <path d="M10 12h26v16H22l-6 6v-6h-6Z" className="tg-line" />
          <path d="M44 18a10 10 0 1 1 0 16" className="tg-ember tg-draw" />
          <path d="M16 18h14M16 22h9" className="tg-dim" />
        </>);
      case 'chart':
        return (<>
          <path d="M10 8v28h44" className="tg-dim" />
          <path d="M14 30l10-8 8 4 12-13" className="tg-ember tg-draw" />
          <circle cx="44" cy="13" r="2.4" className="tg-ember" />
        </>);
      case 'atom':
        return (<>
          <circle cx="32" cy="22" r="3" className="tg-ember" />
          <ellipse cx="32" cy="22" rx="20" ry="8" className="tg-dim" />
          <ellipse cx="32" cy="22" rx="20" ry="8" className="tg-dim" transform="rotate(60 32 22)" />
          <ellipse cx="32" cy="22" rx="20" ry="8" className="tg-line" transform="rotate(-60 32 22)" />
        </>);
      case 'constellation':
        return (<>
          <path d="M10 30l10-14 12 8 10-12 12 10" className="tg-dim tg-draw" />
          <circle cx="10" cy="30" r="2.2" className="tg-line" />
          <circle cx="20" cy="16" r="2.2" className="tg-ember" />
          <circle cx="32" cy="24" r="2.2" className="tg-line" />
          <circle cx="42" cy="12" r="2.2" className="tg-line" />
          <circle cx="54" cy="22" r="2.2" className="tg-dim" />
        </>);
      case 'rubric':
        return (<>
          <path d="M12 12l3 3 5-6M12 22l3 3 5-6M12 32l3 3 5-6" className="tg-ember tg-draw" />
          <path d="M25 14h26M25 24h20M25 34h24" className="tg-line" />
        </>);
      case 'stack':
        return (<>
          <rect x="16" y="14" width="32" height="9" rx="2" className="tg-dim" />
          <rect x="14" y="21" width="34" height="9" rx="2" className="tg-line" />
          <rect x="12" y="28" width="36" height="9" rx="2" className="tg-ember tg-draw" />
        </>);
      case 'viva':
        return (<>
          <circle cx="22" cy="22" r="8" className="tg-line" />
          <path d="M29 15c4 2 6 5 6 7s-2 5-6 7M38 11c6 3 9 7 9 11s-3 8-9 11" className="tg-ember tg-draw" />
          <path d="M18 22h8M22 18v8" className="tg-dim" />
        </>);
      case 'sigma':
        return (<>
          <path d="M18 10h26l-14 12 14 12H18" className="tg-line" />
          <path d="M48 18h10M48 26h10" className="tg-ember tg-draw" />
        </>);
      case 'mark':
        return (<>
          <rect x="14" y="8" width="30" height="32" rx="3" className="tg-line" />
          <path d="M20 16h16M20 22h12" className="tg-dim" />
          <path d="M36 38l14-15 4 4-14 15-5 1Z" className="tg-ember tg-draw" />
        </>);
      case 'code':
        return (<>
          <path d="M22 12 10 22l12 10" className="tg-line tg-draw" />
          <path d="M42 12l12 10-12 10" className="tg-line tg-draw" />
          <path d="M36 10l-8 24" className="tg-ember tg-draw" />
        </>);
      default:
        return <circle cx="32" cy="22" r="10" className="tg-line" />;
    }
  })();

  return (
    <svg viewBox="0 0 64 44" className="lm-glyph" aria-hidden="true" focusable="false">
      {body}
    </svg>
  );
}
