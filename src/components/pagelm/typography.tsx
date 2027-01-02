// Clean-room PageLM recreation inspired by the public Wensity UI "Typography"
// primitive (https://ui.wensity.com/primitives/typography). No upstream source
// is copied; the named type roles below are original PageLM AMOLED code.
'use client';

import type { HTMLAttributes, ReactNode } from 'react';
import './typography.css';

export type TypeRole =
  | 'display'
  | 'title'
  | 'section'
  | 'subhead'
  | 'body'
  | 'small'
  | 'caption'
  | 'kicker'
  | 'mono';

const ROLE_CLASS: Record<TypeRole, string> = {
  display: 'pl-type--display',
  title: 'pl-type--title',
  section: 'pl-type--section',
  subhead: 'pl-type--subhead',
  body: 'pl-type--body',
  small: 'pl-type--small',
  caption: 'pl-type--caption',
  kicker: 'pl-type--kicker',
  mono: 'pl-type--mono',
};

export type TextProps = HTMLAttributes<HTMLElement> & {
  as?: 'p' | 'span' | 'div' | 'h1' | 'h2' | 'h3' | 'h4' | 'label' | 'small' | 'code';
  role?: TypeRole;
  children?: ReactNode;
};

export function Text({ as = 'p', role = 'body', className, children, ...rest }: TextProps) {
  const Tag = as;
  return (
    <Tag className={`pl-type ${ROLE_CLASS[role]}${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </Tag>
  );
}

export type HeadingProps = HTMLAttributes<HTMLHeadingElement> & {
  level?: 1 | 2 | 3 | 4;
  as?: 'h1' | 'h2' | 'h3' | 'h4';
  children?: ReactNode;
};

export function Heading({ level = 1, as, className, children, ...rest }: HeadingProps) {
  const Tag = as ?? (`h${level}` as const);
  return (
    <Tag className={`pl-type pl-heading pl-heading--${level}${className ? ` ${className}` : ''}`} {...rest}>
      {children}
    </Tag>
  );
}

export type KbdProps = HTMLAttributes<HTMLElement> & {
  keys?: string[];
  children?: ReactNode;
};

export function Kbd({ keys, children, className, ...rest }: KbdProps) {
  const parts = keys ?? (children ? [String(children)] : []);
  return (
    <span className={`pl-kbd-group${className ? ` ${className}` : ''}`} {...rest}>
      {parts.map((key, index) => (
        <kbd className="pl-kbd" key={`${key}-${index}`}>
          {key}
        </kbd>
      ))}
    </span>
  );
}

export default Text;
