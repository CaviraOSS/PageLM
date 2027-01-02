// Clean-room PageLM recreation inspired by the public Wensity UI "Button Group"
// primitive (https://ui.wensity.com/primitives/button-group). One raised control
// shell holds flat segments that tint when pressed. No upstream source copied.
'use client';

import type { ButtonHTMLAttributes, HTMLAttributes, ReactNode } from 'react';
import './button-group.css';

export type ButtonGroupProps = HTMLAttributes<HTMLDivElement> & {
  orientation?: 'horizontal' | 'vertical';
  label?: string;
  children?: ReactNode;
};

export function ButtonGroup({ orientation = 'horizontal', label, className, children, ...rest }: ButtonGroupProps) {
  return (
    <div
      role="group"
      aria-label={label}
      data-orientation={orientation}
      className={`pl-bgroup${className ? ` ${className}` : ''}`}
      {...rest}
    >
      {children}
    </div>
  );
}

export type ButtonGroupItemProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  active?: boolean;
  iconOnly?: boolean;
};

export function ButtonGroupItem({ active, iconOnly, className, children, type = 'button', ...rest }: ButtonGroupItemProps) {
  return (
    <button
      type={type}
      className={`pl-bgroup__item${iconOnly ? ' pl-bgroup__item--icon' : ''}${className ? ` ${className}` : ''}`}
      data-active={active ? 'true' : undefined}
      aria-pressed={active === undefined ? undefined : active}
      {...rest}
    >
      {children}
    </button>
  );
}

export default ButtonGroup;
