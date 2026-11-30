import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { isFiltered, replaceHash, type SearchFilter } from "./router.ts";

const SEARCH_DELAY_MS = 300;

export interface Filter<F extends SearchFilter> {
  /** The filter to apply: the route's, with the query as typed so far. */
  current: F;
  filtered: boolean;
  search: (query: string) => void;
  update: (next: Partial<F>) => void;
  clear: () => void;
}

/**
 * A page's filter, kept in the hash. The search applies as you type, but the hash follows only once
 * typing pauses: Safari throws when a page calls history.replaceState more than 100 times in 30 seconds.
 */
export function useFilter<F extends SearchFilter>(filter: F, link: (filter: F) => string, none: F): Filter<F> {
  const [query, setQuery] = useState(filter.query);
  const pending = useRef<number | undefined>(undefined);
  // Follow the hash when it changes from outside, such as the back button.
  useEffect(() => setQuery(filter.query), [filter.query]);
  // Leaving the page drops a pending update, so it can't pull the user back here.
  useEffect(() => () => clearTimeout(pending.current), []);
  const current = { ...filter, query };
  const update = (next: Partial<F>) => {
    clearTimeout(pending.current);
    if (next.query !== undefined) setQuery(next.query);
    replaceHash(link({ ...current, ...next }));
  };
  return {
    current,
    filtered: isFiltered(current, none),
    search: (value) => {
      setQuery(value);
      clearTimeout(pending.current);
      pending.current = window.setTimeout(() => update({ query: value } as Partial<F>), SEARCH_DELAY_MS);
    },
    update,
    clear: () => update(none),
  };
}

/**
 * Search box, then its match count, then filters and view controls (`children`) right-aligned.
 * "Clear filters" goes first among those, so the rest stay put when it appears.
 */
export function Toolbar<F extends SearchFilter>({
  filter,
  placeholder,
  label,
  shown,
  total,
  crowded,
  autoFocus,
  children,
}: {
  filter: Filter<F>;
  placeholder: string;
  /** For screen readers, when the placeholder lists fields rather than naming what it filters. */
  label?: string;
  shown: number;
  total: number;
  /** With many filters, a narrower search box. */
  crowded?: boolean;
  autoFocus?: boolean;
  children?: ComponentChildren;
}) {
  return (
    <div class={`toolbar ${crowded ? "toolbar-crowded" : ""}`}>
      <input
        type="search"
        placeholder={placeholder}
        value={filter.current.query}
        onInput={(e) => filter.search(e.currentTarget.value)}
        aria-label={label ?? placeholder}
        // biome-ignore lint/a11y/noAutofocus: only where filtering is the point of the page
        autoFocus={autoFocus}
      />
      <span class="muted">
        {shown} of {total}
      </span>
      <div class="toolbar-end">
        {filter.filtered && (
          <button type="button" class="clear-filters" onClick={filter.clear}>
            Clear filters
          </button>
        )}
        {children}
      </div>
    </div>
  );
}
