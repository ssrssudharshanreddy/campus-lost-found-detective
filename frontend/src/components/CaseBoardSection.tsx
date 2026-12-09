import { Database, Search, X } from 'lucide-react';
import type { CampusZoneResponse, ItemResponse, ItemType } from '../types';
import { CATEGORY_LABELS } from '../utils/formatters';
import { ItemCard } from './ItemCard';

interface CaseBoardSectionProps {
  items: ItemResponse[];
  filteredItems: ItemResponse[];
  zones: CampusZoneResponse[];
  typeFilter: ItemType | '';
  zoneFilter: string;
  categoryFilter: string;
  statusFilter: string;
  searchQuery: string;
  hasActiveFilters: boolean;
  isSeeding: boolean;
  matchingItemId: string | null;
  onTypeFilterChange: (value: ItemType | '') => void;
  onZoneFilterChange: (value: string) => void;
  onCategoryFilterChange: (value: string) => void;
  onStatusFilterChange: (value: string) => void;
  onSearchQueryChange: (value: string) => void;
  onClearFilters: () => void;
  onSeedDemo: () => void;
  onInspectItem: (item: ItemResponse) => void;
  onRunMatch: (itemId: string) => void;
}

/** Case Board filter bar, empty states, and accessible ItemCard grid. */
export function CaseBoardSection({
  items,
  filteredItems,
  zones,
  typeFilter,
  zoneFilter,
  categoryFilter,
  statusFilter,
  searchQuery,
  hasActiveFilters,
  isSeeding,
  matchingItemId,
  onTypeFilterChange,
  onZoneFilterChange,
  onCategoryFilterChange,
  onStatusFilterChange,
  onSearchQueryChange,
  onClearFilters,
  onSeedDemo,
  onInspectItem,
  onRunMatch,
}: CaseBoardSectionProps) {
  return (
    <section aria-labelledby="case-board-heading" className="space-y-5">
      <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm">
        <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h2 id="case-board-heading" className="text-lg font-bold text-slate-900">
              Campus Lost &amp; Found Case Board
            </h2>
            <p className="text-sm text-slate-700">
              Showing <span className="font-bold tabular-nums">{filteredItems.length}</span> of{' '}
              <span className="font-bold tabular-nums">{items.length}</span> profiled reports (PII
              redacted publicly).
            </p>
          </div>

          {hasActiveFilters ? (
            <button
              type="button"
              onClick={onClearFilters}
              className="inline-flex items-center gap-1 self-start rounded-lg border border-slate-300 bg-slate-50 px-3 py-1.5 text-xs font-semibold text-slate-900 hover:bg-slate-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Clear Filters</span>
            </button>
          ) : null}
        </div>

        <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
          <div>
            <label htmlFor="filter-search" className="block text-xs font-semibold text-slate-800">
              Search Cases
            </label>
            <div className="relative mt-1">
              <Search
                className="pointer-events-none absolute left-2.5 top-2.5 h-4 w-4 text-slate-500"
                aria-hidden="true"
              />
              <input
                id="filter-search"
                type="search"
                value={searchQuery}
                onChange={(e) => onSearchQueryChange(e.target.value)}
                placeholder="Title, color, brand…"
                className="block w-full rounded-lg border border-slate-300 bg-white py-2 pl-8 pr-3 text-xs text-slate-900 placeholder:text-slate-500 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              />
            </div>
          </div>

          <div>
            <label htmlFor="filter-type" className="block text-xs font-semibold text-slate-800">
              Report Type
            </label>
            <select
              id="filter-type"
              value={typeFilter}
              onChange={(e) => onTypeFilterChange(e.target.value as ItemType | '')}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value="">All (Lost &amp; Found)</option>
              <option value="lost">Lost Only</option>
              <option value="found">Found Only</option>
            </select>
          </div>

          <div>
            <label htmlFor="filter-zone" className="block text-xs font-semibold text-slate-800">
              Campus Zone
            </label>
            <select
              id="filter-zone"
              value={zoneFilter}
              onChange={(e) => onZoneFilterChange(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value="">All Campus Zones</option>
              {zones.map((zone) => (
                <option key={zone.id} value={zone.id}>
                  {zone.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-category" className="block text-xs font-semibold text-slate-800">
              Category
            </label>
            <select
              id="filter-category"
              value={categoryFilter}
              onChange={(e) => onCategoryFilterChange(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value="">All Categories</option>
              {Object.entries(CATEGORY_LABELS).map(([key, label]) => (
                <option key={key} value={key}>
                  {label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="filter-status" className="block text-xs font-semibold text-slate-800">
              Status
            </label>
            <select
              id="filter-status"
              value={statusFilter}
              onChange={(e) => onStatusFilterChange(e.target.value)}
              className="mt-1 block w-full rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-medium text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
            >
              <option value="">All Statuses</option>
              <option value="open">Open</option>
              <option value="matched">Matched</option>
              <option value="verifying">Verifying</option>
              <option value="ready_for_pickup">Ready for Pickup</option>
              <option value="recovered">Recovered</option>
            </select>
          </div>
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white p-10 text-center">
          <Search className="mx-auto h-8 w-8 text-slate-500" aria-hidden="true" />
          <h3 className="mt-3 text-base font-bold text-slate-900">
            {items.length === 0
              ? 'No campus cases reported yet'
              : 'No cases match the selected filters'}
          </h3>
          <p className="mt-1 text-sm text-slate-700">
            {items.length === 0
              ? 'Click "Seed Demo Cases" to load realistic campus lost & found pairs, or report a new item.'
              : 'Try clearing one or more filters to view all active cases.'}
          </p>
          <div className="mt-4 flex flex-wrap justify-center gap-2">
            {items.length === 0 ? (
              <button
                type="button"
                onClick={onSeedDemo}
                disabled={isSeeding}
                className="inline-flex items-center gap-1.5 rounded-lg bg-indigo-700 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                <Database className="h-4 w-4" aria-hidden="true" />
                <span>Seed Demo Cases</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={onClearFilters}
                className="rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-semibold text-slate-900 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-600 focus-visible:ring-offset-2"
              >
                Reset Filters
              </button>
            )}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
          {filteredItems.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onInspect={onInspectItem}
              onRunMatch={(selected) => onRunMatch(selected.id)}
              isMatching={matchingItemId === item.id}
            />
          ))}
        </div>
      )}
    </section>
  );
}
