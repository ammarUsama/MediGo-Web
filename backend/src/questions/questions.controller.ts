import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, Req } from '@nestjs/common';
import { Roles } from '../auth/roles.decorator.js';
import type { AuthRequest } from '../auth/auth.types.js';
import { QuestionsService } from './questions.service.js';

@Controller('questions')
export class QuestionsController {
  constructor(private readonly service: QuestionsService) {}

  @Post()
  @Roles('PATIENT')
  add(@Req() req: AuthRequest, @Body() body: unknown) {
    return this.service.add(req.user!.id, body);
  }

  @Get('me')
  @Roles('PATIENT')
  getMyQuestions(@Req() req: AuthRequest) {
    return this.service.getPatientQuestions(req.user!.id, req.user!);
  }

  @Get('patient/:id')
  @Roles('PATIENT', 'ADMIN')
  getPatientQuestions(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.getPatientQuestions(id, req.user!);
  }

  @Get('doctor/me')
  @Roles('DOCTOR')
  getMyDoctorQuestions(@Req() req: AuthRequest) {
    return this.service.getDoctorQuestionsByUser(req.user!.id);
  }

  @Get('doctor/:id')
  @Roles('DOCTOR', 'ADMIN')
  getDoctorQuestions(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number) {
    return this.service.getDoctorQuestions(id, req.user!);
  }

  @Patch(':id/answer')
  @Roles('DOCTOR')
  answer(@Req() req: AuthRequest, @Param('id', ParseIntPipe) id: number, @Body() body: unknown) {
    return this.service.answer(id, req.user!.id, body);
  }
}
