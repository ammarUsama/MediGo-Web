import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import { AdminService } from './admin.service.js';

@Controller('admin/doctor-requests')
@Roles('ADMIN')
export class AdminController {
  constructor(private readonly adminService: AdminService) {}

  @Get()
  list(
    @Query('status') status?: string,
    @Query('search') search?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.adminService.listDoctorRequests(status, search, page, limit);
  }

  @Patch(':id/approve')
  approveOne(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.approveOne(id);
  }

  @Patch(':id/reject')
  rejectOne(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.adminService.rejectOne(id, body);
  }

  @Post('bulk-approve')
  bulkApprove(@Body() body: unknown) {
    return this.adminService.bulkApprove(body);
  }

  @Post('bulk-reject')
  bulkReject(@Body() body: unknown) {
    return this.adminService.bulkReject(body);
  }

  @Delete(':id')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.adminService.deleteDoctorRequest(id);
  }
}
