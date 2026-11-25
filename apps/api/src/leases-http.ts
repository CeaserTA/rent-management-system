import { Body, Controller, Get, Post, Param, Query, Req, Inject, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import { parse, uuid, expectedVersion } from './contracts.js';
import {
  leaseDraft,
  leaseEdit,
  leaseAmendment,
  leaseAction,
  leaseActivation,
  leaseRenewal,
  leaseFilter,
  leaseOptions,
  scheduleInput,
  leaseAttachment,
  moveOutInput,
} from './lease-contracts.js';
type R = Request & { context: Context; requestId: string };
const id = (x: string) => uuid(x).toLowerCase();
const key = (r: R) =>
  typeof r.headers['idempotency-key'] === 'string' ? r.headers['idempotency-key'] : '';
const version = (r: R) =>
  expectedVersion(typeof r.headers['if-match'] === 'string' ? r.headers['if-match'] : undefined);
@ApiBearerAuth()
@ApiTags('Leases and move-out framework')
@Controller('accounts/:accountId/leases')
export class LeasesController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('capabilities') capabilities(@Req() r: R) {
    return this.svc.leases.capabilities(r.context);
  }
  @Get('options') options(@Req() r: R, @Query() q: unknown) {
    return this.svc.leases.options(r.context, parse(leaseOptions, q));
  }
  @Get() list(@Req() r: R, @Query() q: unknown) {
    return this.svc.leases.list(r.context, parse(leaseFilter, q));
  }
  @Post() create(@Req() r: R, @Body() b: unknown) {
    return this.svc.leases.create(r.context, parse(leaseDraft, b), key(r), r.requestId);
  }
  @Get(':leaseId') detail(@Req() r: R, @Param('leaseId') l: string) {
    return this.svc.leases.detail(r.context, id(l));
  }
  @Post(':leaseId') @HttpCode(200) edit(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    return this.svc.leases.edit(
      r.context,
      id(l),
      parse(leaseEdit, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/cancel') @HttpCode(200) cancel(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    return this.svc.leases.cancel(
      r.context,
      id(l),
      parse(leaseAction, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/activate') @HttpCode(200) activate(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    return this.svc.leases.activate(
      r.context,
      id(l),
      parse(leaseActivation, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/amendments') amend(@Req() r: R, @Param('leaseId') l: string, @Body() b: unknown) {
    return this.svc.leases.amend(
      r.context,
      id(l),
      parse(leaseAmendment, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/renewals') renew(@Req() r: R, @Param('leaseId') l: string, @Body() b: unknown) {
    return this.svc.leases.renew(
      r.context,
      id(l),
      parse(leaseRenewal, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/schedule-preview') @HttpCode(200) preview(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    const input = parse(scheduleInput, b);
    return this.svc.leases.preview(r.context, id(l), input.count, input.afterIndex);
  }
  @Get(':leaseId/documents') files(@Req() r: R, @Param('leaseId') l: string) {
    return this.svc.leases.files(r.context, id(l));
  }
  @Post(':leaseId/documents') attach(@Req() r: R, @Param('leaseId') l: string, @Body() b: unknown) {
    return this.svc.leases.attach(
      r.context,
      id(l),
      parse(leaseAttachment, b).fileId,
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Get(':leaseId/move-out') moveout(@Req() r: R, @Param('leaseId') l: string) {
    return this.svc.leases.moveout(r.context, id(l));
  }
  @Post(':leaseId/move-out') @HttpCode(200) saveMoveout(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    return this.svc.leases.saveMoveout(
      r.context,
      id(l),
      parse(moveOutInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':leaseId/move-out/complete') @HttpCode(200) complete(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    return this.svc.leases.completeMoveout(
      r.context,
      id(l),
      parse(leaseAction, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
}
