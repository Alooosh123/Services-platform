import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { AuthService } from '../auth.service';

function requireJwtStrategySecret(): string {
  const secret = process.env.JWT_SECRET;
  const placeholderPattern = /replace[-_ ]?with|change[-_ ]?me|your[-_ ]|vault|example|placeholder|<[^>]+>/i;
  if (!secret || secret.trim().length < 32 || placeholderPattern.test(secret)) {
    throw new Error('FATAL: JWT_SECRET must be a private value of at least 32 characters before the API can start.');
  }
  return secret;
}

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(private authService: AuthService) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: requireJwtStrategySecret(),
    });
  }

  async validate(payload: { sub: string; email?: string; role: string }) {
    const user = await this.authService.findUserById(payload.sub);

    if (!user || user.isActive === false) {
      throw new UnauthorizedException('User not found or account deactivated');
    }

    return {
      id: user.id,
      email: user.email,
      phone: user.phone,
      fullName: user.fullName,
      role: user.role,
      wallets: user.wallets || [],
    };
  }
}
