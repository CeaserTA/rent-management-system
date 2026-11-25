import {
  Controller,
  Get,
  Post,
  Put,
  Body,
  Param,
  Query,
  Headers,
  Req,
  Inject,
  HttpCode,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import {
  updateSmsConfigInput,
  manualNotificationInput,
  notificationPageInput,
  callbackInput,
  retryNotificationInput,
  evaluateRemindersInput,
} from './notifications-contracts.js';
import { parse, uuid } from './contracts.js';

type HttpRequest = Request & { requestId: string; context: Context };

@ApiTags('Notifications and SMS automation')
@Controller('accounts/:accountId/notifications')
export class NotificationsController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}

  @Get('config')
  getConfig(@Param('accountId') accountId: string, @Req() req: HttpRequest) {
    uuid(accountId);
    return this.svc.notifications.getConfig(req.context);
  }

  @Put('config')
  updateConfig(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    return this.svc.notifications.updateConfig(
      req.context,
      parse(updateSmsConfigInput, body),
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
    return this.svc.notifications.list(req.context, parse(notificationPageInput, query));
  }

  @Get(':id')
  getById(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Param('id') id: string,
  ) {
    uuid(accountId);
    return this.svc.notifications.getById(req.context, uuid(id));
  }

  @Post('manual')
  @HttpCode(201)
  sendManual(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    return this.svc.notifications.sendManual(
      req.context,
      parse(manualNotificationInput, body),
      key ?? '',
      req.requestId,
    );
  }

  @Post('evaluate-reminders')
  @HttpCode(200)
  evaluateReminders(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    const input = parse(evaluateRemindersInput, body);
    return this.svc.notifications.evaluateReminders(
      req.context,
      input.asOfDate,
      key ?? '',
      req.requestId,
    );
  }

  @Post(':id/retry')
  @HttpCode(200)
  retry(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers('idempotency-key') key: string,
  ) {
    uuid(accountId);
    parse(retryNotificationInput, body);
    return this.svc.notifications.retry(req.context, uuid(id), key ?? '', req.requestId);
  }

  @Post('sms/callback')
  @HttpCode(200)
  callback(
    @Param('accountId') accountId: string,
    @Req() req: HttpRequest,
    @Body() body: unknown,
  ) {
    uuid(accountId);
    return this.svc.notifications.handleCallback(req.context, parse(callbackInput, body));
  }
}
