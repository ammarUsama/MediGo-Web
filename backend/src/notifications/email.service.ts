import { Injectable, Logger } from '@nestjs/common';

export interface SendEmailParams {
  to: string;
  subject: string;
  html: string;
}

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);

  async send(params: SendEmailParams): Promise<{ sent: boolean; reason?: string }> {
    if (!params.to || !params.to.includes('@')) {
      return { sent: false, reason: 'No valid recipient email' };
    }

    const apiKey = process.env.EMAIL_API_KEY;
    const from = process.env.EMAIL_FROM ?? 'MediGo <onboarding@resend.dev>';

    if (!apiKey) {
      this.logger.warn(`EMAIL_API_KEY not configured — skipped email "${params.subject}"`);
      return { sent: false, reason: 'Email integration not configured' };
    }

    try {
      const response = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from,
          to: params.to,
          subject: params.subject,
          html: params.html,
        }),
        signal: AbortSignal.timeout(5000),
      });

      if (!response.ok) {
        this.logger.error(`Resend API returned HTTP ${response.status}`);
        return { sent: false, reason: `Provider error ${response.status}` };
      }
      return { sent: true };
    } catch (err) {
      this.logger.error(`Email delivery failed: ${(err as Error).message}`);
      return { sent: false, reason: 'Network error' };
    }
  }
}
