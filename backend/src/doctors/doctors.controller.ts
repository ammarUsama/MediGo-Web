import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { DoctorsService } from './doctors.service.js';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';

@Controller('doctors')
export class DoctorsController {
  constructor(private readonly doctorsService: DoctorsService) {}

  @Public()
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
  @Roles('ADMIN')
  specialtyStats() { return this.doctorsService.specialtyStats(); }

  @Post('recommendations')
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  recommend(@Body() body: unknown) { return this.doctorsService.recommend(body); }

  @Public()
  @Get(':id')
  getDoctorById(@Param('id', ParseIntPipe) id: number) {
    return this.doctorsService.getDoctorById(id);
  }

  @Post()
  @Roles('ADMIN')
  addDoctor(@Body() body: unknown) {
    return this.doctorsService.addDoctor(body);
  }

  @Patch('bulk-specialty')
  @Roles('ADMIN')
  bulkSpecialty(@Body() body: unknown) {
    return this.doctorsService.bulkSpecialty(body);
  }

  @Patch(':id')
  @Roles('ADMIN')
  updateDoctor(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.doctorsService.updateDoctor(id, body);
  }

  @Delete(':id')
  @Roles('ADMIN')
  deleteDoctor(@Param('id', ParseIntPipe) id: number) {
    return this.doctorsService.deleteDoctor(id);
  }
}
