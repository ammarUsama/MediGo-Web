import { BadRequestException } from '@nestjs/common';

export function readBody(body: unknown, fields: string[]) {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequestException('Invalid body');
  let data = body as Record<string, unknown>;
  for (let key of Object.keys(data)) {
    if (!fields.includes(key)) throw new BadRequestException('Unknown field: ' + key);
  }
  return data;
}

export function readText(value: unknown, max: number) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > max) throw new BadRequestException('Invalid text');
  return value.trim();
}

export function readId(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 2147483647) throw new BadRequestException('Invalid ID');
  return value;
}

export function readRating(value: unknown) {
  if (typeof value !== 'number' || !Number.isInteger(value) || value < 1 || value > 5) throw new BadRequestException('Rating must be an integer from 1 to 5');
  return value;
}

export function readNumber(value: unknown, min: number, max: number, query = false, integer = false) {
  if (query && typeof value === 'string' && /^\d+(\.\d+)?$/.test(value)) value = Number(value);
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max || (integer && !Number.isInteger(value))) throw new BadRequestException('Invalid number');
  return value;
}
