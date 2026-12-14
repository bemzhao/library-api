// 参数校验小工具：校验失败统一抛出 400，由错误处理中间件转成 JSON 响应
import { httpError } from './errors.js';

// 请求体必须是 JSON 对象
export function requireObjectBody(body) {
  if (body === null || typeof body !== 'object' || Array.isArray(body)) {
    throw httpError(400, '请求体必须是 JSON 对象');
  }
  return body;
}

// 路径参数里的正整数 id，例如 /books/12 -> 12
export function parseId(value, field = 'id') {
  const str = typeof value === 'number' ? String(value) : value;
  if (typeof str !== 'string' || !/^[1-9]\d*$/.test(str)) {
    throw httpError(400, `${field} 必须是正整数`);
  }
  const id = Number(str);
  if (!Number.isSafeInteger(id)) {
    throw httpError(400, `${field} 过大`);
  }
  return id;
}

// 查询字符串里的正整数，例如 ?memberId=2
export function parsePositiveIntQuery(value, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw httpError(400, `${field} 必须是正整数`);
  }
  return parseId(value, field);
}

// 查询字符串必须是单个字符串，防止 ?q=a&q=b 这种数组把 SQL 参数弄乱
export function parseQueryString(value, field) {
  if (value === undefined) return undefined;
  if (typeof value !== 'string') {
    throw httpError(400, `${field} 必须是字符串`);
  }
  return value;
}

// 字符串字段：undefined 表示“没传”（更新时保持原值）
// allowNull: true 表示允许 null 或空字符串（例如清空 summary）
export function parseText(value, field, { maxLength = 255, allowNull = false } = {}) {
  if (value === undefined) return undefined;
  if (value === null) {
    if (allowNull) return null;
    throw httpError(400, `${field} 不能为空`);
  }
  if (typeof value !== 'string') {
    throw httpError(400, `${field} 必须是字符串`);
  }
  const trimmed = value.trim();
  if (trimmed.length > maxLength) {
    throw httpError(400, `${field} 长度不能超过 ${maxLength}`);
  }
  if (trimmed === '') {
    if (allowNull) return null;
    throw httpError(400, `${field} 不能为空`);
  }
  return trimmed;
}

// 必填字符串
export function requireText(value, field, options) {
  if (value === undefined) {
    throw httpError(400, `缺少必填字段：${field}`);
  }
  const result = parseText(value, field, options);
  if (result === null) {
    throw httpError(400, `${field} 不能为空`);
  }
  return result;
}

// 可选字符串（更新接口用）：没传返回 undefined
export function optionalText(value, field, options) {
  return parseText(value, field, options);
}

// 整数字段校验（请求体里必须真的是 JSON 数字，不接受 "123" 这种字符串）
export function parseIntValue(
  value,
  field,
  { min = Number.MIN_SAFE_INTEGER, max = Number.MAX_SAFE_INTEGER } = {}
) {
  if (typeof value !== 'number' || !Number.isInteger(value)) {
    throw httpError(400, `${field} 必须是整数`);
  }
  if (value < min || value > max) {
    if (min === 1 && max === Number.MAX_SAFE_INTEGER) {
      throw httpError(400, `${field} 必须是正整数`);
    }
    throw httpError(400, `${field} 超出允许范围（${min}–${max}）`);
  }
  return value;
}

export function requireInt(value, field, options) {
  if (value === undefined) {
    throw httpError(400, `缺少必填字段：${field}`);
  }
  return parseIntValue(value, field, options);
}

export function optionalInt(value, field, options) {
  if (value === undefined) return undefined;
  return parseIntValue(value, field, options);
}

export function parseEmail(value) {
  const email = requireText(value, 'email', { maxLength: 254 }).toLowerCase();
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw httpError(400, 'email 格式不正确');
  }
  return email;
}

// 密码只在注册/设置密码时校验强度；登录时只判断空不空，避免泄露规则
export function parsePassword(value) {
  if (value === undefined) {
    throw httpError(400, '缺少必填字段：password');
  }
  if (typeof value !== 'string') {
    throw httpError(400, 'password 必须是字符串');
  }
  if (value.length < 6 || value.length > 128) {
    throw httpError(400, 'password 长度需为 6–128 位');
  }
  if (value.trim().length === 0) {
    throw httpError(400, 'password 不能全为空格');
  }
  return value;
}

// 只接受正整数数组（去重），例如 genreIds: [1, 2]
export function optionalIdArray(value, field, { maxItems = 50 } = {}) {
  if (value === undefined) return undefined;
  if (!Array.isArray(value)) {
    throw httpError(400, `${field} 必须是整数数组`);
  }
  if (value.length > maxItems) {
    throw httpError(400, `${field} 最多 ${maxItems} 项`);
  }
  const ids = value.map((item, index) =>
    parseIntValue(item, `${field}[${index}]`, { min: 1 })
  );
  return [...new Set(ids)];
}

export function parseBooleanQuery(value, field) {
  if (value === undefined) return undefined;
  if (value === 'true') return true;
  if (value === 'false') return false;
  throw httpError(400, `${field} 只能是 true 或 false`);
}
