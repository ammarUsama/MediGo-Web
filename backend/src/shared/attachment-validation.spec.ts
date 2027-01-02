import { BadRequestException } from '@nestjs/common';
import { validateAttachmentDataUrl } from './attachment-validation.js';

// Real 1x1 PNG binary (valid PNG header + IHDR + IDAT + IEND)
const REAL_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=';
// Real minimal PDF binary starting with %PDF-1.4
const REAL_PDF_DATA_URL =
  'data:application/pdf;base64,' + Buffer.from('%PDF-1.4\n1 0 obj\n<<>>\nendobj\n%%EOF', 'utf-8').toString('base64');

describe('validateAttachmentDataUrl', () => {
  it('accepts a real binary PNG image', () => {
    const res = validateAttachmentDataUrl(REAL_PNG_DATA_URL, { fieldName: 'paymentAttachment' });
    expect(res.mimeType).toBe('image/png');
    expect(res.sizeBytes).toBeGreaterThan(0);
  });

  it('rejects arbitrary text pretending to be a PNG data URL', () => {
    const fake = 'data:image/png;base64,' + Buffer.from('not-an-image').toString('base64');
    expect(() => validateAttachmentDataUrl(fake, { fieldName: 'paymentAttachment' })).toThrow(BadRequestException);
  });

  it('rejects PDF for image-only payment receipts but allows PDF for doctor documents', () => {
    expect(() =>
      validateAttachmentDataUrl(REAL_PDF_DATA_URL, { fieldName: 'paymentAttachment', allowPdf: false }),
    ).toThrow(BadRequestException);

    const res = validateAttachmentDataUrl(REAL_PDF_DATA_URL, { fieldName: 'licensePhoto', allowPdf: true });
    expect(res.mimeType).toBe('application/pdf');
  });

  it('rejects files exceeding maxBytes', () => {
    expect(() =>
      validateAttachmentDataUrl(REAL_PNG_DATA_URL, { fieldName: 'paymentAttachment', maxBytes: 10 }),
    ).toThrow(BadRequestException);
  });
});
