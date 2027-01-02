// Clean-room PageLM recreation inspired by the public Wensity UI "Separator"
// primitive (https://ui.wensity.com/primitives/separator): a hairline rule
// with optional centred label. No upstream source copied.
'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import './separator.css';

export type SeparatorProps = HTMLAttributes<HTMLDivElement> & {
  orientation?: 'horizontal' | 'vertical';
  label?: ReactNode;
  children?: ReactNode;
};

export function Separator({ orientation = 'horizontal', label, className, ...rest }: SeparatorProps) {
  if (orientation === 'vertical') {
    return <span role="separator" aria-orientation="vertical" className={`pl-sep pl-sep--v${className ? ` ${className}` : ''}`} {...rest} />;
  }
  if (!label) {
    return <div role="separator" aria-orientation="horizontal" className={`pl-sep${className ? ` ${className}` : ''}`} {...rest} />;
  }
  return (
    <div role="separator" aria-orientation="horizontal" className={`pl-sep pl-sep--label${className ? ` ${className}` : ''}`} {...rest}>
      <span className="pl-sep__line" />
      <span className="pl-sep__label">{label}</span>
      <span className="pl-sep__line" />
    </div>
  );
}

export default Separator;
