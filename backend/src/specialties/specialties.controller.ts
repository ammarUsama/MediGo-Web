import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { SpecialtiesService } from './specialties.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Controller('specialties')
export class SpecialtiesController {
  constructor(private readonly service: SpecialtiesService) {}
  @Get() getAll() { return this.service.getAll(); }
  @Get(':id') getById(@Param('id', ParseIntPipe) id: number) { return this.service.getById(id); }
  @Post() @UseGuards(DemoGuard) add(@Body() body: unknown) { return this.service.add(body); }
  @Patch(':id') @UseGuards(DemoGuard) update(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) { return this.service.update(id, body); }
  @Delete(':id') @UseGuards(DemoGuard) remove(@Param('id', ParseIntPipe) id: number) { return this.service.remove(id); }
}
