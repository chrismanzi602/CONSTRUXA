import type { PaginationInput } from '../repositories/contracts';

const DEFAULT_PAGE_SIZE = 25;
const MAX_PAGE_SIZE = 100;

export function parsePaginationQuery(
  query: Record<string, unknown>,
  allowedSortFields: string[] = ['createdAt', 'updatedAt', 'name']
): PaginationInput {
  const rawPage = Number(query.page);
  const rawPageSize = Number(query.pageSize ?? query.limit);

  const page = Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const pageSize =
    Number.isInteger(rawPageSize) && rawPageSize > 0
      ? Math.min(rawPageSize, MAX_PAGE_SIZE)
      : DEFAULT_PAGE_SIZE;

  const search = typeof query.search === 'string' && query.search.trim().length > 0
    ? query.search.trim().slice(0, 120)
    : undefined;

  const requestedSort = typeof query.sortBy === 'string' ? query.sortBy : undefined;
  const sortBy = requestedSort && allowedSortFields.includes(requestedSort)
    ? requestedSort
    : allowedSortFields[0];

  const sortOrder = query.sortOrder === 'asc' ? 'asc' : 'desc';

  const reserved = new Set(['page', 'pageSize', 'limit', 'search', 'sortBy', 'sortOrder']);
  const filters: Record<string, string | number | boolean | undefined> = {};
  for (const [key, val] of Object.entries(query)) {
    if (reserved.has(key)) continue;
    if (typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
      filters[key] = val;
    }
  }

  return { page, pageSize, search, sortBy, sortOrder, filters };
}
