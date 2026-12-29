import { DatabaseService } from '../shared/database.service.js';
import { Test, TestingModule } from '@nestjs/testing';
import { DoctorsService } from './doctors.service.js';

describe('DoctorsService', () => {
  let service: DoctorsService;

  beforeEach(async () => {
    const module: TestingModule = await Test.createTestingModule({
      providers: [DoctorsService, { provide: DatabaseService, useValue: {} }],
    }).compile();

    service = module.get<DoctorsService>(DoctorsService);
  });



  it('should be defined', () => {
    expect(service).toBeDefined();
  });
});
