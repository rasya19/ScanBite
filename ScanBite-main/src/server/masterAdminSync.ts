import crypto from "crypto";
import fs from "fs";
import path from "path";
import { createClient, SupabaseClient } from "@supabase/supabase-js";
import type {
  MasterBankAccount,
  MasterBillingData,
  MasterBillingResponse,
  MasterInvoice,
  MasterPackageTier,
  MasterPayment,
  MasterSubscriptionStatus,
} from "../types";

export interface StoredTenantSyncRecord {
  npsn: string;
  verified: boolean;
  deleted?: boolean;
  package_tier: MasterPackageTier;
  last_event?: string;
  last_event_id?: string;
  synced_at: string;
  data: MasterBillingData;
}

interface SyncPersistenceFile {
  tenants: Record<string, StoredTenantSyncRecord>;
  processedEvents: Record<string, { event: string; processedAt: string; result: unknown }>;
}

const DATA_DIR = path.join(process.cwd(), "data");
const STATE_FILE = path.join(DATA_DIR, "master-sync-state.json");
const MAX_PROCESSED_EVENTS = 1000;

let memoryState: SyncPersistenceFile = loadStateFromDisk();

function loadStateFromDisk(): SyncPersistenceFile {
  try {
    if (fs.existsSync(STATE_FILE)) {
      const raw = fs.readFileSync(STATE_FILE, "utf8");
      const parsed = JSON.parse(raw) as Partial<SyncPersistenceFile>;
      return {
        tenants: parsed.tenants && typeof parsed.tenants === "object" ? parsed.tenants : {},
        processedEvents:
          parsed.processedEvents && typeof parsed.processedEvents === "object"
            ? parsed.processedEvents
            : {},
      };
    }
  } catch (err) {
    console.warn("[MasterSync] Gagal membaca state lokal, menggunakan memory state:", err);
  }
  return { tenants: {}, processedEvents: {} };
}

function persistStateToDisk() {
  try {
    const keys = Object.keys(memoryState.processedEvents);
    if (keys.length > MAX_PROCESSED_EVENTS) {
      const sorted = keys.sort((a, b) => {
        const ta = memoryState.processedEvents[a]?.processedAt || "";
        const tb = memoryState.processedEvents[b]?.processedAt || "";
        return ta.localeCompare(tb);
      });
      const toDrop = sorted.slice(0, keys.length - MAX_PROCESSED_EVENTS);
      for (const k of toDrop) {
        delete memoryState.processedEvents[k];
      }
    }
    if (!fs.existsSync(DATA_DIR)) {
      fs.mkdirSync(DATA_DIR, { recursive: true });
    }
    fs.writeFileSync(STATE_FILE, JSON.stringify(memoryState, null, 2), "utf8");
  } catch {
    // Safe no-op on read-only serverless filesystems
  }
}

let cachedSupabase: SupabaseClient | null | undefined;
function getServerSupabase(): SupabaseClient | null {
  if (cachedSupabase !== undefined) return cachedSupabase;
  const url = (process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL || "").trim();
  const key = (
    process.env.SUPABASE_SERVICE_ROLE_KEY ||
    process.env.SUPABASE_ANON_KEY ||
    process.env.VITE_SUPABASE_ANON_KEY ||
    ""
  ).trim();
  if (!url || !key) {
    cachedSupabase = null;
    return null;
  }
  cachedSupabase = createClient(url, key, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  return cachedSupabase;
}

export function normalizePackageTier(raw: unknown): MasterPackageTier {
  const s = String(raw || "").toLowerCase();
  if (s.includes("pro")) return "Pro";
  if (s.includes("reguler") || s.includes("regular") || s.includes("standar") || s.includes("standard")) {
    return "Reguler";
  }
  return "Basic";
}

export function normalizeSubscriptionStatus(raw: unknown): MasterSubscriptionStatus {
  const s = String(raw || "").trim().toLowerCase();
  if (s === "active" || s === "aktif") return "active";
  if (s === "expired" || s === "kedaluwarsa" || s === "nonaktif") return "expired";
  if (s === "suspended" || s === "ditangguhkan") return "suspended";
  return "trial";
}

function computeDaysRemaining(expiresAt?: string): number {
  if (!expiresAt) return 0;
  const target = new Date(expiresAt).getTime();
  if (isNaN(target)) return 0;
  const diffDays = Math.ceil((target - Date.now()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diffDays);
}

export function buildLocalFallbackBillingData(
  npsn: string,
  tenantName?: string
): MasterBillingData {
  const safeNpsn = (npsn || "scanbite_live").trim();
  const existing = memoryState.tenants[safeNpsn];
  if (existing && !existing.deleted && existing.data) {
    return existing.data;
  }

  const now = new Date();
  const expiresDate = new Date(now.getTime() + 14 * 24 * 60 * 60 * 1000);
  const expiresIso = expiresDate.toISOString().split("T")[0];
  const issuedIso = now.toISOString();

  return {
    school: {
      id: `local-${safeNpsn}`,
      npsn: safeNpsn,
      name: tenantName || "ScanBite Bistro",
      subdomain: safeNpsn.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
      app_type: "ScanBite POS",
      package: "Reguler (Mode Lokal)",
      package_tier: "Reguler",
    },
    subscription: {
      status: "trial",
      expires_at: expiresIso,
      days_remaining: 14,
      is_expiring_soon: false,
    },
    billing: {
      total_amount: 0,
      paid_amount: 0,
      remaining_amount: 0,
      payment_status: "unpaid",
      invoices: [
        {
          id: `local-inv-${safeNpsn}`,
          number: `INV-SB-${safeNpsn.toUpperCase()}-${now.getFullYear()}`,
          title: "Tagihan Langganan ScanBite (Mode Fallback Lokal)",
          issued_at: issuedIso,
          due_at: expiresIso,
          total_amount: 0,
          paid_amount: 0,
          remaining_amount: 0,
          payment_status: "unpaid",
        },
      ],
      payments: [],
    },
    banks: [],
    generated_at: issuedIso,
  };
}

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export function verifyWebhookAuth(headers: Record<string, string | string[] | undefined>, rawBody: string): {
  ok: boolean;
  reason?: string;
} {
  const secret = (
    process.env.RASYATECH_WEBHOOK_SECRET ||
    process.env.RASYATECH_MASTER_API_KEY ||
    ""
  ).trim();

  if (!secret) {
    return {
      ok: false,
      reason: "Server belum mengonfigurasi RASYATECH_WEBHOOK_SECRET / RASYATECH_MASTER_API_KEY.",
    };
  }

  const getHeader = (name: string): string => {
    const val = headers[name.toLowerCase()];
    if (Array.isArray(val)) return val[0] || "";
    return typeof val === "string" ? val : "";
  };

  // 1. Bearer token check
  const authHeader = getHeader("authorization").trim();
  if (authHeader.toLowerCase().startsWith("bearer ")) {
    const token = authHeader.slice(7).trim();
    if (token && safeEqual(token, secret)) {
      return { ok: true };
    }
  }

  // 2. Custom secret header check
  const customSecret = (getHeader("x-webhook-secret") || getHeader("x-api-key")).trim();
  if (customSecret && safeEqual(customSecret, secret)) {
    return { ok: true };
  }

  // 3. Optional HMAC-SHA256 signature check
  const sigHeader = (getHeader("x-rasyatech-signature") || getHeader("x-webhook-signature")).trim();
  if (sigHeader) {
    const providedHex = sigHeader.replace(/^sha256=/i, "").trim().toLowerCase();
    const expectedHex = crypto
      .createHmac("sha256", secret)
      .update(rawBody || "")
      .digest("hex")
      .toLowerCase();
    if (providedHex && safeEqual(providedHex, expectedHex)) {
      return { ok: true };
    }
  }

  return { ok: false, reason: "Kredensial webhook tidak valid (Bearer Token / Signature ditolak)." };
}

function normalizeBillingData(raw: any, fallbackNpsn: string): MasterBillingData {
  const base = buildLocalFallbackBillingData(fallbackNpsn);
  const schoolRaw = raw?.school || {};
  const subRaw = raw?.subscription || {};
  const billRaw = raw?.billing || {};
  const packageLabel = String(schoolRaw.package || base.school.package || "Reguler");
  const packageTier = normalizePackageTier(schoolRaw.package_tier || packageLabel);

  const expiresAt = String(subRaw.expires_at || base.subscription.expires_at);
  const daysRemaining =
    typeof subRaw.days_remaining === "number"
      ? subRaw.days_remaining
      : computeDaysRemaining(expiresAt);

  const totalAmount = Number(billRaw.total_amount ?? base.billing.total_amount) || 0;
  const paidAmount = Number(billRaw.paid_amount ?? base.billing.paid_amount) || 0;
  const remainingAmount =
    billRaw.remaining_amount !== undefined
      ? Math.max(0, Number(billRaw.remaining_amount) || 0)
      : Math.max(0, totalAmount - paidAmount);

  const paymentStatus: "unpaid" | "partial" | "paid" =
    billRaw.payment_status === "paid" || (totalAmount > 0 && remainingAmount <= 0)
      ? "paid"
      : billRaw.payment_status === "partial" || paidAmount > 0
        ? "partial"
        : "unpaid";

  const invoices: MasterInvoice[] = Array.isArray(billRaw.invoices)
    ? billRaw.invoices
    : base.billing.invoices;
  const payments: MasterPayment[] = Array.isArray(billRaw.payments)
    ? billRaw.payments
    : base.billing.payments;
  const banks: MasterBankAccount[] = Array.isArray(raw?.banks) ? raw.banks : base.banks;

  return {
    school: {
      id: String(schoolRaw.id || base.school.id),
      npsn: String(schoolRaw.npsn || fallbackNpsn),
      name: String(schoolRaw.name || base.school.name),
      subdomain: String(schoolRaw.subdomain || base.school.subdomain),
      app_type: String(schoolRaw.app_type || base.school.app_type),
      package: packageLabel,
      package_tier: packageTier,
    },
    subscription: {
      status: normalizeSubscriptionStatus(subRaw.status),
      expires_at: expiresAt,
      days_remaining: daysRemaining,
      is_expiring_soon:
        typeof subRaw.is_expiring_soon === "boolean"
          ? subRaw.is_expiring_soon
          : daysRemaining > 0 && daysRemaining <= 7,
    },
    billing: {
      total_amount: totalAmount,
      paid_amount: paidAmount,
      remaining_amount: remainingAmount,
      payment_status: paymentStatus,
      invoices,
      payments,
    },
    banks,
    generated_at: String(raw?.generated_at || new Date().toISOString()),
  };
}

async function syncTenantSettingsToSupabase(record: StoredTenantSyncRecord) {
  const sb = getServerSupabase();
  if (!sb) return;
  try {
    await sb
      .from("sb_settings")
      .upsert(
        [
          {
            kode_tenant: record.npsn,
            cafe_name: record.data.school.name,
          },
        ],
        { onConflict: "kode_tenant" }
      );
  } catch {
    // Non-blocking best-effort sync
  }
}

async function cleanupTenantDataInSupabase(npsn: string): Promise<Record<string, string>> {
  const sb = getServerSupabase();
  const report: Record<string, string> = {};
  if (!sb) {
    return { supabase: "skipped_not_configured" };
  }

  const tenantTables: Array<{ table: string; column: string }> = [
    { table: "sb_orders", column: "tenant_id" },
    { table: "sb_tables", column: "tenant_id" },
    { table: "sb_menus", column: "tenant_id" },
    { table: "sb_song_requests", column: "tenant_id" },
    { table: "sb_settings", column: "kode_tenant" },
  ];

  for (const target of tenantTables) {
    try {
      const { error } = await sb.from(target.table).delete().eq(target.column, npsn);
      report[target.table] = error ? `warning:${error.message}` : "cleaned";
    } catch (err: any) {
      report[target.table] = `warning:${err?.message || "delete_failed"}`;
    }
  }
  return report;
}

export async function handleMasterAdminWebhook(params: {
  body: any;
  idempotencyKey?: string;
}): Promise<{ statusCode: number; payload: Record<string, unknown> }> {
  const body = params.body || {};
  const rawEvent = String(body.event || body.type || body.action || "").trim().toLowerCase();

  if (!rawEvent) {
    return {
      statusCode: 400,
      payload: { success: false, error: "Field 'event' wajib diisi pada payload webhook." },
    };
  }

  // Connection test / ping event
  if (rawEvent === "ping" || rawEvent === "test" || rawEvent === "connection.test") {
    return {
      statusCode: 200,
      payload: {
        success: true,
        event: "ping",
        status: "connected",
        app: "ScanBite",
        timestamp: new Date().toISOString(),
      },
    };
  }

  // Idempotency check
  const eventId = (
    params.idempotencyKey ||
    body.event_id ||
    body.idempotency_key ||
    ""
  )
    .toString()
    .trim();

  if (eventId && memoryState.processedEvents[eventId]) {
    return {
      statusCode: 200,
      payload: {
        success: true,
        idempotent: true,
        duplicate: true,
        event: rawEvent,
        event_id: eventId,
        previous_result: memoryState.processedEvents[eventId].result,
      },
    };
  }

  const dataBlock = body.data && typeof body.data === "object" ? body.data : body;
  const npsn = String(
    dataBlock.npsn ||
      dataBlock.tenant_code ||
      dataBlock.kode_tenant ||
      dataBlock.school?.npsn ||
      body.npsn ||
      ""
  ).trim();

  if (!npsn) {
    return {
      statusCode: 400,
      payload: {
        success: false,
        error: "Identitas tenant ('npsn' / 'tenant_code') wajib disertakan.",
      },
    };
  }

  const existingRecord: StoredTenantSyncRecord = memoryState.tenants[npsn] || {
    npsn,
    verified: false,
    package_tier: "Reguler",
    synced_at: new Date().toISOString(),
    data: buildLocalFallbackBillingData(npsn, dataBlock.name || dataBlock.school?.name),
  };

  let resultPayload: Record<string, unknown>;

  // 1. Pendaftaran / Trial Baru
  if (
    rawEvent === "tenant.created" ||
    rawEvent === "school.registered" ||
    rawEvent === "trial.started" ||
    rawEvent === "registration.created"
  ) {
    const tier = normalizePackageTier(dataBlock.package_tier || dataBlock.package || "Basic");
    const expiresAt =
      dataBlock.expires_at ||
      dataBlock.subscription?.expires_at ||
      new Date(Date.now() + 14 * 24 * 60 * 60 * 1000).toISOString().split("T")[0];

    const updatedData = normalizeBillingData(
      {
        ...existingRecord.data,
        ...dataBlock,
        school: {
          ...existingRecord.data.school,
          ...(dataBlock.school || {}),
          npsn,
          name: dataBlock.name || dataBlock.school?.name || existingRecord.data.school.name,
          subdomain: dataBlock.subdomain || dataBlock.school?.subdomain || existingRecord.data.school.subdomain,
          package: dataBlock.package || dataBlock.school?.package || `Paket ${tier}`,
          package_tier: tier,
        },
        subscription: {
          ...existingRecord.data.subscription,
          ...(dataBlock.subscription || {}),
          status: normalizeSubscriptionStatus(dataBlock.status || dataBlock.subscription?.status || "trial"),
          expires_at: expiresAt,
        },
      },
      npsn
    );

    const nextRecord: StoredTenantSyncRecord = {
      ...existingRecord,
      deleted: false,
      package_tier: tier,
      last_event: rawEvent,
      last_event_id: eventId || undefined,
      synced_at: new Date().toISOString(),
      data: updatedData,
    };
    memoryState.tenants[npsn] = nextRecord;
    await syncTenantSettingsToSupabase(nextRecord);
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      package_tier: tier,
      subscription_status: updatedData.subscription.status,
    };
  }
  // 2. Verifikasi / Provisioning Tenant
  else if (
    rawEvent === "tenant.verified" ||
    rawEvent === "tenant.provisioned" ||
    rawEvent === "school.verified"
  ) {
    const tier = normalizePackageTier(
      dataBlock.package_tier || dataBlock.package || existingRecord.package_tier
    );
    const updatedData = normalizeBillingData(
      {
        ...existingRecord.data,
        ...dataBlock,
        school: {
          ...existingRecord.data.school,
          ...(dataBlock.school || {}),
          npsn,
          name: dataBlock.name || dataBlock.school?.name || existingRecord.data.school.name,
          package: dataBlock.package || dataBlock.school?.package || existingRecord.data.school.package,
          package_tier: tier,
        },
        subscription: {
          ...existingRecord.data.subscription,
          ...(dataBlock.subscription || {}),
          status: normalizeSubscriptionStatus(
            dataBlock.status || dataBlock.subscription?.status || existingRecord.data.subscription.status
          ),
        },
      },
      npsn
    );

    const nextRecord: StoredTenantSyncRecord = {
      ...existingRecord,
      verified: true,
      deleted: false,
      package_tier: tier,
      last_event: rawEvent,
      last_event_id: eventId || undefined,
      synced_at: new Date().toISOString(),
      data: updatedData,
    };
    memoryState.tenants[npsn] = nextRecord;
    await syncTenantSettingsToSupabase(nextRecord);
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      verified: true,
      package_tier: tier,
    };
  }
  // 3. Perubahan Paket (Basic, Reguler, Pro)
  else if (
    rawEvent === "package.updated" ||
    rawEvent === "plan.changed" ||
    rawEvent === "subscription.upgraded" ||
    rawEvent === "tenant.package_updated"
  ) {
    const rawPkg = dataBlock.package || dataBlock.new_package || dataBlock.package_tier || dataBlock.school?.package;
    if (!rawPkg) {
      return {
        statusCode: 400,
        payload: { success: false, error: "Field 'package' wajib diisi untuk perubahan paket." },
      };
    }
    const tier = normalizePackageTier(rawPkg);
    const updatedData = normalizeBillingData(
      {
        ...existingRecord.data,
        school: {
          ...existingRecord.data.school,
          package: String(rawPkg),
          package_tier: tier,
        },
        subscription: {
          ...existingRecord.data.subscription,
          ...(dataBlock.expires_at ? { expires_at: dataBlock.expires_at } : {}),
          ...(dataBlock.status ? { status: normalizeSubscriptionStatus(dataBlock.status) } : {}),
        },
        billing: {
          ...existingRecord.data.billing,
          ...(dataBlock.total_amount !== undefined ? { total_amount: Number(dataBlock.total_amount) } : {}),
        },
      },
      npsn
    );

    const nextRecord: StoredTenantSyncRecord = {
      ...existingRecord,
      deleted: false,
      package_tier: tier,
      last_event: rawEvent,
      last_event_id: eventId || undefined,
      synced_at: new Date().toISOString(),
      data: updatedData,
    };
    memoryState.tenants[npsn] = nextRecord;
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      package: updatedData.school.package,
      package_tier: tier,
    };
  }
  // 4. Perubahan Status / Masa Aktif
  else if (
    rawEvent === "subscription.updated" ||
    rawEvent === "status.changed" ||
    rawEvent === "tenant.status_updated" ||
    rawEvent === "subscription.renewed" ||
    rawEvent === "subscription.expired" ||
    rawEvent === "tenant.suspended"
  ) {
    const defaultStatus: MasterSubscriptionStatus =
      rawEvent === "subscription.expired"
        ? "expired"
        : rawEvent === "tenant.suspended"
          ? "suspended"
          : rawEvent === "subscription.renewed"
            ? "active"
            : existingRecord.data.subscription.status;

    const nextStatus = normalizeSubscriptionStatus(
      dataBlock.status || dataBlock.subscription?.status || defaultStatus
    );
    const nextExpires =
      dataBlock.expires_at ||
      dataBlock.subscription?.expires_at ||
      existingRecord.data.subscription.expires_at;

    const updatedData = normalizeBillingData(
      {
        ...existingRecord.data,
        subscription: {
          ...existingRecord.data.subscription,
          ...(dataBlock.subscription || {}),
          status: nextStatus,
          expires_at: nextExpires,
          days_remaining:
            typeof dataBlock.days_remaining === "number"
              ? dataBlock.days_remaining
              : computeDaysRemaining(nextExpires),
        },
      },
      npsn
    );

    const nextRecord: StoredTenantSyncRecord = {
      ...existingRecord,
      deleted: false,
      last_event: rawEvent,
      last_event_id: eventId || undefined,
      synced_at: new Date().toISOString(),
      data: updatedData,
    };
    memoryState.tenants[npsn] = nextRecord;
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      subscription: updatedData.subscription,
    };
  }
  // 5. Pencatatan Pembayaran (DP / LUNAS & Auto-Aktivasi)
  else if (
    rawEvent === "payment.recorded" ||
    rawEvent === "payment.received" ||
    rawEvent === "invoice.paid" ||
    rawEvent === "billing.updated"
  ) {
    const paymentRaw = dataBlock.payment || dataBlock;
    const payAmount = Number(paymentRaw.amount ?? dataBlock.paid_amount ?? 0) || 0;
    const payStatusLabel = String(
      paymentRaw.status ||
        (rawEvent === "invoice.paid" || dataBlock.payment_status === "paid" ? "LUNAS" : "DP")
    ).toUpperCase();

    const newPayment: MasterPayment = {
      id: String(paymentRaw.id || `pay-${Date.now()}`),
      date: String(paymentRaw.date || new Date().toISOString().split("T")[0]),
      title: String(paymentRaw.title || `Pembayaran ${payStatusLabel}`),
      amount: payAmount,
      status: payStatusLabel === "LUNAS" ? "LUNAS" : "DP",
      method: String(paymentRaw.method || "Transfer Bank"),
      reference: String(paymentRaw.reference || ""),
    };

    const existingPayments = existingRecord.data.billing.payments || [];
    const alreadyRecorded = existingPayments.some(
      (p) =>
        (newPayment.id && p.id === newPayment.id) ||
        (newPayment.reference && p.reference === newPayment.reference)
    );

    const nextPayments =
      Array.isArray(dataBlock.billing?.payments)
        ? dataBlock.billing.payments
        : alreadyRecorded || payAmount <= 0
          ? existingPayments
          : [...existingPayments, newPayment];

    const totalAmount = Number(
      dataBlock.total_amount ??
        dataBlock.billing?.total_amount ??
        existingRecord.data.billing.total_amount ??
        payAmount
    );
    const computedPaid =
      dataBlock.billing?.paid_amount !== undefined
        ? Number(dataBlock.billing.paid_amount)
        : nextPayments.reduce((sum: number, p: MasterPayment) => sum + (Number(p.amount) || 0), 0);
    const remainingAmount =
      dataBlock.billing?.remaining_amount !== undefined
        ? Math.max(0, Number(dataBlock.billing.remaining_amount))
        : Math.max(0, totalAmount - computedPaid);

    const nextPaymentStatus: "unpaid" | "partial" | "paid" =
      payStatusLabel === "LUNAS" ||
      dataBlock.payment_status === "paid" ||
      dataBlock.billing?.payment_status === "paid" ||
      (totalAmount > 0 && remainingAmount <= 0)
        ? "paid"
        : computedPaid > 0
          ? "partial"
          : "unpaid";

    // Auto-aktivasi saat LUNAS (atau eksplisit auto_activate: true pada DP)
    const shouldAutoActivate =
      nextPaymentStatus === "paid" ||
      dataBlock.auto_activate === true ||
      dataBlock.activate_on_dp === true;

    const nextSubStatus: MasterSubscriptionStatus = shouldAutoActivate
      ? "active"
      : existingRecord.data.subscription.status;

    const nextExpires =
      dataBlock.expires_at ||
      dataBlock.subscription?.expires_at ||
      (shouldAutoActivate && computeDaysRemaining(existingRecord.data.subscription.expires_at) <= 0
        ? new Date(Date.now() + 365 * 24 * 60 * 60 * 1000).toISOString().split("T")[0]
        : existingRecord.data.subscription.expires_at);

    const baseInv = existingRecord.data.billing.invoices[0];
    const updatedInvoices: MasterInvoice[] = Array.isArray(dataBlock.billing?.invoices)
      ? dataBlock.billing.invoices
      : [
          {
            id: baseInv?.id || `inv-${npsn}`,
            number:
              dataBlock.invoice_number ||
              baseInv?.number ||
              `INV-SB-${npsn.toUpperCase()}-${new Date().getFullYear()}`,
            title:
              dataBlock.invoice_title ||
              baseInv?.title ||
              `Tagihan Langganan ${existingRecord.data.school.package}`,
            issued_at: baseInv?.issued_at || new Date().toISOString(),
            due_at: nextExpires,
            total_amount: totalAmount,
            paid_amount: computedPaid,
            remaining_amount: remainingAmount,
            payment_status: nextPaymentStatus,
          },
        ];

    const updatedData = normalizeBillingData(
      {
        ...existingRecord.data,
        ...(dataBlock.banks ? { banks: dataBlock.banks } : {}),
        subscription: {
          ...existingRecord.data.subscription,
          status: nextSubStatus,
          expires_at: nextExpires,
          days_remaining: computeDaysRemaining(nextExpires),
        },
        billing: {
          total_amount: totalAmount,
          paid_amount: computedPaid,
          remaining_amount: remainingAmount,
          payment_status: nextPaymentStatus,
          invoices: updatedInvoices,
          payments: nextPayments,
        },
      },
      npsn
    );

    const nextRecord: StoredTenantSyncRecord = {
      ...existingRecord,
      deleted: false,
      last_event: rawEvent,
      last_event_id: eventId || undefined,
      synced_at: new Date().toISOString(),
      data: updatedData,
    };
    memoryState.tenants[npsn] = nextRecord;
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      auto_activated: shouldAutoActivate,
      subscription_status: updatedData.subscription.status,
      payment_status: updatedData.billing.payment_status,
      paid_amount: updatedData.billing.paid_amount,
      remaining_amount: updatedData.billing.remaining_amount,
    };
  }
  // 6. Penghapusan Tenant
  else if (
    rawEvent === "tenant.deleted" ||
    rawEvent === "school.deleted" ||
    rawEvent === "tenant.removed"
  ) {
    const cleaned = await cleanupTenantDataInSupabase(npsn);
    delete memoryState.tenants[npsn];
    resultPayload = {
      success: true,
      event: rawEvent,
      npsn,
      deleted: true,
      cleaned,
    };
  } else {
    return {
      statusCode: 400,
      payload: {
        success: false,
        error: `Event webhook '${rawEvent}' tidak dikenali.`,
      },
    };
  }

  if (eventId) {
    memoryState.processedEvents[eventId] = {
      event: rawEvent,
      processedAt: new Date().toISOString(),
      result: resultPayload,
    };
  }
  persistStateToDisk();

  return {
    statusCode: 200,
    payload: {
      ...resultPayload,
      idempotent: false,
      event_id: eventId || undefined,
      processed_at: new Date().toISOString(),
    },
  };
}

export async function fetchMasterAdminStatus(params: {
  npsn: string;
  tenantName?: string;
  includeBackup?: boolean;
}): Promise<MasterBillingResponse> {
  const npsn = (params.npsn || "scanbite_live").trim();
  const masterAdminUrl = (process.env.MASTER_ADMIN_URL || "").trim().replace(/\/+$/, "");
  const masterApiKey = (process.env.RASYATECH_MASTER_API_KEY || "").trim();

  if (!masterAdminUrl) {
    return {
      success: true,
      source: "fallback",
      fallback_reason: "MASTER_ADMIN_URL belum diatur di environment server.",
      data: buildLocalFallbackBillingData(npsn, params.tenantName),
    };
  }

  const backupParam = params.includeBackup ? "&include_backup=true" : "";
  const targetUrl = `${masterAdminUrl}/api/school-status?npsn=${encodeURIComponent(npsn)}${backupParam}`;
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const upstreamResponse = await fetch(targetUrl, {
      method: "GET",
      headers: {
        Authorization: `Bearer ${masterApiKey}`,
        Accept: "application/json",
      },
      cache: "no-store",
      signal: controller.signal,
    });

    clearTimeout(timeoutId);

    if (!upstreamResponse.ok) {
      throw new Error(`Master Admin merespons HTTP ${upstreamResponse.status}`);
    }

    const upstreamJson = (await upstreamResponse.json()) as any;
    if (!upstreamJson || upstreamJson.success !== true || !upstreamJson.data) {
      throw new Error("Format respons Master Admin tidak valid.");
    }

    const normalized = normalizeBillingData(upstreamJson.data, npsn);
    memoryState.tenants[npsn] = {
      npsn,
      verified: true,
      deleted: false,
      package_tier: normalized.school.package_tier || normalizePackageTier(normalized.school.package),
      last_event: params.includeBackup ? "backup.pulled" : "status.synced",
      synced_at: new Date().toISOString(),
      data: normalized,
    };
    persistStateToDisk();

    return {
      success: true,
      source: "master_admin",
      data: normalized,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    const reason =
      err?.name === "AbortError"
        ? "Koneksi ke Rasyatech Master Admin timeout (>8 detik)."
        : err?.message || "Gagal menghubungi Rasyatech Master Admin.";
    console.warn(`[MasterSync] Menggunakan fallback untuk NPSN "${npsn}":`, reason);

    return {
      success: true,
      source: "fallback",
      fallback_reason: reason,
      data: buildLocalFallbackBillingData(npsn, params.tenantName),
    };
  }
}

export async function testMasterAdminConnection(npsn: string): Promise<{
  success: boolean;
  connected: boolean;
  configured: boolean;
  latency_ms: number;
  http_status?: number;
  message: string;
}> {
  const masterAdminUrl = (process.env.MASTER_ADMIN_URL || "").trim().replace(/\/+$/, "");
  const masterApiKey = (process.env.RASYATECH_MASTER_API_KEY || "").trim();

  if (!masterAdminUrl) {
    return {
      success: true,
      connected: false,
      configured: false,
      latency_ms: 0,
      message: "MASTER_ADMIN_URL belum diatur di environment server.",
    };
  }

  const start = Date.now();
  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);

  try {
    const res = await fetch(
      `${masterAdminUrl}/api/school-status?npsn=${encodeURIComponent(npsn || "scanbite_live")}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${masterApiKey}`,
          Accept: "application/json",
        },
        cache: "no-store",
        signal: controller.signal,
      }
    );
    clearTimeout(timeoutId);
    const latency = Date.now() - start;

    if (res.ok) {
      return {
        success: true,
        connected: true,
        configured: true,
        latency_ms: latency,
        http_status: res.status,
        message: `Terhubung ke Rasyatech Master Admin (${latency}ms).`,
      };
    }

    return {
      success: true,
      connected: false,
      configured: true,
      latency_ms: latency,
      http_status: res.status,
      message: `Master Admin merespons HTTP ${res.status}. Periksa API Key atau NPSN.`,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    return {
      success: true,
      connected: false,
      configured: true,
      latency_ms: Date.now() - start,
      message:
        err?.name === "AbortError"
          ? "Uji koneksi timeout (>8 detik)."
          : err?.message || "Gagal terhubung ke Master Admin.",
    };
  }
}

export async function pushTenantRegistrationToMaster(params: {
  npsn: string;
  name: string;
  subdomain?: string;
  package_tier?: MasterPackageTier;
  email?: string;
  phone?: string;
}): Promise<{
  success: boolean;
  source: "master_admin" | "local_queued";
  message: string;
  data: MasterBillingData;
}> {
  const npsn = (params.npsn || "").trim();
  const tier = normalizePackageTier(params.package_tier || "Basic");
  const idempotencyKey = `reg-${npsn}-${Date.now()}`;

  // Record locally first via standard webhook handler so state is always consistent
  await handleMasterAdminWebhook({
    body: {
      event: "tenant.created",
      event_id: idempotencyKey,
      data: {
        npsn,
        name: params.name,
        subdomain: params.subdomain || npsn.toLowerCase().replace(/[^a-z0-9-]/g, "-"),
        package: `Paket ${tier}`,
        package_tier: tier,
        status: "trial",
      },
    },
    idempotencyKey,
  });

  const masterAdminUrl = (process.env.MASTER_ADMIN_URL || "").trim().replace(/\/+$/, "");
  const masterApiKey = (process.env.RASYATECH_MASTER_API_KEY || "").trim();
  const localData = buildLocalFallbackBillingData(npsn, params.name);

  if (!masterAdminUrl) {
    return {
      success: true,
      source: "local_queued",
      message: "Trial tenant disimpan lokal (MASTER_ADMIN_URL belum dikonfigurasi).",
      data: localData,
    };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), 8000);
  try {
    const res = await fetch(`${masterAdminUrl}/api/webhooks/tenant-registered`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${masterApiKey}`,
        "Content-Type": "application/json",
        Accept: "application/json",
        "X-Idempotency-Key": idempotencyKey,
      },
      body: JSON.stringify({
        event: "tenant.created",
        event_id: idempotencyKey,
        data: {
          npsn,
          name: params.name,
          subdomain: params.subdomain || localData.school.subdomain,
          app_type: "ScanBite POS",
          package: `Paket ${tier}`,
          package_tier: tier,
          email: params.email || "",
          phone: params.phone || "",
        },
      }),
      cache: "no-store",
      signal: controller.signal,
    });
    clearTimeout(timeoutId);

    if (!res.ok) {
      throw new Error(`Master Admin merespons HTTP ${res.status}`);
    }

    return {
      success: true,
      source: "master_admin",
      message: "Pendaftaran trial berhasil dikirim ke Rasyatech Master Admin.",
      data: localData,
    };
  } catch (err: any) {
    clearTimeout(timeoutId);
    return {
      success: true,
      source: "local_queued",
      message: `Disimpan lokal; pengiriman ke Master Admin tertunda (${err?.message || "offline"}).`,
      data: localData,
    };
  }
}
