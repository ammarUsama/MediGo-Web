import { ArgumentsHost, Catch, ExceptionFilter, HttpException, Logger } from '@nestjs/common';
import type { Response } from 'express';

@Catch()
export class ApiErrorFilter implements ExceptionFilter {
  private logger = new Logger(ApiErrorFilter.name);

  catch(error: unknown, host: ArgumentsHost) {
    let response = host.switchToHttp().getResponse<Response>();
    if (error instanceof HttpException) {
      let status = error.getStatus();
      let data = error.getResponse();
      response.status(status).json(typeof data === 'string' ? { statusCode: status, message: data } : data);
      return;
    }
    let code = (error as { code?: string })?.code;
    let status = 500;
    let message = 'Internal server error';
    if (code === '23505' || code === '23503') { status = 409; message = 'Record conflict'; }
    else if (code === '23514' || code === '22001' || code === '22003' || code === '23502') { status = 400; message = 'Invalid data'; }
    else if (code === 'ECONNREFUSED' || code === '57P01' || code === '08006') { status = 503; message = 'Database unavailable'; }
    if (status >= 500) this.logger.error('Request failed: ' + (code ?? 'unknown error'));
    response.status(status).json({ statusCode: status, message });
  }
}
