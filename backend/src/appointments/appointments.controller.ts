import { Body, Controller, Delete, Get, Param, ParseIntPipe, Patch, Post, Query, Req } from '@nestjs/common';
import { Public } from '../auth/public.decorator.js';
import { Roles } from '../auth/roles.decorator.js';
import type { AuthRequest } from '../auth/auth.types.js';
import { AppointmentsService } from './appointments.service.js';

@Controller('appointments')
export class AppointmentsController {
  constructor(private readonly service: AppointmentsService) {}

  @Public()
  @Get('availability/:doctorId')
  availability(@Param('doctorId', ParseIntPipe) doctorId: number, @Query('date') date?: string) {
    return this.service.getAvailability(doctorId, date);
  }

  @Post()
  @Roles('PATIENT')
  book(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.book(req.user!.id, body);
  }

  @Get('me')
  @Roles('PATIENT')
  listMine(
    @Req() req: AuthRequest,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listForPatient(req.user!.id, status, page, limit);
  }

  @Get('doctor/me')
  @Roles('DOCTOR')
  listForDoctor(
    @Req() req: AuthRequest,
    @Query('status') status?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listForDoctorUser(req.user!.id, status, page, limit);
  }

  @Get('transactions/me')
  @Roles('PATIENT', 'DOCTOR')
  listTransactions(
    @Req() req: AuthRequest,
    @Query('paymentStatus') paymentStatus?: string,
    @Query('paymentMethod') paymentMethod?: string,
    @Query('from') from?: string,
    @Query('to') to?: string,
    @Query('lastMonths') lastMonths?: string,
    @Query('page') page?: string,
    @Query('limit') limit?: string,
  ) {
    return this.service.listTransactions(
      req.user!.id,
      req.user!.role,
      paymentStatus,
      paymentMethod,
      from,
      to,
      lastMonths,
      page,
      limit,
    );
  }

  @Get(':id')
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  getById(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.getById(req.user!.id, req.user!.role, id);
  }

  @Patch(':id/payment')
  @Roles('PATIENT')
  submitPayment(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.service.submitPayment(req.user!.id, id, body);
  }

  @Patch(':id/payment/confirm')
  @Roles('DOCTOR')
  confirmPayment(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.confirmPayment(req.user!.id, id);
  }

  @Patch(':id/confirm')
  @Roles('DOCTOR')
  confirm(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.confirm(req.user!.id, id);
  }

  @Patch(':id/cancel')
  @Roles('PATIENT', 'DOCTOR', 'ADMIN')
  cancel(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.cancel(req.user!.id, req.user!.role, id);
  }

  @Patch(':id/done')
  @Roles('DOCTOR')
  markDone(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.markDone(req.user!.id, id);
  }

  @Delete(':id')
  @Roles('ADMIN')
  remove(@Param('id', ParseIntPipe) id: number) {
    return this.service.remove(id);
  }
}
