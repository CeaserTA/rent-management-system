import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { isoString, type SqlClient } from './sql.js';
import type { DatabaseAdapter } from './database.js';
import type { Context } from './auth.js';
import { Policy } from './policy.js';
import { bad, conflict, denied, missing, Problem } from './errors.js';
import { paymentMethods } from './payment-methods.js';

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'Use YYYY-MM-DD date format.');

export const buildingParkingConfigInput = z
  .object({
    totalParkingSlots: z.number().int().min(0).max(100000).nullable().optional(),
    defaultParkingRate: z.number().min(0).max(1000000000).nullable().optional(),
  })
  .strict();

export const createParkingBookingInput = z
  .object({
    propertyId: z.string().uuid(),
    tenantId: z.string().uuid(),
    slotsBooked: z.number().int().min(1).max(100),
    ratePerSlot: z.number().min(0).max(1000000000).optional(),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    remarks: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const tenantParkingBookingInput = z
  .object({
    propertyId: z.string().uuid(),
    slotsBooked: z.number().int().min(1).max(20),
    startDate: isoDate,
    endDate: isoDate.nullable().optional(),
    remarks: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const updateParkingBookingInput = z
  .object({
    status: z.enum(['ended', 'cancelled']),
    remarks: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export const recordParkingPaymentInput = z
  .object({
    bookingId: z.string().uuid(),
    amount: z.number().positive().max(1000000000),
    paymentDate: isoDate,
    periodLabel: z.string().trim().min(1).max(40).optional(),
    paymentMethod: z.enum(paymentMethods).default('cash'),
    reference: z.string().trim().max(120).nullable().optional(),
    remarks: z.string().trim().max(500).nullable().optional(),
  })
  .strict();

export class ParkingService {
  constructor(
    private readonly db: DatabaseAdapter,
    private readonly policy = new Policy(),
  ) {}

  private async ensureMembership(tx: SqlClient, ctx: Context, write = false) {
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'membership') throw denied();
    if (write && ctx.role === 'coowner') throw denied();
  }

  private async ensureTenant(tx: SqlClient, ctx: Context): Promise<string> {
    await this.policy.principal(tx, ctx);
    if (ctx.contextType !== 'tenant' || !ctx.contextId) throw denied();
    const link = (
      await tx.query(
        "SELECT tenant_id FROM tenant_links WHERE account_id=$1 AND id=$2 AND user_id=$3 AND state='active' FOR SHARE",
        [ctx.accountId, ctx.contextId, ctx.userId],
      )
    ).rows[0];
    if (!link?.tenant_id) throw denied();
    return link.tenant_id;
  }

  async overview(ctx: Context) {
    return this.db.tx(async (tx) => {
      await this.ensureMembership(tx, ctx, false);
      const accountId = ctx.accountId!;

      const buildings = (
        await tx.query(
          `SELECT p.id, p.name, p.currency, COALESCE(p.total_parking_slots, 0) AS total_slots,
             p.default_parking_rate,
             COALESCE((SELECT SUM(b.slots_booked) FROM parking_bookings b WHERE b.account_id=p.account_id AND b.property_id=p.id AND b.status='active'), 0) AS booked_slots
           FROM properties p
           WHERE p.account_id=$1 AND p.state<>'archived'
           ORDER BY LOWER(p.name), p.id`,
          [accountId],
        )
      ).rows.map((r: any) => {
        const totalSlots = Number(r.total_slots ?? 0);
        const bookedSlots = Number(r.booked_slots ?? 0);
        return {
          id: r.id,
          name: r.name,
          currency: r.currency,
          totalSlots,
          bookedSlots,
          availableSlots: Math.max(0, totalSlots - bookedSlots),
          defaultParkingRate:
            r.default_parking_rate === null || r.default_parking_rate === undefined
              ? null
              : Number(r.default_parking_rate),
        };
      });

      const tenants = (
        await tx.query(
          `SELECT id, full_name, email FROM tenants WHERE account_id=$1 AND archived_at IS NULL ORDER BY LOWER(full_name), id LIMIT 300`,
          [accountId],
        )
      ).rows.map((r: any) => ({ id: r.id, fullName: r.full_name, email: r.email }));

      const bookings = (
        await tx.query(
          `SELECT b.id, b.property_id, p.name AS property_name, b.tenant_id, t.full_name AS tenant_name,
             b.slots_booked, b.rate_per_slot, b.monthly_total, b.currency, b.start_date, b.end_date,
             b.status, b.booked_by, b.remarks, b.created_at,
             COALESCE((SELECT SUM(pp.amount) FROM parking_payments pp WHERE pp.account_id=b.account_id AND pp.booking_id=b.id), 0) AS total_paid
           FROM parking_bookings b
           JOIN properties p ON p.account_id=b.account_id AND p.id=b.property_id
           JOIN tenants t ON t.account_id=b.account_id AND t.id=b.tenant_id
           WHERE b.account_id=$1
           ORDER BY CASE b.status WHEN 'active' THEN 0 ELSE 1 END, b.created_at DESC, b.id DESC
           LIMIT 200`,
          [accountId],
        )
      ).rows.map((r: any) => ({
        id: r.id,
        propertyId: r.property_id,
        propertyName: r.property_name,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name,
        slotsBooked: Number(r.slots_booked),
        ratePerSlot: Number(r.rate_per_slot),
        monthlyTotal: Number(r.monthly_total),
        currency: r.currency,
        startDate: String(r.start_date).slice(0, 10),
        endDate: r.end_date ? String(r.end_date).slice(0, 10) : null,
        status: r.status as 'active' | 'ended' | 'cancelled',
        bookedBy: r.booked_by as 'landlord' | 'tenant',
        remarks: r.remarks ?? null,
        totalPaid: Number(r.total_paid ?? 0),
        createdAt: isoString(r.created_at),
      }));

      const payments = (
        await tx.query(
          `SELECT pp.id, pp.booking_id, pp.property_id, p.name AS property_name,
             pp.tenant_id, t.full_name AS tenant_name, pp.amount, pp.currency,
             pp.payment_date, pp.period_label, pp.payment_method, pp.reference,
             pp.receipt_number, pp.remarks, pp.created_at
           FROM parking_payments pp
           JOIN properties p ON p.account_id=pp.account_id AND p.id=pp.property_id
           JOIN tenants t ON t.account_id=pp.account_id AND t.id=pp.tenant_id
           WHERE pp.account_id=$1
           ORDER BY pp.payment_date DESC, pp.created_at DESC, pp.id DESC
           LIMIT 200`,
          [accountId],
        )
      ).rows.map((r: any) => ({
        id: r.id,
        bookingId: r.booking_id,
        propertyId: r.property_id,
        propertyName: r.property_name,
        tenantId: r.tenant_id,
        tenantName: r.tenant_name,
        amount: Number(r.amount),
        currency: r.currency,
        paymentDate: String(r.payment_date).slice(0, 10),
        periodLabel: r.period_label,
        paymentMethod: r.payment_method,
        reference: r.reference ?? null,
        receiptNumber: r.receipt_number,
        remarks: r.remarks ?? null,
        createdAt: isoString(r.created_at),
      }));

      const activeBookings = bookings.filter((b) => b.status === 'active');
      const totalSlots = buildings.reduce((s, b) => s + b.totalSlots, 0);
      const totalSlotsBooked = activeBookings.reduce((s, b) => s + b.slotsBooked, 0);
      const availableSlots = buildings.reduce((s, b) => s + b.availableSlots, 0);
      const monthlyRevenue = activeBookings.reduce((s, b) => s + b.monthlyTotal, 0);
      const currency = buildings[0]?.currency ?? activeBookings[0]?.currency ?? 'UGX';

      return {
        summary: {
          activeBookings: activeBookings.length,
          totalSlots,
          totalSlotsBooked,
          availableSlots,
          monthlyRevenue,
          currency,
        },
        buildings,
        tenants,
        bookings,
        payments,
      };
    }, ctx.accountId);
  }

  async updateBuildingConfig(
    ctx: Context,
    propertyId: string,
    input: z.infer<typeof buildingParkingConfigInput>,
    requestId: string,
  ) {
    return this.db.tx(async (tx) => {
      await this.ensureMembership(tx, ctx, true);
      const accountId = ctx.accountId!;
      await tx.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE', [accountId]);
      const prop = (
        await tx.query(
          'SELECT id,timezone,total_parking_slots,default_parking_rate FROM properties WHERE account_id=$1 AND id=$2 FOR UPDATE',
          [accountId, propertyId],
        )
      ).rows[0];
      if (!prop) throw missing();
      const nextSlots = input.totalParkingSlots !== undefined ? input.totalParkingSlots : prop.total_parking_slots;
      const nextRate = input.defaultParkingRate !== undefined ? input.defaultParkingRate : prop.default_parking_rate;

      if (nextSlots !== null) {
        const booked = Number(
          (
            await tx.query(
              "SELECT COALESCE(SUM(slots_booked),0) AS n FROM parking_bookings WHERE account_id=$1 AND property_id=$2 AND status='active'",
              [accountId, propertyId],
            )
          ).rows[0]?.n ?? 0,
        );
        if (nextSlots < booked) {
          throw conflict(`Cannot set total parking slots below currently booked active slots (${booked}).`);
        }
      }

      // Satisfy property_write_guard_update timezone context trigger
      await tx.query('SET @app_property_timezone = ?, @app_property_local_date = CURRENT_DATE', [prop.timezone]);
      await tx.query(
        'UPDATE properties SET total_parking_slots=$3, default_parking_rate=$4, version=version+1 WHERE account_id=$1 AND id=$2',
        [accountId, propertyId, nextSlots, nextRate],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          accountId,
          ctx.userId,
          'parking.building_updated',
          'property',
          propertyId,
          requestId || randomUUID(),
          JSON.stringify({ totalParkingSlots: nextSlots, defaultParkingRate: nextRate }),
        ],
      );
      return { propertyId, totalParkingSlots: nextSlots, defaultParkingRate: nextRate };
    }, ctx.accountId);
  }

  private async insertBookingLocked(
    tx: SqlClient,
    params: {
      accountId: string;
      propertyId: string;
      tenantId: string;
      slotsBooked: number;
      ratePerSlot?: number;
      startDate: string;
      endDate?: string | null;
      remarks?: string | null;
      bookedBy: 'landlord' | 'tenant';
      userId: string;
      requestId: string;
    },
  ) {
    if (params.endDate && params.endDate < params.startDate) {
      throw bad('End date cannot be earlier than start date.');
    }
    await tx.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE', [params.accountId]);
    const prop = (
      await tx.query(
        "SELECT id,name,currency,COALESCE(total_parking_slots,0) AS total_slots,default_parking_rate FROM properties WHERE account_id=$1 AND id=$2 AND state<>'archived' FOR UPDATE",
        [params.accountId, params.propertyId],
      )
    ).rows[0];
    if (!prop) throw missing();

    const tenant = (
      await tx.query(
        'SELECT id FROM tenants WHERE account_id=$1 AND id=$2 AND archived_at IS NULL',
        [params.accountId, params.tenantId],
      )
    ).rows[0];
    if (!tenant) throw bad('Select an active tenant.');

    const totalSlots = Number(prop.total_slots ?? 0);
    const booked = Number(
      (
        await tx.query(
          "SELECT COALESCE(SUM(slots_booked),0) AS n FROM parking_bookings WHERE account_id=$1 AND property_id=$2 AND status='active'",
          [params.accountId, params.propertyId],
        )
      ).rows[0]?.n ?? 0,
    );
    const available = Math.max(0, totalSlots - booked);
    if (params.slotsBooked > available) {
      throw new Problem(
        409,
        'PARKING_SLOTS_UNAVAILABLE',
        available === 0
          ? `No parking slots are currently available at ${prop.name}.`
          : `Only ${available} parking slot(s) available at ${prop.name}.`,
      );
    }

    const rate =
      params.ratePerSlot !== undefined
        ? params.ratePerSlot
        : prop.default_parking_rate !== null && prop.default_parking_rate !== undefined
          ? Number(prop.default_parking_rate)
          : null;
    if (rate === null) {
      throw bad('Set a parking rate per slot on this building before booking.');
    }
    const monthlyTotal = Number((rate * params.slotsBooked).toFixed(4));
    const id = randomUUID();
    await tx.query(
      `INSERT INTO parking_bookings(id,account_id,property_id,tenant_id,slots_booked,rate_per_slot,monthly_total,currency,start_date,end_date,status,booked_by,booked_by_user_id,remarks)
       VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,'active',$11,$12,$13)`,
      [
        id,
        params.accountId,
        params.propertyId,
        params.tenantId,
        params.slotsBooked,
        rate,
        monthlyTotal,
        prop.currency,
        params.startDate,
        params.endDate ?? null,
        params.bookedBy,
        params.userId,
        params.remarks ?? null,
      ],
    );
    await tx.query(
      'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
      [
        params.accountId,
        params.userId,
        'parking.booking_created',
        'parking_booking',
        id,
        params.requestId || randomUUID(),
        JSON.stringify({ propertyId: params.propertyId, slotsBooked: params.slotsBooked, monthlyTotal, bookedBy: params.bookedBy }),
      ],
    );
    return { id, status: 'active', slotsBooked: params.slotsBooked, ratePerSlot: rate, monthlyTotal, currency: prop.currency };
  }

  async createBooking(ctx: Context, input: z.infer<typeof createParkingBookingInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.ensureMembership(tx, ctx, true);
      return this.insertBookingLocked(tx, {
        accountId: ctx.accountId!,
        propertyId: input.propertyId,
        tenantId: input.tenantId,
        slotsBooked: input.slotsBooked,
        ratePerSlot: input.ratePerSlot,
        startDate: input.startDate,
        endDate: input.endDate,
        remarks: input.remarks,
        bookedBy: 'landlord',
        userId: ctx.userId,
        requestId,
      });
    }, ctx.accountId);
  }

  async updateBooking(ctx: Context, bookingId: string, input: z.infer<typeof updateParkingBookingInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.ensureMembership(tx, ctx, true);
      const accountId = ctx.accountId!;
      await tx.query('SELECT id FROM landlord_accounts WHERE id=$1 FOR UPDATE', [accountId]);
      const row = (
        await tx.query('SELECT id,status,remarks FROM parking_bookings WHERE account_id=$1 AND id=$2 FOR UPDATE', [
          accountId,
          bookingId,
        ])
      ).rows[0];
      if (!row) throw missing();
      if (row.status !== 'active') throw conflict('Only active parking bookings can be ended or cancelled.');
      await tx.query(
        'UPDATE parking_bookings SET status=$3, remarks=COALESCE($4, remarks), version=version+1 WHERE account_id=$1 AND id=$2',
        [accountId, bookingId, input.status, input.remarks ?? null],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          accountId,
          ctx.userId,
          'parking.booking_' + input.status,
          'parking_booking',
          bookingId,
          requestId || randomUUID(),
          JSON.stringify({ status: input.status }),
        ],
      );
      return { id: bookingId, status: input.status };
    }, ctx.accountId);
  }

  async recordPayment(ctx: Context, input: z.infer<typeof recordParkingPaymentInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      await this.ensureMembership(tx, ctx, true);
      const accountId = ctx.accountId!;
      const booking = (
        await tx.query(
          'SELECT id,property_id,tenant_id,currency,status FROM parking_bookings WHERE account_id=$1 AND id=$2 FOR SHARE',
          [accountId, input.bookingId],
        )
      ).rows[0];
      if (!booking) throw missing();

      const id = randomUUID();
      const stamp = input.paymentDate.replace(/-/g, '');
      const receiptNumber = `PRK-${stamp}-${randomBytes(3).toString('hex').toUpperCase()}`;
      await tx.query(
        `INSERT INTO parking_payments(id,account_id,booking_id,property_id,tenant_id,amount,currency,payment_date,period_label,payment_method,reference,receipt_number,remarks,recorded_by)
         VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14)`,
        [
          id,
          accountId,
          booking.id,
          booking.property_id,
          booking.tenant_id,
          input.amount,
          booking.currency,
          input.paymentDate,
          input.periodLabel ?? '',
          input.paymentMethod,
          input.reference ?? null,
          receiptNumber,
          input.remarks ?? null,
          ctx.userId,
        ],
      );
      await tx.query(
        'INSERT INTO audit_events(account_id,actor_user_id,action_code,target_type,target_id,request_id,safe_change) VALUES($1,$2,$3,$4,$5,$6,$7)',
        [
          accountId,
          ctx.userId,
          'parking.payment_recorded',
          'parking_payment',
          id,
          requestId || randomUUID(),
          JSON.stringify({ bookingId: booking.id, amount: input.amount, currency: booking.currency, receiptNumber }),
        ],
      );
      return { id, bookingId: booking.id, amount: input.amount, currency: booking.currency, receiptNumber };
    }, ctx.accountId);
  }

  // ---- Tenant Portal Parking ----
  async tenantParking(ctx: Context) {
    return this.db.tx(async (tx) => {
      const tenantId = await this.ensureTenant(tx, ctx);
      const accountId = ctx.accountId!;

      // Buildings where the tenant has an active lease (or any non-archived building with parking if no active lease yet)
      const buildings = (
        await tx.query(
          `SELECT DISTINCT p.id, p.name, p.currency, COALESCE(p.total_parking_slots,0) AS total_slots, p.default_parking_rate,
             COALESCE((SELECT SUM(b.slots_booked) FROM parking_bookings b WHERE b.account_id=p.account_id AND b.property_id=p.id AND b.status='active'), 0) AS booked_slots
           FROM leases l
           JOIN properties p ON p.account_id=l.account_id AND p.id=l.property_id
           WHERE l.account_id=$1 AND l.tenant_id=$2 AND l.state='active' AND p.state<>'archived'
           ORDER BY LOWER(p.name)`,
          [accountId, tenantId],
        )
      ).rows.map((r: any) => {
        const totalSlots = Number(r.total_slots ?? 0);
        const bookedSlots = Number(r.booked_slots ?? 0);
        return {
          id: r.id,
          name: r.name,
          currency: r.currency,
          totalSlots,
          bookedSlots,
          availableSlots: Math.max(0, totalSlots - bookedSlots),
          defaultParkingRate:
            r.default_parking_rate === null || r.default_parking_rate === undefined
              ? null
              : Number(r.default_parking_rate),
        };
      });

      const bookings = (
        await tx.query(
          `SELECT b.id, b.property_id, p.name AS property_name, b.slots_booked, b.rate_per_slot,
             b.monthly_total, b.currency, b.start_date, b.end_date, b.status, b.booked_by, b.remarks, b.created_at
           FROM parking_bookings b
           JOIN properties p ON p.account_id=b.account_id AND p.id=b.property_id
           WHERE b.account_id=$1 AND b.tenant_id=$2
           ORDER BY b.created_at DESC, b.id DESC`,
          [accountId, tenantId],
        )
      ).rows.map((r: any) => ({
        id: r.id,
        propertyId: r.property_id,
        propertyName: r.property_name,
        slotsBooked: Number(r.slots_booked),
        ratePerSlot: Number(r.rate_per_slot),
        monthlyTotal: Number(r.monthly_total),
        currency: r.currency,
        startDate: String(r.start_date).slice(0, 10),
        endDate: r.end_date ? String(r.end_date).slice(0, 10) : null,
        status: r.status,
        bookedBy: r.booked_by,
        remarks: r.remarks ?? null,
        createdAt: isoString(r.created_at),
      }));

      const payments = (
        await tx.query(
          `SELECT pp.id, pp.booking_id, p.name AS property_name, pp.amount, pp.currency,
             pp.payment_date, pp.period_label, pp.payment_method, pp.receipt_number
           FROM parking_payments pp
           JOIN properties p ON p.account_id=pp.account_id AND p.id=pp.property_id
           WHERE pp.account_id=$1 AND pp.tenant_id=$2
           ORDER BY pp.payment_date DESC, pp.created_at DESC`,
          [accountId, tenantId],
        )
      ).rows.map((r: any) => ({
        id: r.id,
        bookingId: r.booking_id,
        propertyName: r.property_name,
        amount: Number(r.amount),
        currency: r.currency,
        paymentDate: String(r.payment_date).slice(0, 10),
        periodLabel: r.period_label,
        paymentMethod: r.payment_method,
        receiptNumber: r.receipt_number,
      }));

      return { buildings, bookings, payments };
    }, ctx.accountId);
  }

  async tenantBookSlot(ctx: Context, input: z.infer<typeof tenantParkingBookingInput>, requestId: string) {
    return this.db.tx(async (tx) => {
      const tenantId = await this.ensureTenant(tx, ctx);
      const accountId = ctx.accountId!;
      // Verify tenant has an active lease at this building
      const hasLease = await tx.query(
        "SELECT id FROM leases WHERE account_id=$1 AND tenant_id=$2 AND property_id=$3 AND state='active' LIMIT 1",
        [accountId, tenantId, input.propertyId],
      );
      if (!hasLease.rowCount) {
        throw denied();
      }
      // Instant auto-activation when slots are available using the building's default_parking_rate
      return this.insertBookingLocked(tx, {
        accountId,
        propertyId: input.propertyId,
        tenantId,
        slotsBooked: input.slotsBooked,
        startDate: input.startDate,
        endDate: input.endDate,
        remarks: input.remarks,
        bookedBy: 'tenant',
        userId: ctx.userId,
        requestId,
      });
    }, ctx.accountId);
  }
}
