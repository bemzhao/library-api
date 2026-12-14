// 分页参数解析与统一的 pagination 响应结构

function readPositiveInt(value, fallback) {
  if (typeof value !== 'string' || !/^[1-9]\d*$/.test(value)) return fallback;
  const n = Number(value);
  return Number.isSafeInteger(n) ? n : fallback;
}

export function parsePagination(query, { defaultPageSize = 10, maxPageSize = 50 } = {}) {
  const page = readPositiveInt(query.page, 1);
  const pageSize = Math.min(readPositiveInt(query.pageSize, defaultPageSize), maxPageSize);
  return { page, pageSize, offset: (page - 1) * pageSize };
}

export function paginationMeta(total, page, pageSize) {
  return {
    page,
    pageSize,
    total,
    totalPages: Math.ceil(total / pageSize),
  };
}
