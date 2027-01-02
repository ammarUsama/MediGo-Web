import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Req } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { AuthRequest } from '../auth/auth.types.js';
import { ReviewsService } from './reviews.service.js';

@Controller()
export class ReviewsController {
  constructor(private readonly service: ReviewsService) {}

  @Public()
  @Get('doctors/:id/reviews')
  getAll(@Param('id', ParseIntPipe) id: number, @Req() req: AuthRequest) {
    return this.service.getAll(id, req.user?.id);
  }

  @Post('doctors/:id/reviews')
  @Roles('PATIENT')
  add(@Param('id', ParseIntPipe) id: number, @Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.add(id, req.user!.id, body);
  }

  @Patch('reviews/:id')
  @Roles('PATIENT')
  update(@Param('id', ParseIntPipe) id: number, @Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.update(id, req.user!.id, body);
  }

  @Delete('reviews/:id')
  @Roles('PATIENT')
  remove(@Param('id', ParseIntPipe) id: number, @Req() req: AuthRequest) {
    return this.service.remove(id, req.user!.id);
  }
}
