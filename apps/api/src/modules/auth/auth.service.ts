import {
  Injectable,
  Inject,
  ConflictException,
  UnauthorizedException,
  NotFoundException,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcryptjs';
import { PrismaService } from '../../prisma/prisma.service';
import { RegisterDto } from './dto/register.dto';
import { LoginDto } from './dto/login.dto';
import { RefreshTokenDto } from './dto/refresh-token.dto';
import { LogoutDto } from './dto/logout.dto';
import { UpdateProfileDto } from './dto/update-profile.dto';
import {
  AuthResponse,
  JwtPayload,
  Permission,
  ROLE_PERMISSIONS,
  SafeUser,
  UserRole,
} from '@kanoondeck/types';
import { Role, User as PrismaUser, Organization as PrismaOrg } from '@prisma/client';

export interface RequestClientContext {
  ipAddress?: string;
  userAgent?: string;
}

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(JwtService) private readonly jwtService: JwtService,
    @Inject(ConfigService) private readonly configService: ConfigService,
  ) {}

  /**
   * Register a new user and initialize their law firm / practice organization.
   */
  async register(dto: RegisterDto, context?: RequestClientContext): Promise<AuthResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    // Check existing user across platform
    const existing = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
    });

    if (existing) {
      throw new ConflictException('An account with this email address already exists');
    }

    // Determine organization details
    const orgName = dto.organizationName?.trim() || `${dto.name.trim()}'s Practice`;
    let baseSlug = this.slugify(orgName);
    if (!baseSlug) baseSlug = 'law-practice';

    // Ensure slug uniqueness
    const existingSlug = await this.prisma.organization.findUnique({
      where: { slug: baseSlug },
    });
    const finalSlug = existingSlug
      ? `${baseSlug}-${Math.random().toString(36).substring(2, 7)}`
      : baseSlug;

    // Hash password with bcrypt
    const saltRounds = 10;
    const passwordHash = await bcrypt.hash(dto.password, saltRounds);

    try {
      // Create Organization, User, and Audit Log atomically in a transaction
      const result = await this.prisma.$transaction(async (tx) => {
        const organization = await tx.organization.create({
          data: {
            name: orgName,
            slug: finalSlug,
          },
        });

        const user = await tx.user.create({
          data: {
            email: normalizedEmail,
            name: dto.name.trim(),
            passwordHash,
            role: dto.role ?? Role.ADMIN,
            phone: dto.phone?.trim(),
            isActive: true,
            organizationId: organization.id,
          },
        });

        // Create initial AuditLog for registration
        await tx.auditLog.create({
          data: {
            organizationId: organization.id,
            userId: user.id,
            action: 'USER_REGISTERED',
            entityType: 'User',
            entityId: user.id,
            details: { email: user.email, role: user.role, orgName },
            ipAddress: context?.ipAddress,
          },
        });

        return { user, organization };
      });

      const tokens = await this.generateTokens({
        sub: result.user.id,
        email: result.user.email,
        organizationId: result.organization.id,
        role: result.user.role as unknown as UserRole,
      });

      // Record active Session in database
      await this.prisma.session.create({
        data: {
          organizationId: result.organization.id,
          userId: result.user.id,
          token: tokens.refreshToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
        },
      });

      this.logger.log(
        `New user registered: ${result.user.email} (Org: ${result.organization.name})`,
      );

      return {
        user: this.toSafeUser(result.user),
        organization: result.organization,
        tokens,
      };
    } catch (error) {
      if (error instanceof ConflictException) throw error;
      this.logger.error(`Registration failed for ${normalizedEmail}`, error);
      throw new InternalServerErrorException('Failed to complete registration');
    }
  }

  /**
   * Authenticate user with email and password.
   */
  async login(dto: LoginDto, context?: RequestClientContext): Promise<AuthResponse> {
    const normalizedEmail = dto.email.trim().toLowerCase();

    const user = await this.prisma.user.findUnique({
      where: { email: normalizedEmail },
      include: { organization: true },
    });

    if (!user) {
      throw new UnauthorizedException('Invalid email or password');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Account has been deactivated. Please contact your organization administrator.',
      );
    }

    const isPasswordValid = await bcrypt.compare(dto.password, user.passwordHash);
    if (!isPasswordValid) {
      throw new UnauthorizedException('Invalid email or password');
    }

    const tokens = await this.generateTokens({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role as unknown as UserRole,
    });

    // Record session and audit log
    await Promise.all([
      this.prisma.session.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          token: tokens.refreshToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000), // 30 days
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
        },
      }),
      this.prisma.auditLog
        .create({
          data: {
            organizationId: user.organizationId,
            userId: user.id,
            action: 'USER_LOGIN',
            entityType: 'User',
            entityId: user.id,
            ipAddress: context?.ipAddress,
          },
        })
        .catch((err) => {
          this.logger.warn(`Failed to record login audit log for ${user.id}: ${err.message}`);
        }),
    ]);

    return {
      user: this.toSafeUser(user),
      organization: user.organization,
      tokens,
    };
  }

  /**
   * Refresh JWT access token with a valid, non-revoked database session.
   */
  async refreshToken(dto: RefreshTokenDto, context?: RequestClientContext): Promise<AuthResponse> {
    const refreshSecret = this.configService.get<string>(
      'JWT_REFRESH_SECRET',
      'kanoondeck_default_refresh_secret_dev_2026',
    );

    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(dto.refreshToken, {
        secret: refreshSecret,
      });
    } catch {
      throw new UnauthorizedException('Invalid or expired refresh token');
    }

    // Verify session in database (ensures token revocation and validity)
    const existingSession = await this.prisma.session.findUnique({
      where: { token: dto.refreshToken },
    });

    if (!existingSession || existingSession.revokedAt !== null) {
      throw new UnauthorizedException('Session has been revoked or is no longer valid');
    }

    if (existingSession.expiresAt < new Date()) {
      throw new UnauthorizedException('Session has expired. Please sign in again.');
    }

    const user = await this.prisma.user.findUnique({
      where: { id: payload.sub },
      include: { organization: true },
    });

    if (!user) {
      throw new UnauthorizedException('User account no longer exists');
    }

    if (!user.isActive) {
      throw new UnauthorizedException(
        'Account has been deactivated. Please contact your organization administrator.',
      );
    }

    const newTokens = await this.generateTokens({
      sub: user.id,
      email: user.email,
      organizationId: user.organizationId,
      role: user.role as unknown as UserRole,
    });

    // Rotate session: revoke old session and create fresh session
    await this.prisma.$transaction([
      this.prisma.session.update({
        where: { id: existingSession.id },
        data: { revokedAt: new Date() },
      }),
      this.prisma.session.create({
        data: {
          organizationId: user.organizationId,
          userId: user.id,
          token: newTokens.refreshToken,
          expiresAt: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
          ipAddress: context?.ipAddress,
          userAgent: context?.userAgent,
        },
      }),
    ]);

    return {
      user: this.toSafeUser(user),
      organization: user.organization,
      tokens: newTokens,
    };
  }

  /**
   * Log out user: revoke session and log audit event.
   */
  async logout(
    userId: string,
    organizationId: string,
    dto?: LogoutDto,
    context?: RequestClientContext,
  ): Promise<{ success: boolean; message: string }> {
    if (dto?.refreshToken) {
      await this.prisma.session.updateMany({
        where: {
          token: dto.refreshToken,
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    } else {
      // Revoke all active sessions for this user
      await this.prisma.session.updateMany({
        where: {
          userId,
          revokedAt: null,
        },
        data: {
          revokedAt: new Date(),
        },
      });
    }

    // Audit log logout event
    await this.prisma.auditLog
      .create({
        data: {
          organizationId,
          userId,
          action: 'USER_LOGOUT',
          entityType: 'User',
          entityId: userId,
          ipAddress: context?.ipAddress,
        },
      })
      .catch((err) => {
        this.logger.warn(`Failed to record logout audit log for ${userId}: ${err.message}`);
      });

    return {
      success: true,
      message: 'Successfully logged out and session revoked',
    };
  }

  /**
   * Retrieve current authenticated user profile, organization, and resolved permissions.
   */
  async getProfile(
    userId: string,
  ): Promise<{ user: SafeUser; organization: PrismaOrg; permissions: Permission[] }> {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      include: { organization: true },
    });

    if (!user) {
      throw new NotFoundException('User profile not found');
    }

    const userRole = user.role as UserRole;
    const permissions: Permission[] = ROLE_PERMISSIONS[userRole] || [];

    return {
      user: this.toSafeUser(user),
      organization: user.organization,
      permissions,
    };
  }

  /**
   * Updates the calling user's own display name and/or avatar URL/data URI.
   */
  async updateProfile(
    userId: string,
    dto: UpdateProfileDto,
  ): Promise<{ user: SafeUser; organization: PrismaOrg }> {
    const existing = await this.prisma.user.findUnique({
      where: { id: userId },
    });
    if (!existing) {
      throw new NotFoundException('User profile not found');
    }

    const updated = await this.prisma.user.update({
      where: { id: userId },
      data: {
        ...(dto.name !== undefined ? { name: dto.name.trim() } : {}),
        ...(dto.avatarUrl !== undefined ? { avatarUrl: dto.avatarUrl } : {}),
      },
      include: { organization: true },
    });

    return {
      user: this.toSafeUser(updated),
      organization: updated.organization,
    };
  }

  /**
   * Generate access and refresh token pair.
   */
  private async generateTokens(payload: JwtPayload) {
    const accessSecret = this.configService.get<string>('JWT_SECRET', 'kanoondeck_default_secret_dev');
    const accessExpiresIn = this.configService.get<string>('JWT_EXPIRES_IN', '7d');

    const refreshSecret = this.configService.get<string>(
      'JWT_REFRESH_SECRET',
      'kanoondeck_default_refresh_secret_dev_2026',
    );

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync(
        {
          sub: payload.sub,
          email: payload.email,
          organizationId: payload.organizationId,
          role: payload.role,
        },
        {
          secret: accessSecret,
          expiresIn: '7d',
        },
      ),
      this.jwtService.signAsync(
        {
          sub: payload.sub,
          email: payload.email,
          organizationId: payload.organizationId,
          role: payload.role,
        },
        {
          secret: refreshSecret,
          expiresIn: '30d',
        },
      ),
    ]);

    return {
      accessToken,
      refreshToken,
      expiresIn: accessExpiresIn,
    };
  }

  private toSafeUser(user: PrismaUser): SafeUser {
    const { passwordHash: _hash, ...safe } = user;
    return safe;
  }

  private slugify(text: string): string {
    return text
      .toLowerCase()
      .trim()
      .replace(/[^a-z0-9\s-]/g, '')
      .replace(/\s+/g, '-')
      .replace(/-+/g, '-');
  }
}
