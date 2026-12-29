import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const styles = cva(
  'inline-flex items-center justify-center gap-2 rounded-md font-medium transition-colors duration-150 disabled:opacity-50 [&_svg]:size-5 [&_svg]:shrink-0',
  {
    variants: {
      variant: {
        primary: 'bg-primary text-on-primary hover:bg-primary-hover',
        secondary: 'border border-input bg-surface text-foreground hover:bg-muted',
        destructive: 'bg-destructive text-on-destructive hover:bg-destructive-hover',
        ghost: 'text-muted-foreground hover:bg-muted hover:text-foreground',
      },
      size: {
        default: 'min-h-11 px-4',
        icon: 'size-11',
      },
    },
    defaultVariants: { variant: 'primary', size: 'default' },
  }
);

export function Button({ variant, size, className, type = 'button', ...props }) {
  return <button type={type} className={cn(styles({ variant, size }), className)} {...props} />;
}
