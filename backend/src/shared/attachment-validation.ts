import { BadRequestException } from '@nestjs/common';

export const DEFAULT_MAX_BYTES = 5 * 1024 * 1024; // 5 MB decoded binary limit

const DATA_URL_RE = /^data:([a-z0-9.+/-]+);base64,([A-Za-z0-9+/=\r\n]+)$/i;

function detectMagicMime(buf: Buffer): string | null {
  if (buf.length >= 8 &&
      buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47 &&
      buf[4] === 0x0d && buf[5] === 0x0a && buf[6] === 0x1a && buf[7] === 0x0a) {
    return 'image/png';
  }
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }
  if (buf.length >= 12 &&
      buf.subarray(0, 4).toString('ascii') === 'RIFF' &&
      buf.subarray(8, 12).toString('ascii') === 'WEBP') {
    return 'image/webp';
  }
  if (buf.length >= 5 && buf.subarray(0, 5).toString('ascii') === '%PDF-') {
    return 'application/pdf';
  }
  return null;
}

export interface AttachmentOptions {
  fieldName: string;
  allowPdf?: boolean;
  allowHttpUrl?: boolean;
  maxBytes?: number;
}

export function validateAttachmentDataUrl(value: unknown, opts: AttachmentOptions): { dataUrl: string; mimeType: string; sizeBytes: number } {
  const { fieldName, allowPdf = false, allowHttpUrl = false, maxBytes = DEFAULT_MAX_BYTES } = opts;

  if (typeof value !== 'string' || !value.trim()) {
    throw new BadRequestException(`${fieldName} is required and must be a valid base64 data URL`);
  }

  const trimmed = value.trim();

  if (allowHttpUrl && /^https?:\/\/[^\s]+$/i.test(trimmed)) {
    if (trimmed.length > 2048) throw new BadRequestException(`${fieldName} URL is too long`);
    return { dataUrl: trimmed, mimeType: 'image/url', sizeBytes: trimmed.length };
  }

  const match = DATA_URL_RE.exec(trimmed);
  if (!match) {
    throw new BadRequestException(
      `${fieldName} must be a valid base64 data URL (${allowPdf ? 'PNG, JPEG, WebP, or PDF' : 'PNG, JPEG, or WebP'})`,
    );
  }

  let declaredMime = match[1].toLowerCase();
  if (declaredMime === 'image/jpg') declaredMime = 'image/jpeg';

  const allowedMimes = allowPdf
    ? ['image/png', 'image/jpeg', 'image/webp', 'application/pdf']
    : ['image/png', 'image/jpeg', 'image/webp'];

  if (!allowedMimes.includes(declaredMime)) {
    throw new BadRequestException(
      `${fieldName} has unsupported file type "${declaredMime}". Allowed: ${allowedMimes.join(', ')}`,
    );
  }

  const base64Body = match[2].replace(/\s+/g, '');
  if (base64Body.length === 0 || base64Body.length % 4 !== 0) {
    throw new BadRequestException(`${fieldName} contains malformed base64 data`);
  }

  const buffer = Buffer.from(base64Body, 'base64');
  if (buffer.length === 0) {
    throw new BadRequestException(`${fieldName} is empty`);
  }
  if (buffer.length > maxBytes) {
    const mb = Math.round((maxBytes / (1024 * 1024)) * 10) / 10;
    throw new BadRequestException(`${fieldName} exceeds the maximum allowed size of ${mb} MB`);
  }

  const detectedMime = detectMagicMime(buffer);
  if (!detectedMime || detectedMime !== declaredMime) {
    throw new BadRequestException(
      `${fieldName} content does not match a valid ${declaredMime} file`,
    );
  }

  return { dataUrl: trimmed, mimeType: detectedMime, sizeBytes: buffer.length };
}
