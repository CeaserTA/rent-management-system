import {
  Body,
  Controller,
  Get,
  Headers,
  HttpCode,
  Inject,
  Param,
  Post,
  Query,
  Req,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request, Response } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import { parse, uuid } from './contracts.js';
import { gone } from './errors.js';
import {
  createExpenseInput,
  expenseDecisionInput,
  expenseListQuery,
  expenseReverseInput,
  exportReportQuery,
  essentialReportQuery,
  issuedReportListQuery,
  reportPeriodQuery,
  dashboardTasksQuery,
} from './reports-contracts.js';

type HttpRequest = Request & { requestId: string; context: Context };

@ApiTags('Expenses (Phase 9 LP-36)')
@Controller('accounts/:accountId/expenses')
export class ExpensesController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}

  @Post()
  @HttpCode(201)
  create(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    return this.svc.expenses.create(
      req.context,
      parse(createExpenseInput, body),
      key ?? '',
      req.requestId,
    );
  }

  @Get()
  list(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.expenses.list(req.context, parse(expenseListQuery, query));
  }

  @Get('summary')
  summary(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.expenses.categorySummary(req.context, parse(expenseListQuery, query));
  }

  @Get(':id')
  getById(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    return this.svc.expenses.getById(req.context, uuid(id));
  }

  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    return this.svc.expenses.decide(
      req.context,
      uuid(id),
      parse(expenseDecisionInput, body),
      key ?? '',
      req.requestId,
    );
  }

  @Post(':id/reverse')
  @HttpCode(200)
  reverse(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    return this.svc.expenses.reverse(
      req.context,
      uuid(id),
      parse(expenseReverseInput, body),
      key ?? '',
      req.requestId,
    );
  }
}

@ApiTags('Reports, Tax & Exports (Phase 9 LP-37–LP-39)')
@Controller('accounts/:accountId/reports')
export class ReportsController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}

  @Get('essential')
  essential(@Param('accountId') accountId: string, @Req() req: HttpRequest, @Query() query: unknown) {
    uuid(accountId);
    return this.svc.reports.essentialReport(req.context, parse(essentialReportQuery, query));
  }

  @Get('dashboard')
  dashboard(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.dashboard(req.context, parse(reportPeriodQuery, query));
  }

  @Get('dashboard/tasks')
  dashboardTasks(@Param('accountId') accountId: string, @Req() req: HttpRequest, @Query() query: unknown) {
    uuid(accountId);
    return this.svc.reports.dashboardTasks(req.context, parse(dashboardTasksQuery, query));
  }

  @Get('rental-summary')
  rentalSummary(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.rentalSummary(req.context, parse(reportPeriodQuery, query));
  }

  @Get('ownership-shares')
  ownershipShares(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.ownershipShareReport(req.context, parse(reportPeriodQuery, query));
  }

  @Get('tax-summary')
  taxSummary(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.taxSummary(req.context, parse(reportPeriodQuery, query));
  }

  @Get('performance')
  performance(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.propertyPerformance(req.context, parse(reportPeriodQuery, query));
  }

  @Get('overdue-invoices')
  overdueInvoices(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.overdueInvoices(req.context, parse(reportPeriodQuery, query));
  }

  @Get('tenant-balances')
  tenantBalances(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.tenantBalances(req.context, parse(reportPeriodQuery, query));
  }

  @Post('issued')
  issueReport() {
    throw gone('Saving locked report copies has been retired.');
  }

  @Get('issued')
  listIssued(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    return this.svc.reports.listIssuedReports(req.context, parse(issuedReportListQuery, query));
  }

  @Get('issued/:id')
  getIssued(
    @Param('accountId') accountId: string,
    @Param('id') id: string,
    @Req() req: HttpRequest,
  ) {
    uuid(accountId);
    return this.svc.reports.getIssuedReport(req.context, uuid(id));
  }

  @Get('export')
  async exportReport(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Res() res: Response,
    @Query() query: unknown,
  ) {
    uuid(accountId);
    const out = await this.svc.reports.exportReport(
      req.context,
      parse(exportReportQuery, query),
      req.requestId,
    );
    res.setHeader('Content-Type', out.contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${out.filename}"`);
    res.setHeader('X-Export-Id', out.exportId);
    res.setHeader('X-Export-SHA256', out.sha256);
    res.status(200).send(out.buffer);
  }
}
