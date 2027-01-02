import { Injectable, Logger } from '@nestjs/common';

export interface Coordinates {
  lat: number;
  lng: number;
}

@Injectable()
export class GeocodingService {
  private readonly logger = new Logger(GeocodingService.name);

  async geocode(addressQuery: string): Promise<Coordinates | null> {
    const clean = addressQuery.trim();
    if (!clean) return null;

    try {
      const url = new URL('https://nominatim.openstreetmap.org/search');
      url.searchParams.set('q', clean);
      url.searchParams.set('format', 'json');
      url.searchParams.set('limit', '1');

      const userAgent = process.env.NOMINATIM_USER_AGENT ?? 'medigo-web-student-project (contact: team@medigo.local)';
      const response = await fetch(url, {
        headers: { 'User-Agent': userAgent },
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        this.logger.warn(`Nominatim returned HTTP ${response.status}`);
        return null;
      }

      const results = (await response.json()) as { lat: string; lon: string }[];
      if (!Array.isArray(results) || results.length === 0) return null;

      const lat = Number(results[0].lat);
      const lng = Number(results[0].lon);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || lat < -90 || lat > 90 || lng < -180 || lng > 180) {
        return null;
      }

      return { lat, lng };
    } catch (err) {
      this.logger.warn(`Geocoding failed safely: ${(err as Error).message}`);
      return null;
    }
  }
}
