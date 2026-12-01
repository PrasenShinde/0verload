import { useMemo, useState } from 'react';
import { ChevronsUpDown, Search, X } from 'lucide-react';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Checkbox } from '@/components/ui/checkbox';
import { cn } from '@/lib/utils';
import { inputClass } from '@/components/ui/input';

/**
 * Searchable multi-select with chips.
 * options: [{ value, label, description?, group?, prefix? (ReactNode) }]
 */
export function MultiSelect({
  options = [],
  value = [],
  onChange,
  placeholder = 'Select…',
  emptyText = 'Nothing to choose from',
  id,
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');

  const selected = useMemo(() => options.filter((o) => value.includes(o.value)), [options, value]);

  const groups = useMemo(() => {
    const q = query.trim().toLowerCase();
    const filtered = options.filter(
      (o) => !q || o.label.toLowerCase().includes(q) || o.description?.toLowerCase().includes(q)
    );
    const map = new Map();
    filtered.forEach((o) => {
      const g = o.group || '';
      if (!map.has(g)) map.set(g, []);
      map.get(g).push(o);
    });
    return [...map.entries()];
  }, [options, query]);

  const toggle = (v) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          id={id}
          type="button"
          className={cn(inputClass, 'h-auto min-h-10 cursor-pointer flex-wrap items-center gap-1.5 py-1.5 text-left')}
        >
          {selected.length ? (
            selected.map((o) => (
              <span
                key={o.value}
                className="inline-flex items-center gap-1 rounded-md bg-secondary py-0.5 pl-2 pr-1 text-xs font-medium"
              >
                {o.prefix}
                {o.label}
                <span
                  role="button"
                  tabIndex={-1}
                  aria-label={`Remove ${o.label}`}
                  className="rounded p-0.5 text-muted-foreground hover:bg-background hover:text-foreground"
                  onClick={(e) => {
                    e.stopPropagation();
                    toggle(o.value);
                  }}
                >
                  <X className="size-3" />
                </span>
              </span>
            ))
          ) : (
            <span className="text-muted-foreground/80">{placeholder}</span>
          )}
          <ChevronsUpDown className="ml-auto size-4 shrink-0 text-muted-foreground" />
        </button>
      </PopoverTrigger>
      <PopoverContent className="w-[var(--radix-popover-trigger-width)] min-w-[260px] p-0">
        <div className="flex items-center gap-2 border-b px-3">
          <Search className="size-4 text-muted-foreground" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search…"
            className="h-10 w-full bg-transparent text-sm outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="scrollbar-thin max-h-64 overflow-y-auto p-1">
          {groups.length === 0 && <p className="px-3 py-6 text-center text-sm text-muted-foreground">{emptyText}</p>}
          {groups.map(([group, items]) => (
            <div key={group || 'default'} className="py-1">
              {group && <p className="px-2.5 pb-1 pt-1.5 text-xs font-semibold text-muted-foreground">{group}</p>}
              {items.map((o) => (
                <label
                  key={o.value}
                  className="flex cursor-pointer items-center gap-3 rounded-lg px-2.5 py-2 text-sm hover:bg-accent"
                >
                  <Checkbox checked={value.includes(o.value)} onCheckedChange={() => toggle(o.value)} />
                  {o.prefix}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{o.label}</span>
                    {o.description && (
                      <span className="block truncate text-xs text-muted-foreground">{o.description}</span>
                    )}
                  </span>
                </label>
              ))}
            </div>
          ))}
        </div>
        {value.length > 0 && (
          <div className="flex items-center justify-between border-t px-3 py-2 text-xs text-muted-foreground">
            <span>{value.length} selected</span>
            <button type="button" className="font-medium text-foreground hover:underline" onClick={() => onChange([])}>
              Clear
            </button>
          </div>
        )}
      </PopoverContent>
    </Popover>
  );
}
