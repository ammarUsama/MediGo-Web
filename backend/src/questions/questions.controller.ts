import { Body, Controller, Get, Param, ParseIntPipe, Patch, Post, UseGuards } from '@nestjs/common';
import { QuestionsService } from './questions.service.js';
import { DemoGuard } from '../shared/demo.guard.js';

@Controller('questions')
@UseGuards(DemoGuard)
export class QuestionsController {
  constructor(private readonly service: QuestionsService) {}
  @Post() add(@Body() body: unknown) { return this.service.add(body); }
  @Get('patient/:id') getPatientQuestions(@Param('id', ParseIntPipe) id: number) { return this.service.getPatientQuestions(id); }
  @Get('doctor/:id') getDoctorQuestions(@Param('id', ParseIntPipe) id: number) { return this.service.getDoctorQuestions(id); }
  @Patch(':id/answer') answer(@Param('id', ParseIntPipe) id: number, @Body() body: unknown) { return this.service.answer(id, body); }
}
