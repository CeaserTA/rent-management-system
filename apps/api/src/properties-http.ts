import { Body, Controller, Get, Post, Param, Query, Req, Inject, HttpCode } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import type { Context } from './auth.js';
import type { Services } from './http.js';
import { parse, uuid, expectedVersion } from './contracts.js';
import { gone } from './errors.js';
import {
  propertyInput,
  propertyCreateInput,
  unitInput,
  arrangementInput,
  activationInput,
  reasonInput,
  reservationInput,
  propertyFilter,
  roomFilter,
  emptyInput,
  businessDate,
} from './property-contracts.js';
import { z } from 'zod';
type R = Request & { context: Context; requestId: string };
function key(r: R) {
  const v = r.headers['idempotency-key'];
  return typeof v === 'string' ? v : '';
}
function version(r: R) {
  const v = r.headers['if-match'];
  return expectedVersion(typeof v === 'string' ? v : undefined);
}
const id = (value: string) => uuid(value).toLowerCase();
const unitQuery = z.object({ asOf: businessDate.optional() }).strict();
@ApiBearerAuth()
@ApiTags('Buildings, rooms and ownership')
@Controller('accounts/:accountId/properties')
export class PropertiesController {
  constructor(@Inject('FOUNDATION') readonly svc: Services) {}
  @Get('capabilities') capabilities(@Req() r: R) {
    return this.svc.properties.capabilities(r.context);
  }
  @Get() list(@Req() r: R, @Query() query: unknown) {
    return this.svc.properties.list(r.context, parse(propertyFilter, query));
  }
  @Get('rooms') rooms(@Req() r: R, @Query() query: unknown) {
    return this.svc.properties.listRooms(r.context, parse(roomFilter, query));
  }
  @Post() create(@Req() r: R, @Body() input: unknown) {
    return this.svc.properties.create(r.context, parse(propertyCreateInput, input), key(r), r.requestId);
  }
  @Get(':propertyId') detail(@Req() r: R, @Param('propertyId') p: string) {
    return this.svc.properties.detail(r.context, id(p));
  }
  @Post(':propertyId') @HttpCode(200) edit(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.edit(
      r.context,
      id(p),
      parse(propertyInput, input),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/activate') @HttpCode(200) activate(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Body() input: unknown,
  ) {
    parse(emptyInput, input);
    return this.svc.properties.activate(
      r.context,
      id(p),
      version(r),
      'Ownership checked before activation',
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/archive') archive() {
    throw gone('Building archiving has been retired.');
  }
  @Post(':propertyId/delete') @HttpCode(200) deleteProperty(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.deleteProperty(
      r.context,
      id(p),
      version(r),
      parse(reasonInput, input).reason,
      key(r),
      r.requestId,
    );
  }
  @Get(':propertyId/units') units(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Query() query: unknown,
  ) {
    return this.svc.properties.units(r.context, id(p), parse(unitQuery, query).asOf);
  }
  @Post(':propertyId/units') unit(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.unit(
      r.context,
      id(p),
      randomUUID(),
      parse(unitInput, input),
      undefined,
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/units/:unitId') @HttpCode(200) editUnit(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.unit(
      r.context,
      id(p),
      id(u),
      parse(unitInput, input),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/units/:unitId/archive') archiveUnit() {
    throw gone('Room archiving has been retired.');
  }
  @Post(':propertyId/units/:unitId/delete') @HttpCode(200) deleteUnit(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.deleteUnit(
      r.context,
      id(p),
      id(u),
      version(r),
      parse(reasonInput, input).reason,
      key(r),
      r.requestId,
    );
  }
  @Get(':propertyId/ownership') ownership(@Req() r: R, @Param('propertyId') p: string) {
    return this.svc.properties.ownership(r.context, id(p));
  }
  @Get(':propertyId/ownership-options') options(@Req() r: R, @Param('propertyId') p: string) {
    return this.svc.properties.ownershipOptions(r.context, id(p));
  }
  @Post(':propertyId/ownership') draft(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.draft(
      r.context,
      id(p),
      randomUUID(),
      parse(arrangementInput, input),
      undefined,
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/ownership/:arrangementId') @HttpCode(200) editDraft(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('arrangementId') a: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.draft(
      r.context,
      id(p),
      id(a),
      parse(arrangementInput, input),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/ownership/:arrangementId/activate') @HttpCode(200) activateOwnership(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('arrangementId') a: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.activateOwnership(
      r.context,
      id(p),
      id(a),
      parse(activationInput, input),
      version(r),
      key(r),
      r.requestId,
    );
  }
  @Get(':propertyId/units/:unitId/reservations') reservations(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
  ) {
    return this.svc.properties.reservations(r.context, id(p), id(u));
  }
  @Post(':propertyId/units/:unitId/reservations') reserve(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.reserve(
      r.context,
      id(p),
      id(u),
      parse(reservationInput, input),
      key(r),
      r.requestId,
    );
  }
  @Post(':propertyId/units/:unitId/reservations/:reservationId/tenant') @HttpCode(200) linkReservationTenant(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
    @Param('reservationId') v: string,
    @Body() input: unknown,
  ) {
    const { tenantId } = parse(z.object({ tenantId: z.uuid() }).strict(), input);
    return this.svc.properties.linkReservationTenant(
      r.context, id(p), id(u), id(v), tenantId, version(r), key(r), r.requestId,
    );
  }
  @Post(':propertyId/units/:unitId/reservations/:reservationId/cancel') @HttpCode(200) cancel(
    @Req() r: R,
    @Param('propertyId') p: string,
    @Param('unitId') u: string,
    @Param('reservationId') v: string,
    @Body() input: unknown,
  ) {
    return this.svc.properties.cancel(
      r.context,
      id(p),
      id(u),
      id(v),
      version(r),
      parse(reasonInput, input).reason,
      key(r),
      r.requestId,
    );
  }
}
