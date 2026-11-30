import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt.strategy';
import { TransactionPinGuard } from './guards/transaction-pin.guard';
import { PoliciesGuard } from './guards/policies.guard';

@Module({
  imports: [
    PassportModule.register({ defaultStrategy: 'jwt' }),
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        const secret = config.get<string>('JWT_SECRET');
        const placeholderPattern = /replace[-_ ]?with|change[-_ ]?me|your[-_ ]|vault|example|placeholder|<[^>]+>/i;
        if (!secret || secret.trim().length < 32 || placeholderPattern.test(secret)) {
          throw new Error('FATAL: Configure a private JWT_SECRET of at least 32 characters before starting the API.');
        }
        return {
          secret,
          signOptions: { expiresIn: '1d' },
        };
      },
    }),
  ],
  controllers: [AuthController],
  providers: [AuthService, JwtStrategy, TransactionPinGuard, PoliciesGuard],
  exports: [AuthService, JwtStrategy, PassportModule, TransactionPinGuard, PoliciesGuard],
})
export class AuthModule {}
