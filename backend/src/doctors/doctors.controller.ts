import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, UseGuards } from '@nestjs/common';
import { DoctorsService } from './doctors.service.js';

import { DemoGuard } from '../shared/demo.guard.js';

@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Get()
  getAllDoctors(
    @Query('search') search?: string,
    @Query('specialty') specialty?: string,
    @Query('sort') sort?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
    @Query('minPrice') minPrice?: string,
    @Query('maxPrice') maxPrice?: string,
    @Query('minRating') minRating?: string,
    @Query('maxWait') maxWait?: string,
  ) {
    return this.doctorsService.getAllDoctors(search, specialty, sort, page, limit, minPrice, maxPrice, minRating, maxWait);
  }

  @Get('specialty-stats')
  @UseGuards(DemoGuard)
  specialtyStats() { return this.doctorsService.specialtyStats(); }

  @Post('recommendations')
  @UseGuards(DemoGuard)
  recommend(@Body() body: unknown) { return this.doctorsService.recommend(body); }

  @Get(':id')
  getDoctorById(@Param('id', ParseIntPipe) id: number) {
    return this.doctorsService.getDoctorById(id);
  }

  @Post()
  @UseGuards(DemoGuard)
  addDoctor(@Body() body: unknown) {
    return this.doctorsService.addDoctor(body);
  }

  @Patch('bulk-specialty')
  @UseGuards(DemoGuard)
  bulkSpecialty(@Body() body: unknown) {
    return this.doctorsService.bulkSpecialty(body);
  }

  @Patch(':id')
  @UseGuards(DemoGuard)
  updateDoctor(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.doctorsService.updateDoctor(id, body);
  }

  @Delete(':id')
  @UseGuards(DemoGuard)
  deleteDoctor(@Param('id', ParseIntPipe) id: number) {
    return this.doctorsService.deleteDoctor(id);
  }
}
