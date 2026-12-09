import { useCallback, useMemo, useState } from 'react';
import type { ItemResponse, ItemType } from '../types';

/** State and memoized filter logic for the Case Board item grid. */
export function useCaseFilters(items: ItemResponse[]) {
  const [typeFilter, setTypeFilter] = useState<ItemType | ''>('');
  const [zoneFilter, setZoneFilter] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [searchQuery, setSearchQuery] = useState('');

  const filteredItems = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return items.filter((item) => {
      if (typeFilter && item.item_type !== typeFilter) return false;
      if (zoneFilter && item.campus_zone !== zoneFilter) return false;
      if (categoryFilter && item.category !== categoryFilter) return false;
      if (statusFilter && item.status !== statusFilter) return false;
      if (query) {
        const haystack = [
          item.title,
          item.description,
          item.brand,
          item.primary_color,
          item.location_detail,
          item.category,
          ...item.distinguishing_features,
        ]
          .join(' ')
          .toLowerCase();
        if (!haystack.includes(query)) return false;
      }
      return true;
    });
  }, [items, typeFilter, zoneFilter, categoryFilter, statusFilter, searchQuery]);

  const hasActiveFilters = Boolean(
    typeFilter || zoneFilter || categoryFilter || statusFilter || searchQuery.trim()
  );

  const clearFilters = useCallback(() => {
    setTypeFilter('');
    setZoneFilter('');
    setCategoryFilter('');
    setStatusFilter('');
    setSearchQuery('');
  }, []);

  const wouldHideItem = useCallback(
    (item: ItemResponse): boolean => {
      if (typeFilter && item.item_type !== typeFilter) return true;
      if (zoneFilter && item.campus_zone !== zoneFilter) return true;
      if (categoryFilter && item.category !== categoryFilter) return true;
      if (statusFilter && item.status !== statusFilter) return true;
      const query = searchQuery.trim().toLowerCase();
      if (!query) return false;
      const haystack = [
        item.title,
        item.description,
        item.brand,
        item.primary_color,
        item.location_detail,
        item.category,
        ...item.distinguishing_features,
      ]
        .join(' ')
        .toLowerCase();
      return !haystack.includes(query);
    },
    [typeFilter, zoneFilter, categoryFilter, statusFilter, searchQuery]
  );

  return {
    typeFilter,
    setTypeFilter,
    zoneFilter,
    setZoneFilter,
    categoryFilter,
    setCategoryFilter,
    statusFilter,
    setStatusFilter,
    searchQuery,
    setSearchQuery,
    filteredItems,
    hasActiveFilters,
    clearFilters,
    wouldHideItem,
  };
}
