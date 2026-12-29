import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { ReviewsService } from './reviews.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Controller()
@UseGuards(DemoGuard)
export class ReviewsController {
  constructor(private readonly service: ReviewsService) {}
  @Get('doctors/:id/reviews') getAll(@Param('id', ParseIntPipe) id: number) { return this.service.getAll(id); }
  @Post('doctors/:id/reviews') add(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) { return this.service.add(id, body); }
  @Patch('reviews/:id') update(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) { return this.service.update(id, body); }
  @Delete('reviews/:id') remove(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) { return this.service.remove(id, body); }
}
