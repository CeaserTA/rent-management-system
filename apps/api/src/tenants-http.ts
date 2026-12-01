import { Body, Controller, Get, Post, Param, Query, Req, Inject, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import { parse, uuid, expectedVersion } from './contracts.js';
import {
  tenantInput,
  contactInput,
  tenantFilter,
  tenantState,
  tenantReason,
  identityInput,
  verificationInput,
  exceptionInput,
  attachmentInput,
  tenantInvite,
  noFields,
} from './tenant-contracts.js';
type R = Request & { context: Context; requestId: string };
const id = (value: string) => uuid(value).toLowerCase();
const key = (r: R) =>
  typeof r.headers['idempotency-key'] === 'string' ? r.headers['idempotency-key'] : '';
const version = (r: R) =>
  expectedVersion(typeof r.headers['if-match'] === 'string' ? r.headers['if-match'] : undefined);
@ApiBearerAuth()
@ApiTags('Tenants and protected identity')
@Controller('accounts/:accountId/tenants')
export class TenantsController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('capabilities') capabilities(@Req() r: R) {
    return this.svc.tenants.capabilities(r.context);
  }
  @Get() list(@Req() r: R, @Query() q: unknown) {
    return this.svc.tenants.list(r.context, parse(tenantFilter, q));
  }
  @Post() create(@Req() r: R, @Body() b: unknown) {
    return this.svc.tenants.create(r.context, parse(tenantInput, b), key(r), r.requestId);
  }
  @Get(':tenantId') detail(@Req() r: R, @Param('tenantId') t: string) {
    return this.svc.tenants.detail(r.context, id(t));
  }
  @Post(':tenantId') @HttpCode(200) edit(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.edit(
      r.context,
      id(t),
      parse(tenantInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/state') @HttpCode(200) state(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    const input = parse(tenantState, b);
    return this.svc.tenants.state(
      r.context,
      id(t),
      input.state,
      input.reason,
      false,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/archive') @HttpCode(200) archive(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    const input = parse(tenantReason, b);
    return this.svc.tenants.state(
      r.context,
      id(t),
      'past',
      input.reason,
      true,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/identifiers/reveal') @HttpCode(200) identifiers(@Req() r: R, @Param('tenantId') t: string, @Body() b: unknown) {
    parse(noFields, b);
    return this.svc.tenants.identifiers(r.context, id(t), r.requestId);
  }
  @Get(':tenantId/identity-history') history(@Req() r: R, @Param('tenantId') t: string) {
    return this.svc.tenants.identityHistory(r.context, id(t));
  }
  @Post(':tenantId/identity') identity(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.identity(
      r.context,
      id(t),
      parse(identityInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/identity/:documentId/reveal') @HttpCode(200) reveal(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Param('documentId') d: string,
    @Body() b: unknown,
  ) {
    parse(noFields, b);
    return this.svc.tenants.reveal(r.context, id(t), id(d), r.requestId);
  }
  @Post(':tenantId/identity-verifications') verify(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.verify(
      r.context,
      id(t),
      parse(verificationInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/identity-exceptions') exception(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.exception(
      r.context,
      id(t),
      parse(exceptionInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/identity-exceptions/:exceptionId/revoke') @HttpCode(200) revokeException(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Param('exceptionId') e: string,
    @Body() b: unknown,
  ) {
    const input = parse(tenantReason, b);
    return this.svc.tenants.revokeException(
      r.context,
      id(t),
      id(e),
      input.reason,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Get(':tenantId/identity-files') files(@Req() r: R, @Param('tenantId') t: string) {
    return this.svc.tenants.files(r.context, id(t));
  }
  @Post(':tenantId/identity-files') attach(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    const input = parse(attachmentInput, b);
    return this.svc.tenants.attach(
      r.context,
      id(t),
      input.documentId,
      input.fileId,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Get(':tenantId/portal-access') access(@Req() r: R, @Param('tenantId') t: string) {
    return this.svc.tenants.access(r.context, id(t));
  }
  @Post(':tenantId/portal-invitations') invite(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.invite(
      r.context,
      id(t),
      parse(tenantInvite, b).email,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':tenantId/portal-access/revoke') @HttpCode(200) revoke(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.revokeAccess(
      r.context,
      id(t),
      parse(tenantReason, b).reason,
      version(r),
      key(r),
      r.requestId,
    );
  }
}
@ApiBearerAuth()
@ApiTags('Tenant self profile')
@Controller('accounts/:accountId/tenant-portal')
export class TenantPortalController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get() profile(@Req() r: R) {
    return this.svc.tenants.portal(r.context);
  }
  @Post(':tenantId') @HttpCode(200) editBound(
    @Req() r: R,
    @Param('tenantId') t: string,
    @Body() b: unknown,
  ) {
    return this.svc.tenants.editPortal(
      r.context,
      parse(contactInput, b),
      version(r),
      key(r),
      r.requestId,
      id(t),
    );
  }
  @Post() @HttpCode(200) edit(@Req() r: R, @Body() b: unknown) {
    return this.svc.tenants.editPortal(
      r.context,
      parse(contactInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
}
