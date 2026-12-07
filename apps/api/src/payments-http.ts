import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Query,
  Headers,
  Req,
  Res,
  Inject,
} from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import type { Request, Response } from 'express';
import type { Context } from './auth.js';
import { PaymentsService } from './payments.js';
import {
  recordCashInput,
  refundInput,
  paymentReversalInput,
  depositEntryInput,
  depositRenewalTransferInput,
  moveOutReviewCheckInput,
  moveOutCompletionInput,
  providerCallbackInput,
  paymentFilter,
  paymentExportFilter,
} from './payment-contracts.js';
import { parse, uuid } from './contracts.js';

type HttpRequest = Request & { requestId: string; context: Context };

@Controller('accounts/:accountId/payments')
export class PaymentsController {
  constructor(
    @Inject('PAYMENTS')
    private readonly payments: PaymentsService,
  ) {}

  @Post('cash')
  async recordCash(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Headers('Idempotency-Key') idempotencyKey: string | undefined,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(recordCashInput, body);
    return this.payments.recordCash(
      req.context,
      parsed,
      idempotencyKey ?? randomUUID(),
      req.requestId ?? randomUUID(),
    );
  }

  @Get('export')
  async exportRegister(
    @Param('accountId') accountId: string,
    @Query() query: unknown,
    @Req() req: HttpRequest,
    @Res() res: Response,
  ) {
    uuid(accountId);
    const out = await this.payments.exportPaymentRegister(
      req.context,
      parse(paymentExportFilter, query),
      req.requestId ?? randomUUID(),
    );
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Id', out.exportId);
    res.setHeader('X-Export-SHA256', out.sha256);
    res.status(200).send(out.buffer);
  }

  @Get()
  async list(
    @Param('accountId') accountId: string,
    @Query() query: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const filter = parse(paymentFilter, query);
    return this.payments.listPayments(req.context, filter);
  }

  @Get('record-options')
  recordOptions(@Param('accountId') accountId: string, @Req() req: HttpRequest) {
    uuid(accountId);
    return this.payments.recordOptions(req.context);
  }

  @Get('record-context/:leaseId')
  recordContext(
    @Param('accountId') accountId: string,
    @Param('leaseId') leaseId: string,
    @Query('invoiceId') invoiceId: string | undefined,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    return this.payments.recordContext(req.context, uuid(leaseId), invoiceId ? uuid(invoiceId) : undefined);
  }

  @Get(':paymentId/receipt/pdf')
  async receiptPdf(
    @Param('accountId') accountId: string,
    @Param('paymentId') paymentId: string,
    @Req() req: HttpRequest,
    @Res() res: Response,
  ) {
    uuid(accountId);
    const out = await this.payments.exportReceiptPdf(
      req.context,
      uuid(paymentId),
      req.requestId ?? randomUUID(),
    );
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.setHeader('Cache-Control', 'no-store');
    res.setHeader('X-Export-Id', out.exportId);
    res.setHeader('X-Export-SHA256', out.sha256);
    res.status(200).send(out.buffer);
  }

  @Get(':paymentId')
  async detail(
    @Param('accountId') accountId: string,
    @Param('paymentId') paymentId: string,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    uuid(paymentId);
    return this.payments.paymentDetail(req.context, paymentId);
  }

  @Post('refund')
  async refund(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(refundInput, body);
    return this.payments.refundPayment(req.context, parsed);
  }

  @Post('reverse')
  async reverse(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(paymentReversalInput, body);
    return this.payments.reversePayment(req.context, parsed);
  }

  @Post('apply-credit')
  async applyCredit(
    @Param('accountId') accountId: string,
    @Body() body: { leaseId: string },
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    uuid(body.leaseId);
    return this.payments.applyCreditCarryforward(req.context, body.leaseId);
  }

  @Post('provider-callback')
  async providerCallback(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(providerCallbackInput, body);
    return this.payments.handleProviderCallback(req.context, parsed);
  }
}

@Controller('accounts/:accountId/deposits')
export class DepositsController {
  constructor(
    @Inject('PAYMENTS')
    private readonly payments: PaymentsService,
  ) {}

  @Get('leases/:leaseId')
  async summary(
    @Param('accountId') accountId: string,
    @Param('leaseId') leaseId: string,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    uuid(leaseId);
    return this.payments.depositSummary(req.context, leaseId);
  }

  @Post('entries')
  async recordEntry(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(depositEntryInput, body);
    return this.payments.recordDepositEntry(req.context, parsed);
  }

  @Post('transfers/renewal')
  async transferRenewal(
    @Param('accountId') accountId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    const parsed = parse(depositRenewalTransferInput, body);
    return this.payments.transferDepositRenewal(req.context, parsed);
  }
}

@Controller('accounts/:accountId/move-outs')
export class MoveOutsController {
  constructor(
    @Inject('PAYMENTS')
    private readonly payments: PaymentsService,
  ) {}

  @Post('leases/:leaseId/checks')
  async reviewCheck(
    @Param('accountId') accountId: string,
    @Param('leaseId') leaseId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    uuid(leaseId);
    const parsed = parse(moveOutReviewCheckInput, body);
    return this.payments.reviewMoveOutCheck(req.context, leaseId, parsed);
  }

  @Post('leases/:leaseId/complete')
  async complete(
    @Param('accountId') accountId: string,
    @Param('leaseId') leaseId: string,
    @Body() body: unknown,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    uuid(leaseId);
    const parsed = parse(moveOutCompletionInput, body);
    return this.payments.completeMoveOut(req.context, leaseId, parsed);
  }
}
