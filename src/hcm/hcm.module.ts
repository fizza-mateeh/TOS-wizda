import { Module } from '@nestjs/common';
import { HttpModule } from '@nestjs/axios';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { HcmService } from './hcm.service';

@Module({
  imports: [
    HttpModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        timeout: config.get<number>('hcm.timeoutMs') ?? 3000,
        maxRedirects: 0,
      }),
    }),
  ],
  providers: [HcmService],
  exports: [HcmService],
})
export class HcmModule {}
