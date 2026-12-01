import { cva } from 'class-variance-authority';
import { cn } from '@/lib/utils';

const badgeVariants = cva(
  'inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium [&_svg]:size-3',
  {
    variants: {
      variant: {
        default: 'bg-secondary text-secondary-foreground',
        org: 'bg-org/10 text-org-ink',
        outline: 'border text-muted-foreground',
        success: 'bg-status-done/10 text-status-done',
        destructive: 'bg-destructive/10 text-destructive',
        admin: 'bg-primary text-primary-foreground',
      },
    },
    defaultVariants: { variant: 'default' },
  }
);

export function Badge({ className, variant, ...props }) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}
