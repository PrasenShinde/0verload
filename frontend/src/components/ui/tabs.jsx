import { useEffect, useRef } from 'react';
import * as TabsPrimitive from '@radix-ui/react-tabs';
import { cn } from '@/lib/utils';

export const Tabs = TabsPrimitive.Root;

export function TabsList({ className, ...props }) {
  const ref = useRef(null);
  // On narrow screens the tab row scrolls sideways: keep the active tab in view (without moving the page).
  useEffect(() => {
    const list = ref.current;
    if (!list) return undefined;
    const sync = () => {
      const el = list.querySelector('[role="tab"][data-state="active"]');
      if (!el) return;
      const left = el.offsetLeft;
      const right = left + el.offsetWidth;
      if (left < list.scrollLeft) list.scrollLeft = Math.max(0, left - 16);
      else if (right > list.scrollLeft + list.clientWidth) list.scrollLeft = right - list.clientWidth + 16;
    };
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(list, { attributes: true, subtree: true, attributeFilter: ['data-state'] });
    return () => observer.disconnect();
  }, []);
  return (
    <TabsPrimitive.List
      ref={ref}
      className={cn('scrollbar-thin relative flex items-center gap-1 overflow-x-auto overflow-y-hidden border-b', className)}
      {...props}
    />
  );
}

/** Underline-style tab: the active tab is marked with the organisation accent. */
export function TabsTrigger({ className, ...props }) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        'focus-ring relative -mb-px inline-flex items-center gap-2 whitespace-nowrap rounded-t-md border-b-2 border-transparent px-3 pb-3 pt-2 text-sm font-medium text-muted-foreground transition-colors hover:text-foreground data-[state=active]:border-org data-[state=active]:text-foreground [&_svg]:size-4',
        className
      )}
      {...props}
    />
  );
}

export function TabsContent({ className, ...props }) {
  return <TabsPrimitive.Content className={cn('pt-6 focus-visible:outline-none', className)} {...props} />;
}
