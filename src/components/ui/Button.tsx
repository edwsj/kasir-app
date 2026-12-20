import type { ButtonHTMLAttributes } from 'react';
import { cn } from '@/lib/cn';

const variants = {
  primary: 'bg-primary text-on-primary',
  secondary: 'bg-sunken text-ink',
  ghost: 'text-primary',
  danger: 'bg-danger text-on-danger',
};

interface Props extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: keyof typeof variants;
  size?: 'md' | 'lg';
  block?: boolean;
}

export function Button({
  variant = 'primary',
  size = 'md',
  block,
  className,
  type = 'button',
  ...rest
}: Props) {
  return (
    <button
      type={type}
      className={cn(
        'inline-flex items-center justify-center gap-2 rounded-xl px-5 font-semibold transition-transform select-none active:scale-[0.98] disabled:pointer-events-none disabled:opacity-40',
        size === 'lg' ? 'min-h-14 text-lg' : 'min-h-12 text-base',
        block && 'w-full',
        variants[variant],
        className,
      )}
      {...rest}
    />
  );
}
