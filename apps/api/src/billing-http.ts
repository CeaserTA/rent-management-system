import { Body, Controller, Get, Post, Param, Query, Req, Res, Inject, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import { parse, uuid, expectedVersion } from './contracts.js';
import { accountPageInput } from './account-contracts.js';
import {
  billingAction,
  billingBatch,
  invoiceCharge,
  correctionInput,
  correctionDecision,
  invoiceFilter,
  invoiceExportFilter,
} from './billing-contracts.js';
type R = Request & { context: Context; requestId: string };
const id = (v: string) => uuid(v).toLowerCase();
const key = (r: R) =>
  typeof r.headers['idempotency-key'] === 'string' ? r.headers['idempotency-key'] : '';
const version = (r: R) =>
  expectedVersion(typeof r.headers['if-match'] === 'string' ? r.headers['if-match'] : undefined);
@ApiBearerAuth()
@ApiTags('Billing and invoices')
@Controller('accounts/:accountId')
export class BillingController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('invoices/capabilities') capabilities(@Req() r: R) {
    return this.svc.billing.capabilities(r.context);
  }
  @Get('invoices/export') async exportRegister(
    @Req() r: R,
    @Res() res: Response,
    @Query() q: unknown,
  ) {
    const out = await this.svc.billing.exportRegister(
      r.context,
      parse(invoiceExportFilter, q),
      r.requestId,
    );
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Id', out.exportId);
    res.setHeader('X-Export-SHA256', out.sha256);
    res.status(200).send(out.buffer);
  }
  @Get('invoices') list(@Req() r: R, @Query() q: unknown) {
    return this.svc.billing.list(r.context, parse(invoiceFilter, q));
  }
  @Get('invoices/:invoiceId/pdf') async pdf(
    @Req() r: R,
    @Res() res: Response,
    @Param('invoiceId') i: string,
  ) {
    const out = await this.svc.billing.exportInvoicePdf(r.context, id(i), r.requestId);
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Id', out.exportId);
    res.setHeader('X-Export-SHA256', out.sha256);
    res.status(200).send(out.buffer);
  }
  @Get('invoices/:invoiceId') detail(@Req() r: R, @Param('invoiceId') i: string) {
    return this.svc.billing.detail(r.context, id(i));
  }
  @Get('invoices/:invoiceId/calculation') calculation(@Req() r: R, @Param('invoiceId') i: string) {
    return this.svc.billing.calculation(r.context, id(i));
  }
  @Post('invoices/:invoiceId/charges') charge(
    @Req() r: R,
    @Param('invoiceId') i: string,
    @Body() b: unknown,
  ) {
    return this.svc.billing.charge(
      r.context,
      id(i),
      parse(invoiceCharge, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post('invoices/:invoiceId/correction-requests') correction(
    @Req() r: R,
    @Param('invoiceId') i: string,
    @Body() b: unknown,
  ) {
    return this.svc.billing.requestCorrection(
      r.context,
      id(i),
      parse(correctionInput, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post('invoices/:invoiceId/correction-requests/:requestId/decision') @HttpCode(200) decide(
    @Req() r: R,
    @Param('invoiceId') i: string,
    @Param('requestId') request: string,
    @Body() b: unknown,
  ) {
    return this.svc.billing.decide(
      r.context,
      id(i),
      id(request),
      parse(correctionDecision, b),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Get('billing/runs') runs(@Req() r: R, @Query() q: unknown) {
    return this.svc.billing.runs(r.context, parse(accountPageInput, q).after);
  }
  @Post('billing/run') @HttpCode(200) run(@Req() r: R, @Body() b: unknown) {
    const input = parse(billingBatch, b);
    return this.svc.billing.run(r.context, null, key(r), r.requestId, input.afterLease);
  }
  @Post('leases/:leaseId/billing') @HttpCode(200) lease(
    @Req() r: R,
    @Param('leaseId') l: string,
    @Body() b: unknown,
  ) {
    parse(billingAction, b);
    return this.svc.billing.run(r.context, id(l), key(r), r.requestId);
  }
}
