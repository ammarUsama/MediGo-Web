import { jest } from '@jest/globals';
import { EmailService } from './email.service.js';
import { GeocodingService } from '../geocoding/geocoding.service.js';

describe('External APIs failure handling', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    delete process.env.EMAIL_API_KEY;
  });

  it('EmailService returns sent:false safely when EMAIL_API_KEY is not set', async () => {
    delete process.env.EMAIL_API_KEY;
    const service = new EmailService();
    const res = await service.send({ to: 'user@example.com', subject: 'Test', html: '<p>Hi</p>' });
    expect(res.sent).toBe(false);
  });

  it('GeocodingService returns null safely on network failure', async () => {
    global.fetch = jest.fn(() => Promise.reject(new Error('Network down'))) as unknown as typeof fetch;
    const service = new GeocodingService();
    const coords = await service.geocode('Gaza, Palestine');
    expect(coords).toBeNull();
  });
});
