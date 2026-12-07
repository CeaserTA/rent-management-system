import { CapacityDenied } from './plan-features.js';
import {
  Controller,
  Get,
  Post,
  Put,
  Patch,
  Delete,
  Options,
  Body,
  Param,
  Query,
  Headers,
  Req,
  Res,
  Inject,
  SetMetadata,
  Injectable,
  CanActivate,
  ExecutionContext,
  CallHandler,
  NestInterceptor,
  ExceptionFilter,
  Catch,
  HttpException,
  Module,
  type INestApplication,
} from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { SwaggerModule, DocumentBuilder, ApiTags, ApiBearerAuth, ApiBody } from '@nestjs/swagger';
import { map } from 'rxjs/operators';
import { randomUUID } from 'node:crypto';
import express, { type Request, type Response, type NextFunction } from 'express';
import helmet from 'helmet';
import type { Config } from './config.js';
import { Database, type DatabaseAdapter } from './database.js';
import { AuthService, type Context } from './auth.js';
import { csrf, verifyCsrf } from './crypto.js';
import {
  parse,
  loginInput,
  recoveryRequest,
  recoveryComplete,
  contextInput,
  fileIntentInput,
  uuid,
  expectedVersion,
} from './contracts.js';
import { FilesService } from './files.js';
import { AccountsService } from './accounts.js';
import {
  PlatformBillingService,
  planCreateInput,
  planUpdateInput,
  planReorderInput,
  billingSettingsInput,
  billingAuditQuery,
} from './platform-billing.js';
import {
  EnquiriesService,
  publicEnquiryInput,
  enquiryListQuery,
  enquiryUpdateInput,
} from './enquiries.js';
import {
  PlatformAdminService,
  createAdminInput,
  adminStateInput,
  updateProfileInput,
  changePasswordInput,
} from './platform-admin.js';
import {
  ParkingService,
  buildingParkingConfigInput,
  createParkingBookingInput,
  tenantParkingBookingInput,
  updateParkingBookingInput,
  recordParkingPaymentInput,
} from './parking.js';
import {signupInput,catalogInput,planAssignment,subscriptionRenewal} from './public-access-contracts.js';
import { supportMessageInput, supportTicketInput, supportTicketStatusInput, supportTicketDeleteInput } from './support-contracts.js';
import { TenantsService } from './tenants.js';
import { LeasesService } from './leases.js';
import { BillingService } from './billing.js';
import { BillingController } from './billing-http.js';
import { PaymentsService } from './payments.js';
import {
  PaymentsController,
  DepositsController,
  MoveOutsController,
} from './payments-http.js';
import { LeasesController } from './leases-http.js';
import { NotificationsService } from './notifications.js';
import { NotificationsController } from './notifications-http.js';
import { ExpensesService } from './expenses.js';
import { ReportsService } from './reports.js';
import { ExpensesController, ReportsController } from './reports-http.js';
import { TenantsController, TenantPortalController } from './tenants-http.js';
import { PropertiesService } from './properties.js';
import { PropertiesController } from './properties-http.js';
import {
  provisionInput,
  accountPageInput,
  accountProfile,
  invitationInput,
  partyInput,
  partyUpdate,
  invitationToken,
  acceptInvitation,
  memberUpdate,
  revokeInput,
} from './account-contracts.js';
import {
  LocalObjectStore,
  S3ObjectStore,
  ClamScanner,
  type ObjectStore,
  type Scanner,
} from './storage.js';
import { DevelopmentSpool, SmtpRecovery, type RecoveryDelivery } from './recovery.js';
import { BullMqTransport, DatabaseCronTransport, type JobTransport } from './jobs.js';
import { Policy } from './policy.js';
import { serviceDeadline } from './service-timeout.js';
import { bad, missing, unauthorized, Problem } from './errors.js';
export interface Services {
  c: Config;
  db: DatabaseAdapter;
  auth: AuthService;
  files: FilesService;
  store: ObjectStore;
  queue: JobTransport;
  accounts: AccountsService;
  platformBilling: PlatformBillingService;
  enquiries: EnquiriesService;
  platformAdmin: PlatformAdminService;
  parking: ParkingService;
  tenants: TenantsService;
  leases: LeasesService;
  billing: BillingService;
  properties: PropertiesService;
  payments: PaymentsService;
  notifications: NotificationsService;
  expenses: ExpensesService;
  reports: ReportsService;
}
type HttpRequest = Request & { requestId: string; context: Context };
const Public = () => SetMetadata('foundation.public', true);
function cookies(req: Request) {
  return Object.fromEntries(
    (req.headers.cookie ?? '')
      .split(';')
      .map((s) => s.trim())
      .filter(Boolean)
      .map((s) => {
        const i = s.indexOf('=');
        return [s.slice(0, i), s.slice(i + 1)];
      }),
  );
}
function cookieName(c: Config, kind: 'refresh' | 'csrf') {
  return (c.COOKIE_SECURE ? '__Secure-' : '') + 'rental_' + kind;
}
function cookieOptions(c: Config) {
  return {
    httpOnly: true,
    secure: c.COOKIE_SECURE,
    sameSite: 'strict' as const,
    path: '/api/v1/auth',
  };
}
@Injectable()
class Guard implements CanActivate {
  constructor(
    readonly svc: Services,
    readonly reflector: Reflector,
  ) {}
  async canActivate(context: ExecutionContext) {
    if (
      this.reflector.getAllAndOverride('foundation.public', [
        context.getHandler(),
        context.getClass(),
      ])
    )
      return true;
    const req = context.switchToHttp().getRequest<HttpRequest>(),
      header = req.headers.authorization;
    if (!header || !/^Bearer [A-Za-z0-9_.-]+$/.test(header) || header.length > 4096)
      throw unauthorized();
    req.context = await this.svc.auth.authenticate(header.slice(7));
    const target = req.params.accountId;
    if (target && req.context.accountId !== target) throw missing();
    const override = req.headers['x-account-id'] ?? req.query.accountId;
    if (override && override !== req.context.accountId) throw missing();
    await this.svc.accounts.enforcePlan(req.context,req.path,req.method,req.body??{},req.query as Record<string,unknown>);
    return true;
  }
}
class Envelope implements NestInterceptor {
  intercept(ctx: ExecutionContext, next: CallHandler) {
    const req = ctx.switchToHttp().getRequest<HttpRequest>(),
      res = ctx.switchToHttp().getResponse<Response>();
    return next
      .handle()
      .pipe(map((data) => (res.headersSent ? data : { data, meta: { requestId: req.requestId } })));
  }
}
@Catch()
class Errors implements ExceptionFilter {
  catch(error: unknown, host: import('@nestjs/common').ArgumentsHost) {
    const req = host.switchToHttp().getRequest<HttpRequest>(),
      res = host.switchToHttp().getResponse<Response>();
    const status =
      error instanceof HttpException
        ? error.getStatus()
        : (error as { type?: string })?.type === 'entity.too.large'
          ? 413
          : 500;
    let code = 'INTERNAL_ERROR',
      message = 'The request could not be completed.';
    if (status === 500)
      console.error(
        JSON.stringify({
          event: 'api_error',
          requestId: req.requestId,
          errorCode: (error as { code?: string })?.code ?? 'INTERNAL_ERROR',
          errorType: error instanceof Error ? error.name : 'unknown',
          errorMessage: (error as Error)?.message,
          errorStack: (error as Error)?.stack,
        }),
      );

    if (error instanceof Problem) {
      code = error.code;
      message = (error.getResponse() as { message: string }).message;
    } else if (status === 413) {
      code = 'UPLOAD_TOO_LARGE';
      message = 'The request exceeds the configured size limit.';
    } else if (status === 404) {
      code = 'NOT_FOUND';
      message = 'Route not found.';
    } else if ((error as { type?: string })?.type === 'entity.parse.failed') {
      res.status(400).json({
        error: { code: 'INVALID_JSON', message: 'Malformed JSON.' },
        meta: { requestId: req.requestId },
      });
      return;
    }
    if (!res.headersSent)
      res
        .status(status)
        .setHeader('Cache-Control', 'no-store')
        .json({
          error: {
            code,
            message,
            ...(error instanceof Problem && error.fields && Object.keys(error.fields).length
              ? { fields: error.fields }
              : {}),
            ...(error instanceof CapacityDenied ? { upgrade: error.upgrade } : {}),
          },
          meta: { requestId: req.requestId },
        });
  }
}
@ApiTags('Identity')
@Controller('auth')
class AuthController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  private verify(req: Request) {
    const value = req.headers['x-csrf-token'];
    if (typeof value !== 'string') throw bad('Request verification token required.');
    verifyCsrf(value, cookies(req)[cookieName(this.svc.c, 'csrf')] ?? '', this.svc.c);
  }
  private session(res: Response, raw: string, expires: Date) {
    const c = this.svc.c;
    res.cookie(cookieName(c, 'refresh'), raw, { ...cookieOptions(c), expires });
  }
  @Get('csrf') @Public() csrf(@Res({ passthrough: true }) res: Response) {
    const token = csrf(this.svc.c);
    res.cookie(cookieName(this.svc.c, 'csrf'), token, cookieOptions(this.svc.c));
    return { csrfToken: token };
  }
  @Post('login')
  @Public()
  @ApiBody({
    schema: {
      type: 'object',
      additionalProperties: false,
      required: ['email', 'password'],
      properties: {
        email: { type: 'string', format: 'email' },
        password: { type: 'string', format: 'password', maxLength: 128 },
      },
    },
  })
  async login(
    @Body() body: unknown,
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(loginInput, body),
      result = await this.svc.auth.login(
        input.email,
        input.password,
        req.ip ?? 'unknown',
        req.requestId,
      );
    this.session(res, result.raw, result.expires);
    const token = csrf(this.svc.c);
    res.cookie(cookieName(this.svc.c, 'csrf'), token, cookieOptions(this.svc.c));
    res.status(200);
    return { ...result.data, csrfToken: token };
  }
  @Post('signup') @Public() async signup(@Body() body:unknown,@Req() req:HttpRequest,@Headers('idempotency-key') key:string,@Res({passthrough:true}) res:Response) {
    const input=parse(signupInput,body);
    await this.svc.accounts.signup(input,key??'',req.ip??'unknown',req.requestId);
    const result=await this.login({email:input.email,password:input.password},req,res);
    res.status(201);return result;
  }
  @Post('refresh') @Public() async refresh(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.verify(req);
    const result = await this.svc.auth.refresh(
      cookies(req)[cookieName(this.svc.c, 'refresh')],
      req.requestId,
    );
    this.session(res, result.raw, result.expires);
    res.status(200);
    return result.data;
  }
  @Post('logout') @Public() async logout(
    @Req() req: HttpRequest,
    @Res({ passthrough: true }) res: Response,
  ) {
    this.verify(req);
    await this.svc.auth.logout(cookies(req)[cookieName(this.svc.c, 'refresh')], req.requestId);
    res.clearCookie(cookieName(this.svc.c, 'refresh'), cookieOptions(this.svc.c));
    res.clearCookie(cookieName(this.svc.c, 'csrf'), cookieOptions(this.svc.c));
    res.status(200);
    return { signedOut: true };
  }
  @Get('me') @ApiBearerAuth() me(@Req() req: HttpRequest) {
    return this.svc.auth.me(req.context);
  }
  @Get('sessions') @ApiBearerAuth() sessions(@Req() req: HttpRequest) {
    return this.svc.auth.sessions(req.context);
  }
  @Post('sessions/:id/revoke') @ApiBearerAuth() async revoke(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    await this.svc.auth.revoke(req.context, uuid(id), req.requestId);
    res.status(200);
    return { revoked: true };
  }
  @Post('active-account') @ApiBearerAuth() async select(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.status(200);
    return this.svc.auth.select(req.context, parse(contextInput, body), req.requestId);
  }
  @Post('recovery/request') @Public() async recover(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(recoveryRequest, body);
    res.status(202);
    return this.svc.auth.requestRecovery(input.email, req.ip ?? 'unknown', req.requestId);
  }
  @Post('recovery/complete') @Public() async complete(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(recoveryComplete, body);
    res.clearCookie(cookieName(this.svc.c, 'refresh'), cookieOptions(this.svc.c));
    res.status(200);
    return this.svc.auth.completeRecovery(input.token, input.password, req.requestId);
  }
}
@ApiBearerAuth()
@ApiTags('Foundation')
@Controller()
class FoundationController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('accounts') accounts(@Req() req: HttpRequest) {
    return this.svc.auth.contexts(req.context.userId);
  }
  @Get('accounts/:accountId/foundation') async foundation(
    @Req() req: HttpRequest,
    @Param('accountId') accountId: string,
  ) {
    uuid(accountId);
    const [result, navResult] = await Promise.all([
      this.svc.db.query(
        'SELECT id,name,default_currency AS currency,timezone,locale FROM landlord_accounts WHERE id=$1',
        [req.context.accountId],
      ),
      this.svc.db.query(
        `SELECT
           EXISTS(
             SELECT 1 FROM properties p
             WHERE p.account_id=$1 AND p.state <> 'archived' AND COALESCE(p.total_parking_slots, 0) > 0
           ) AS has_parking_slots,
           EXISTS(
             SELECT 1 FROM memberships m
             WHERE m.account_id=$1 AND m.role_code IN ('accountant','assistant') AND m.state IN ('active','invited')
           ) AS has_staff,
           (
             EXISTS(SELECT 1 FROM property_expenses e WHERE e.account_id=$1 AND e.status='pending_approval')
             OR EXISTS(SELECT 1 FROM invoice_correction_requests r WHERE r.account_id=$1 AND r.state='pending')
           ) AS has_pending_approvals`,
        [req.context.accountId],
      ),
    ]);
    const nav = navResult.rows[0] ?? {};
    return {
      account: result.rows[0],
      role: req.context.role,
      backendStage: 'foundation',
      domainModulesConnected: false,
      navigation: {
        hasParkingSlots: Boolean(nav.has_parking_slots),
        hasStaff: Boolean(nav.has_staff),
        hasPendingApprovals: Boolean(nav.has_pending_approvals),
      },
      services: {
        database: true,
        queue: await this.svc.queue.ready(),
        storageDriver: this.svc.c.STORAGE_DRIVER,
        storageAvailable: await this.svc.store.ready(),
        fileScanMode: this.svc.c.FILE_SCAN_MODE,
        scannerConfigured:
          this.svc.c.FILE_SCAN_MODE === 'clamav' && this.svc.c.SCANNER_DRIVER === 'clamav',
        recoveryTransport: this.svc.c.RECOVERY_TRANSPORT,
      },
    };
  }
  @Get('accounts/:accountId/foundation/resources') async resources(
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    const after = parse(accountPageInput, query).after;
    return this.svc.db.tx(async (tx) => {
      const policy = new Policy();
      await policy.principal(tx, req.context);
      const rows = (
          await tx.query(
            `SELECT r.*,p.id IS NOT NULL AS property_record,t.id IS NOT NULL AS tenant_record,l.id IS NOT NULL AS lease_record,l.state AS lease_state FROM protected_resources r LEFT JOIN properties p ON p.account_id=r.account_id AND p.id=r.id LEFT JOIN tenants t ON t.account_id=r.account_id AND t.id=r.id LEFT JOIN leases l ON l.account_id=r.account_id AND l.id=r.id
             WHERE r.account_id=$1 AND r.state='active' AND ($2::uuid IS NULL OR r.id>$2::uuid)
             AND (($3='tenant' AND r.owner_user_id=$4 AND r.access_class='tenant_read') OR ($3='membership' AND ((t.id IS NULL AND EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=r.account_id AND g.membership_id=$5 AND g.permission_code='files.read' AND (g.resource_id IS NULL OR g.resource_id=r.id))) OR
 (t.id IS NOT NULL AND EXISTS(SELECT 1 FROM memberships m JOIN landlord_accounts a ON a.id=m.account_id WHERE m.account_id=r.account_id AND m.id=$5 AND m.role_code<>'coowner' AND ((m.role_code='landlord' AND a.principal_user_id=$4) OR EXISTS(SELECT 1 FROM membership_grants g WHERE g.account_id=r.account_id AND g.membership_id=$5 AND g.permission_code='tenants.identity' AND (g.resource_id IS NULL OR g.resource_id=r.id))))))))
             ORDER BY r.id LIMIT 100`,
            [
              req.context.accountId,
              after ?? null,
              req.context.contextType,
              req.context.userId,
              req.context.contextId,
            ],
          )
        ).rows,
        allowed = [];
      for (const row of rows) {
        try {
          await policy.resource(tx, req.context, row.id, 'files.read');
          allowed.push({
            id: row.id,
            name: row.display_name,
            kind: row.parent_kind,
            propertyRecord: row.property_record,
            tenantRecord: row.tenant_record,
            leaseRecord: row.lease_record,
            leaseState: row.lease_state,
          });
        } catch (e) {
          if (e instanceof Problem && [403, 404].includes(e.getStatus())) continue;
          throw e;
        }
      }
      return allowed;
    }, req.context.accountId);
  }
  @Get('accounts/:accountId/audit-events') async audit(@Req() req: HttpRequest) {
    return this.svc.db.tx(async (tx) => {
      await new Policy().audit(tx, req.context);
      return (
        await tx.query(
          'SELECT id,actor_user_id AS "actorId",process_identity AS process,action_code AS action,target_type AS "targetType",target_id AS "targetId",occurred_at AS "occurredAt",request_id AS "requestId",reason FROM audit_events WHERE account_id=$1 ORDER BY occurred_at DESC,id LIMIT 25',
          [req.context.accountId],
        )
      ).rows;
    }, req.context.accountId);
  }
}
@ApiBearerAuth()
@ApiTags('Private files')
@Controller('accounts/:accountId/files')
class FilesController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get() list(@Req() req: HttpRequest) {
    return this.svc.files.list(req.context);
  }
  @Get(':id') inspect(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.svc.files.inspect(req.context, uuid(id));
  }
  @Post('upload-intents') async intent(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    return this.svc.files.intent(
      req.context,
      parse(fileIntentInput, body),
      key ?? '',
      req.requestId,
    );
  }
  @Post(':id/complete') async complete(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (body && typeof body === 'object' && Object.keys(body).length) throw bad();
    res.status(200);
    return this.svc.files.complete(
      req.context,
      uuid(id),
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Get(':id/download') download(@Req() req: HttpRequest, @Param('id') id: string) {
    return this.svc.files.download(req.context, uuid(id));
  }
  @Put(':id/content') @Public() async upload(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Query('ticket') ticket: string,
    @Body() body: Buffer,
  ) {
    return this.svc.files.upload(uuid(accountId), uuid(id), ticket ?? '', body);
  }
  @Get(':id/content') @Public() async content(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Query('ticket') ticket: string,
    @Res() res: Response,
  ) {
    const file = await this.svc.files.content(uuid(accountId), uuid(id), ticket ?? '');
    res.setHeader('Content-Type', file.type);
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader(
      'Content-Disposition',
      'attachment; filename="download"; filename*=UTF-8\'\'' + encodeURIComponent(file.name),
    );
    res.setHeader('Cache-Control', 'no-store');
    res.send(file.bytes);
  }
}
@Controller('health')
class HealthController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('live') @Public() live() {
    return { status: 'live' };
  }
  @Get('ready') @Public() async ready(@Res({ passthrough: true }) res: Response) {
    const probes = await Promise.allSettled([
      serviceDeadline(
        this.svc.db.query('SELECT 1').then(() => true),
        this.svc.c.QUEUE_READY_TIMEOUT_MS,
      ),
      serviceDeadline(
        this.svc.accounts.database?.query('SELECT 1').then(() => true) ?? Promise.resolve(false),
        this.svc.c.QUEUE_READY_TIMEOUT_MS,
      ),
      serviceDeadline(this.svc.queue.ready(), this.svc.c.QUEUE_READY_TIMEOUT_MS),
      serviceDeadline(this.svc.store.ready(), this.svc.c.QUEUE_READY_TIMEOUT_MS),
      this.svc.c.FILE_SCAN_MODE === 'unscanned'
        ? Promise.resolve(true)
        : serviceDeadline(
            this.svc.files.scanner.ready?.() ?? Promise.resolve(false),
            this.svc.c.QUEUE_READY_TIMEOUT_MS,
          ),
    ]);
    const ready = probes.every((result) => result.status === 'fulfilled' && result.value === true);
    res.status(ready ? 200 : 503);
    return { status: ready ? 'ready' : 'dependencies_pending' };
  }
}

@ApiBearerAuth()
@ApiTags('Landlord accounts and access')
@Controller()
class AccountsController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('public/billing') @Public() publicBilling(@Res({passthrough:true}) res:Response) {
    // Only this anonymous, non-sensitive catalog is readable by the separate landing origin.
    res.setHeader('Access-Control-Allow-Origin','*');res.removeHeader('Access-Control-Allow-Credentials');
    return this.svc.accounts.publicCatalog();
  }
  @Options('public/enquiries') @Public() publicEnquiriesPreflight(@Res() res:Response) {
    res.setHeader('Access-Control-Allow-Origin','*');
    res.setHeader('Access-Control-Allow-Methods','POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers','Content-Type');
    res.removeHeader('Access-Control-Allow-Credentials');
    res.status(204).end();
  }
  @Post('public/enquiries') @Public() submitPublicEnquiry(@Req() req:HttpRequest,@Res({passthrough:true}) res:Response,@Body() body:unknown) {
    res.setHeader('Access-Control-Allow-Origin','*');
    res.removeHeader('Access-Control-Allow-Credentials');
    const ip = (req.headers['x-forwarded-for']?.toString().split(',')[0]?.trim()) || req.ip || req.socket.remoteAddress || 'unknown';
    return this.svc.enquiries.submitPublic(parse(publicEnquiryInput,body),ip,req.headers['user-agent']);
  }
  @Get('platform/enquiries/summary') enquirySummary(@Req() req:HttpRequest) {return this.svc.enquiries.summary(req.context);}
  @Get('platform/enquiries') listEnquiries(@Req() req:HttpRequest,@Query() query:unknown) {return this.svc.enquiries.list(req.context,parse(enquiryListQuery,query));}
  @Get('platform/enquiries/:id') enquiryDetail(@Req() req:HttpRequest,@Param('id') id:string) {return this.svc.enquiries.detail(req.context,uuid(id));}
  @Patch('platform/enquiries/:id') updateEnquiry(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown) {return this.svc.enquiries.update(req.context,uuid(id),parse(enquiryUpdateInput,body),req.requestId);}
  @Get('platform/overview') platformOverview(@Req() req:HttpRequest) {return this.svc.platformAdmin.overview(req.context);}
  @Get('platform/users') listPlatformAdmins(@Req() req:HttpRequest) {return this.svc.platformAdmin.listAdmins(req.context);}
  @Post('platform/users') createPlatformAdmin(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformAdmin.createAdmin(req.context,parse(createAdminInput,body),req.requestId);}
  @Patch('platform/users/:id') setPlatformAdminState(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown) {return this.svc.platformAdmin.setAdminState(req.context,uuid(id),parse(adminStateInput,body).active,req.requestId);}
  @Patch('platform/account/profile') updatePlatformProfile(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformAdmin.updateProfile(req.context,parse(updateProfileInput,body),req.requestId);}
  @Post('platform/account/password') changePlatformPassword(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformAdmin.changePassword(req.context,parse(changePasswordInput,body),req.requestId);}
  @Get('accounts/:accountId/parking') parkingOverview(@Req() req:HttpRequest) {return this.svc.parking.overview(req.context);}
  @Patch('accounts/:accountId/parking/buildings/:propertyId') updateParkingBuilding(@Req() req:HttpRequest,@Param('propertyId') propertyId:string,@Body() body:unknown) {return this.svc.parking.updateBuildingConfig(req.context,uuid(propertyId),parse(buildingParkingConfigInput,body),req.requestId);}
  @Post('accounts/:accountId/parking/bookings') createParkingBooking(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.parking.createBooking(req.context,parse(createParkingBookingInput,body),req.requestId);}
  @Patch('accounts/:accountId/parking/bookings/:id') updateParkingBooking(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown) {return this.svc.parking.updateBooking(req.context,uuid(id),parse(updateParkingBookingInput,body),req.requestId);}
  @Post('accounts/:accountId/parking/payments') recordParkingPayment(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.parking.recordPayment(req.context,parse(recordParkingPaymentInput,body),req.requestId);}
  @Get('accounts/:accountId/tenant-portal/parking') tenantParking(@Req() req:HttpRequest) {return this.svc.parking.tenantParking(req.context);}
  @Post('accounts/:accountId/tenant-portal/parking/bookings') tenantBookParking(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.parking.tenantBookSlot(req.context,parse(tenantParkingBookingInput,body),req.requestId);}
  @Get('platform/billing') catalog(@Req() req:HttpRequest) {return this.svc.accounts.pricingCatalog(req.context);}
  @Post('platform/billing') saveCatalog(@Req() req:HttpRequest,@Body() body:unknown,@Headers('idempotency-key') key:string) {return this.svc.accounts.savePricing(req.context,parse(catalogInput,body),key??'',req.requestId);}
  @Get('platform/billing/plans') listPlans(@Req() req:HttpRequest) {return this.svc.platformBilling.listPlans(req.context);}
  @Post('platform/billing/plans') createPlan(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformBilling.createPlan(req.context,parse(planCreateInput,body),req.requestId);}
  @Post('platform/billing/plans/reorder') reorderPlans(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformBilling.reorderPlans(req.context,parse(planReorderInput,body),req.requestId);}
  @Get('platform/billing/plans/:id/affected') affectedAccounts(@Req() req:HttpRequest,@Param('id') id:string,@Query('unitLimit') unitLimit:string) {
    const limit = Number(unitLimit);
    if (!Number.isInteger(limit) || limit <= 0) throw bad('Provide a positive integer unitLimit.');
    return this.svc.platformBilling.affectedAccountsForLimit(req.context,id,limit);
  }
  @Patch('platform/billing/plans/:id') updatePlan(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown) {return this.svc.platformBilling.updatePlan(req.context,id,parse(planUpdateInput,body),req.requestId);}
  @Delete('platform/billing/plans/:id') deletePlan(@Req() req:HttpRequest,@Param('id') id:string) {return this.svc.platformBilling.deletePlan(req.context,id,req.requestId);}
  @Get('platform/billing/settings') getBillingSettings(@Req() req:HttpRequest) {return this.svc.platformBilling.getSettings(req.context);}
  @Patch('platform/billing/settings') updateBillingSettings(@Req() req:HttpRequest,@Body() body:unknown) {return this.svc.platformBilling.updateSettings(req.context,parse(billingSettingsInput,body),req.requestId);}
  @Get('platform/billing/subscriptions') listSubscriptions(@Req() req:HttpRequest) {return this.svc.platformBilling.listSubscriptions(req.context);}
  @Get('platform/billing/audit') listBillingAudit(@Req() req:HttpRequest,@Query() query:unknown) {return this.svc.platformBilling.listAuditLog(req.context,parse(billingAuditQuery,query));}
  @Get('accounts/:accountId/subscription') subscription(@Req() req:HttpRequest){return this.svc.accounts.subscription(req.context);}
  @Get('platform/accounts/:id/subscription') accountSubscription(@Req() req:HttpRequest,@Param('id') id:string){return this.svc.accounts.subscription(req.context,uuid(id),true);}
  @Post('platform/accounts/:id/subscription') assignPlan(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown,@Headers('idempotency-key') key:string){return this.svc.accounts.assignPlan(req.context,uuid(id),parse(planAssignment,body),key??'',req.requestId);}
  @Post('platform/accounts/:id/subscription/renew') renewSubscription(@Req() req:HttpRequest,@Param('id') id:string,@Body() body:unknown,@Headers('idempotency-key') key:string){return this.svc.accounts.renewSubscription(req.context,uuid(id),parse(subscriptionRenewal,body),key??'',req.requestId);}
  @Post('accounts/:accountId/support-messages') support(
    @Req() req: HttpRequest, @Body() body: unknown, @Headers('idempotency-key') key: string,
  ) {
    const input = parse(supportTicketInput, body);
    return this.svc.accounts.sendSupport(req.context, input.message, key ?? '', req.requestId, input.subject);
  }
  @Get('platform/support-messages') supportInbox(@Req() req: HttpRequest, @Query() query: unknown) {
    return this.svc.accounts.supportInbox(req.context, parse(accountPageInput, query).after, req.requestId);
  }
  @Get('accounts/:accountId/support-messages') landlordSupport(@Req() req: HttpRequest, @Query() query: unknown) {
    return this.svc.accounts.landlordSupportMessages(req.context, parse(accountPageInput, query).after);
  }
  @Get('accounts/:accountId/support-messages/:messageId/replies') landlordReplies(
    @Req() req: HttpRequest, @Param('messageId') id: string, @Query() query: unknown,
  ) {
    return this.svc.accounts.supportReplies(req.context, uuid(id), parse(accountPageInput, query).after, false, req.requestId);
  }
  @Get('platform/support-messages/:messageId/replies') platformReplies(
    @Req() req: HttpRequest, @Param('messageId') id: string, @Query() query: unknown,
  ) {
    return this.svc.accounts.supportReplies(req.context, uuid(id), parse(accountPageInput, query).after, true, req.requestId);
  }
  @Post('platform/support-messages/:messageId/replies') replySupport(
    @Req() req: HttpRequest, @Param('messageId') id: string, @Body() body: unknown, @Headers('idempotency-key') key: string,
  ) {
    return this.svc.accounts.replySupport(req.context, uuid(id), parse(supportMessageInput, body).message, key ?? '', req.requestId);
  }
  @Post('platform/support-messages/:messageId/status') supportStatus(
    @Req() req: HttpRequest, @Param('messageId') id: string, @Body() body: unknown, @Headers('idempotency-key') key: string,
  ) {
    const input = parse(supportTicketStatusInput, body);
    return this.svc.accounts.changeSupportTicket(req.context, uuid(id), input.version, input.status, false, key ?? '', req.requestId);
  }
  @Post('platform/support-messages/:messageId/delete') deleteSupportTicket(
    @Req() req: HttpRequest, @Param('messageId') id: string, @Body() body: unknown, @Headers('idempotency-key') key: string,
  ) {
    return this.svc.accounts.changeSupportTicket(req.context, uuid(id), parse(supportTicketDeleteInput, body).version, undefined, true, key ?? '', req.requestId);
  }
  @Get('platform/accounts') list(@Req() req: HttpRequest, @Query() query: unknown) {
    return this.svc.accounts.platformList(req.context, parse(accountPageInput, query).after);
  }
  @Post('platform/accounts') provision(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    return this.svc.accounts.provision(
      req.context,
      parse(provisionInput, body),
      key ?? '',
      req.requestId,
    );
  }
  @Get('accounts/:accountId/capabilities') capabilities(@Req() req: HttpRequest) {
    return this.svc.accounts.capabilities(req.context);
  }
  @Post('platform/accounts/:id/invitation') reissue(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
  ) {
    if (body && Object.keys(body).length) throw bad();
    return this.svc.accounts.platformResend(
      req.context,
      uuid(id),
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Get('accounts/:accountId/profile') profile(@Req() req: HttpRequest) {
    return this.svc.accounts.profile(req.context);
  }
  @Post('accounts/:accountId/profile') async edit(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
    @Headers('if-match') version: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.status(200);
    return this.svc.accounts.updateProfile(
      req.context,
      parse(accountProfile, body),
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Get('accounts/:accountId/members') members(@Req() req: HttpRequest, @Query() query: unknown) {
    return this.svc.accounts.members(req.context, parse(accountPageInput, query).after);
  }
  @Get('accounts/:accountId/invitations') invitations(
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    return this.svc.accounts.invitations(req.context, parse(accountPageInput, query).after);
  }
  @Post('accounts/:accountId/invitations') invite(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    return this.svc.accounts.invite(
      req.context,
      parse(invitationInput, body),
      key ?? '',
      req.requestId,
    );
  }
  @Post('accounts/:accountId/invitations/:id/resend') resend(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
  ) {
    if (body && Object.keys(body).length) throw bad();
    return this.svc.accounts.resend(
      req.context,
      uuid(id),
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Post('accounts/:accountId/members/:id/access') async access(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.status(200);
    const input = parse(memberUpdate, body);
    return this.svc.accounts.memberAccess(
      req.context,
      uuid(id),
      input.role,
      input.grants,
      input.ownershipPartyId,
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Post('accounts/:accountId/members/:id/revoke') async revoke(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.status(200);
    return this.svc.accounts.revoke(
      req.context,
      uuid(id),
      parse(revokeInput, body).reason,
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Get('accounts/:accountId/ownership-parties') parties(
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    return this.svc.accounts.parties(req.context, parse(accountPageInput, query).after);
  }
  @Post('accounts/:accountId/ownership-parties') party(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    return this.svc.accounts.createParty(
      req.context,
      parse(partyInput, body),
      key ?? '',
      req.requestId,
    );
  }
  @Post('accounts/:accountId/ownership-parties/:id') async updateParty(
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('if-match') version: string,
    @Headers('idempotency-key') key: string,
    @Res({ passthrough: true }) res: Response,
  ) {
    res.status(200);
    return this.svc.accounts.updateParty(
      req.context,
      uuid(id),
      parse(partyUpdate, body),
      expectedVersion(version),
      key ?? '',
      req.requestId,
    );
  }
  @Post('invitations/inspect') @Public() async inspect(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(invitationToken, body);
    await this.svc.auth.limit('invite-inspect', input.token, req.ip ?? 'unknown', 20);
    res.status(200);
    return (
      (await this.svc.tenants.inspectInvitation(input.token)) ??
      this.svc.accounts.inspectInvitation(input.token)
    );
  }
  @Post('invitations/accept') @Public() async accept(
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ) {
    const input = parse(acceptInvitation, body);
    await this.svc.auth.limit('invite-accept', input.token, req.ip ?? 'unknown', 10);
    let context: Context | undefined;
    if (req.headers.authorization) {
      if (!req.headers.authorization.startsWith('Bearer ')) throw unauthorized();
      context = await this.svc.auth.authenticate(req.headers.authorization.slice(7));
    }
    res.status(200);
    return (
      (await this.svc.tenants.accept(input.token, input.password, context, req.requestId)) ??
      this.svc.accounts.accept(input.token, input.password, context, req.requestId)
    );
  }
}

@Module({})
class FoundationModule {}
export type Overrides = {
  db?: DatabaseAdapter;
  store?: ObjectStore;
  scanner?: Scanner;
  queue?: JobTransport;
  recovery?: RecoveryDelivery;
};
export async function createApplication(
  c: Config,
  overrides: Overrides = {},
): Promise<{ app: INestApplication; services: Services }> {
  const db = overrides.db ?? new Database(c),
    store =
      overrides.store ??
      (c.STORAGE_DRIVER === 's3' ? new S3ObjectStore(c) : new LocalObjectStore(c)),
    recovery =
      overrides.recovery ??
      (c.RECOVERY_TRANSPORT === 'smtp' ? new SmtpRecovery(c) : new DevelopmentSpool(c)),
    queue =
      overrides.queue ??
      (c.BACKGROUND_JOBS === 'database-cron'
        ? new DatabaseCronTransport(db)
        : new BullMqTransport(c));
  const auth = new AuthService(db, c, recovery),
    files = new FilesService(db, c, auth, store, overrides.scanner ?? new ClamScanner(c)),
    accounts = new AccountsService(c, auth),
    platformBilling = new PlatformBillingService(db),
    enquiries = new EnquiriesService(db, c),
    platformAdmin = new PlatformAdminService(db),
    parking = new ParkingService(db),
    tenants = new TenantsService(c, accounts, auth),
    properties = new PropertiesService(db),
    leases = new LeasesService(db, tenants, properties),
    billing = new BillingService(db, leases),
    notifications = new NotificationsService(db),
    payments = new PaymentsService(db, billing, notifications),
    expenses = new ExpensesService(db),
    reports = new ReportsService(db),
    services: Services = {
      c,
      db,
      auth,
      files,
      store,
      queue,
      accounts,
      platformBilling,
      enquiries,
      platformAdmin,
      parking,
      tenants,
      properties,
      leases,
      billing,
      payments,
      notifications,
      expenses,
      reports,
    };
  leases.billingChange = (tx, ctx, id) =>
    billing.generateTx(tx, ctx.accountId!, id, { userId: ctx.userId, requestId: randomUUID() });
  const app = await NestFactory.create(
    {
      module: FoundationModule,
      controllers: [
        AuthController,
        FoundationController,
        FilesController,
        HealthController,
        AccountsController,
        PropertiesController,
        TenantsController,
        TenantPortalController,
        LeasesController,
        BillingController,
        PaymentsController,
        DepositsController,
        MoveOutsController,
        NotificationsController,
        ExpensesController,
        ReportsController,
      ],
      providers: [
        { provide: 'FOUNDATION', useValue: services },
        { provide: 'PAYMENTS', useValue: payments },
      ],
    },
    { bodyParser: false, logger: false },
  );
  app.setGlobalPrefix('api/v1');
  app.use(helmet());
  // Allow public landing origin (rent.dsmpride.com / localhost:3001) to call anonymous public endpoints including CORS preflight.
  app.use('/api/v1/public', (req: Request, res: Response, next: NextFunction) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type');
    res.removeHeader('Access-Control-Allow-Credentials');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });
  app.enableCors({
    origin: c.WEB_ORIGIN,
    credentials: true,
    allowedHeaders: [
      'Content-Type',
      'Authorization',
      'X-CSRF-Token',
      'Idempotency-Key',
      'If-Match',
    ],
    methods: ['GET', 'POST', 'PUT', 'OPTIONS'],
    exposedHeaders: ['X-Request-Id', 'X-Export-Id', 'X-Export-SHA256', 'Content-Disposition'],
  });
  app.use((req: HttpRequest, res: Response, next: NextFunction) => {
    req.requestId = randomUUID();
    res.setHeader('X-Request-Id', req.requestId);
    res.setHeader('Cache-Control', 'no-store');
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.headers.origin !== c.WEB_ORIGIN) {
      res.status(403).json({
        error: { code: 'ORIGIN_REJECTED', message: 'Request origin is not allowed.' },
        meta: { requestId: req.requestId },
      });
      return;
    }
    next();
  });
  app.use(
    '/api/v1/accounts/:accountId/files/:id/content',
    express.raw({ type: '*/*', limit: c.MAX_UPLOAD_BYTES }),
  );
  app.use(express.json({ limit: '64kb' }));
  app.useGlobalGuards(new Guard(services, new Reflector()));
  app.useGlobalInterceptors(new Envelope());
  app.useGlobalFilters(new Errors());
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Rental platform foundation API')
      .setVersion('1.0')
      .addBearerAuth()
      .addCookieAuth('rental_refresh')
      .build(),
  );
  if (c.NODE_ENV !== 'production')
    SwaggerModule.setup('api/docs', app, document, { jsonDocumentUrl: 'api/openapi.json' });
  app.enableShutdownHooks();
  return { app, services };
}
