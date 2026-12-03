import React, { useState } from 'react';
import {
  CreditCard,
  RefreshCw,
  Printer,
  Building2,
  CheckCircle2,
  AlertTriangle,
  Clock,
  Copy,
  Check,
  Receipt,
  ShieldCheck,
  WifiOff,
  Calendar,
} from 'lucide-react';
import { MasterBillingResponse, MasterInvoice } from '../types';

function formatRupiah(amount: number): string {
  return `Rp ${(Number(amount) || 0).toLocaleString('id-ID')}`;
}

function formatDateId(dateStr?: string): string {
  if (!dateStr) return '-';
  const parsed = new Date(dateStr);
  if (isNaN(parsed.getTime())) return dateStr;
  return parsed.toLocaleDateString('id-ID', {
    day: '2-digit',
    month: 'short',
    year: 'numeric',
  });
}

function escapeHtml(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

interface SubscriptionStatusBadgeProps {
  billingResponse: MasterBillingResponse | null;
  loading: boolean;
  onOpenBilling: () => void;
}

export const SubscriptionStatusBadge: React.FC<SubscriptionStatusBadgeProps> = ({
  billingResponse,
  loading,
  onOpenBilling,
}) => {
  const sub = billingResponse?.data?.subscription;
  const billing = billingResponse?.data?.billing;

  if (loading && !sub) {
    return (
      <div className="bg-[#152822]/40 border border-white/10 rounded-xl p-3 text-[10px] text-gray-300 flex items-center gap-2">
        <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#C98A4B]" />
        <span className="font-bold">Memuat status langganan...</span>
      </div>
    );
  }

  if (!sub) return null;

  const status = sub.status;
  let badgeClass = 'bg-blue-500/20 text-blue-200 border-blue-400/40';
  let dotClass = 'bg-blue-400';
  let label = 'TRIAL';
  let subline = `Sisa ${Math.max(0, Number(sub.days_remaining) || 0)} hari`;

  if (status === 'active') {
    badgeClass = 'bg-emerald-500/20 text-emerald-200 border-emerald-400/40';
    dotClass = 'bg-emerald-400';
    label = 'AKTIF';
    subline = `s.d. ${formatDateId(sub.expires_at)}`;
  } else if (status === 'expired' || status === 'suspended') {
    badgeClass = 'bg-red-500/25 text-red-200 border-red-400/50';
    dotClass = 'bg-red-400 animate-pulse';
    label = status === 'suspended' ? 'DITANGGUHKAN' : 'KEDALUWARSA';
    subline =
      status === 'suspended'
        ? 'Akses sementara dibatasi'
        : `Berakhir ${formatDateId(sub.expires_at)}`;
  }

  const paymentLabel =
    billing?.payment_status === 'paid'
      ? 'LUNAS'
      : billing?.payment_status === 'partial'
        ? 'DP'
        : 'BELUM BAYAR';

  return (
    <button
      type="button"
      onClick={onOpenBilling}
      className={`w-full text-left rounded-xl p-3 border transition-all hover:brightness-110 cursor-pointer space-y-1.5 ${badgeClass}`}
      title="Klik untuk membuka halaman Tagihan & Langganan"
    >
      <div className="flex items-center justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-[10px] font-black uppercase tracking-wider">
          <span className={`w-2 h-2 rounded-full ${dotClass}`} />
          <span>{label}</span>
        </span>
        {billing && (
          <span className="text-[9px] font-black uppercase px-1.5 py-0.5 rounded bg-black/25">
            {paymentLabel}
          </span>
        )}
      </div>
      <div className="text-[11px] font-bold opacity-95 flex items-center justify-between">
        <span>{subline}</span>
        {sub.is_expiring_soon && status !== 'expired' && (
          <span className="text-[9px] text-amber-300 font-black">Segera habis!</span>
        )}
      </div>
      {billingResponse?.source === 'fallback' && (
        <div className="text-[9px] opacity-75 font-semibold flex items-center gap-1">
          <WifiOff className="w-2.5 h-2.5" />
          <span>Mode Fallback Lokal</span>
        </div>
      )}
    </button>
  );
};

interface BillingSubscriptionProps {
  billingResponse: MasterBillingResponse | null;
  loading: boolean;
  npsn: string;
  onChangeNpsnAndSync: (nextNpsn: string) => void;
  onRefresh: () => void;
  onPullBackup?: () => Promise<void> | void;
  onTestConnection?: () => Promise<{ connected: boolean; message: string } | null>;
}

export const BillingSubscription: React.FC<BillingSubscriptionProps> = ({
  billingResponse,
  loading,
  npsn,
  onChangeNpsnAndSync,
  onRefresh,
  onPullBackup,
  onTestConnection,
}) => {
  const [npsnInput, setNpsnInput] = useState(npsn);
  const [copiedAccount, setCopiedAccount] = useState<string | null>(null);
  const [testingConn, setTestingConn] = useState(false);
  const [connResult, setConnResult] = useState<{ connected: boolean; message: string } | null>(null);

  const data = billingResponse?.data;
  const school = data?.school;
  const subscription = data?.subscription;
  const billing = data?.billing;
  const banks = data?.banks || [];
  const payments = billing?.payments || [];
  const primaryInvoice: MasterInvoice | null =
    billing?.invoices && billing.invoices.length > 0
      ? billing.invoices[0]
      : billing && school
        ? {
            id: `inv-${school.npsn}`,
            number: `INV-${school.npsn}`,
            title: `Tagihan Langganan ${school.package || 'Aplikasi'}`,
            issued_at: data?.generated_at || new Date().toISOString(),
            due_at: subscription?.expires_at || '-',
            total_amount: billing.total_amount,
            paid_amount: billing.paid_amount,
            remaining_amount: billing.remaining_amount,
            payment_status: billing.payment_status,
          }
        : null;

  const handleCopyAccount = async (accountNumber: string) => {
    try {
      await navigator.clipboard.writeText(accountNumber);
      setCopiedAccount(accountNumber);
      setTimeout(() => setCopiedAccount(null), 2000);
    } catch {
      // Fallback copy
      const input = document.createElement('input');
      input.value = accountNumber;
      document.body.appendChild(input);
      input.select();
      document.execCommand('copy');
      document.body.removeChild(input);
      setCopiedAccount(accountNumber);
      setTimeout(() => setCopiedAccount(null), 2000);
    }
  };

  const handlePrintInvoice = () => {
    if (!data || !billing || !primaryInvoice) return;

    const effectiveStatus = primaryInvoice.payment_status || billing.payment_status;
    const totalAmount = primaryInvoice.total_amount ?? billing.total_amount;
    const paidAmount = primaryInvoice.paid_amount ?? billing.paid_amount;
    const remainingAmount = primaryInvoice.remaining_amount ?? billing.remaining_amount;

    const stampConfig =
      effectiveStatus === 'paid'
        ? {
            text: 'LUNAS',
            borderColor: '#15803d',
            textColor: '#15803d',
            bgColor: '#f0fdf4',
          }
        : effectiveStatus === 'partial'
          ? {
              text: 'DP (PEMBAYARAN SEBAGIAN)',
              borderColor: '#b45309',
              textColor: '#b45309',
              bgColor: '#fffbeb',
            }
          : {
              text: 'BELUM BAYAR',
              borderColor: '#b91c1c',
              textColor: '#b91c1c',
              bgColor: '#fef2f2',
            };

    const paymentRowsHtml =
      payments.length > 0
        ? payments
            .map(
              (p, idx) => `
          <tr>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:center;">${idx + 1}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">${escapeHtml(formatDateId(p.date))}</td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;">
              <strong>${escapeHtml(p.title)}</strong><br/>
              <span style="font-size:11px;color:#6b7280;">Ref: ${escapeHtml(p.reference || '-')} • ${escapeHtml(p.method || '-')}</span>
            </td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:center;">
              <span style="display:inline-block;padding:2px 8px;border-radius:999px;font-size:10px;font-weight:800;${
                String(p.status).toUpperCase() === 'LUNAS'
                  ? 'background:#dcfce7;color:#166534;'
                  : 'background:#fef3c7;color:#92400e;'
              }">${escapeHtml(p.status)}</span>
            </td>
            <td style="padding:10px 12px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:700;">${escapeHtml(formatRupiah(p.amount))}</td>
          </tr>`
            )
            .join('')
        : `<tr><td colspan="5" style="padding:14px;text-align:center;color:#6b7280;font-style:italic;">Belum ada riwayat pembayaran yang tercatat.</td></tr>`;

    const bankRowsHtml =
      banks.length > 0
        ? banks
            .map(
              (b) => `
          <div style="border:1px solid #dce3dc;border-radius:10px;padding:12px 14px;background:#faf8f3;">
            <div style="font-weight:800;font-size:13px;color:#1f4e3d;">${escapeHtml(b.bank_name)} ${b.branch ? `(${escapeHtml(b.branch)})` : ''}</div>
            <div style="font-family:monospace;font-size:15px;font-weight:800;margin:4px 0;color:#152822;">${escapeHtml(b.account_number)}</div>
            <div style="font-size:11px;color:#3f554d;">a.n. <strong>${escapeHtml(b.account_holder)}</strong>${b.type ? ` • ${escapeHtml(b.type)}` : ''}</div>
          </div>`
            )
            .join('')
        : `<p style="font-size:12px;color:#6b7280;">Hubungi tim Rasyatech untuk informasi rekening pembayaran resmi.</p>`;

    const printWindow = window.open('', '_blank', 'width=900,height=1000');
    if (!printWindow) {
      alert('Popup cetak diblokir browser. Izinkan popup untuk mencetak Invoice.');
      return;
    }

    printWindow.document.write(`<!DOCTYPE html>
<html lang="id">
<head>
  <meta charset="UTF-8" />
  <title>Invoice ${escapeHtml(primaryInvoice.number)}</title>
  <style>
    * { box-sizing: border-box; }
    body {
      font-family: 'Segoe UI', Inter, Arial, sans-serif;
      color: #152822;
      background: #f4f1ea;
      margin: 0;
      padding: 24px;
    }
    .sheet {
      max-width: 800px;
      margin: 0 auto;
      background: #ffffff;
      border-radius: 16px;
      padding: 36px 40px;
      box-shadow: 0 8px 30px rgba(0,0,0,0.08);
      position: relative;
      overflow: hidden;
    }
    .top-bar {
      height: 8px;
      background: linear-gradient(90deg, #1F4E3D 0%, #2E6F56 70%, #C98A4B 100%);
      position: absolute;
      top: 0; left: 0; right: 0;
    }
    .header {
      display: flex;
      justify-content: space-between;
      align-items: flex-start;
      gap: 20px;
      border-bottom: 2px solid #e6ebe4;
      padding-bottom: 20px;
      margin-bottom: 24px;
    }
    .stamp {
      display: inline-block;
      border: 3px solid ${stampConfig.borderColor};
      color: ${stampConfig.textColor};
      background: ${stampConfig.bgColor};
      padding: 8px 18px;
      border-radius: 10px;
      font-weight: 900;
      font-size: 13px;
      letter-spacing: 1px;
      text-transform: uppercase;
      transform: rotate(-3deg);
    }
    .grid-2 {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 24px;
    }
    .box {
      background: #faf8f3;
      border: 1px solid #dce3dc;
      border-radius: 12px;
      padding: 14px 16px;
    }
    .label {
      font-size: 10px;
      font-weight: 800;
      text-transform: uppercase;
      letter-spacing: 0.8px;
      color: #597067;
      margin-bottom: 4px;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 12.5px;
      margin-bottom: 24px;
    }
    th {
      background: #1F4E3D;
      color: #FAF8F3;
      padding: 10px 12px;
      text-align: left;
      font-size: 11px;
      text-transform: uppercase;
      letter-spacing: 0.6px;
    }
    .summary {
      margin-left: auto;
      width: 340px;
      border: 1px solid #dce3dc;
      border-radius: 12px;
      padding: 16px;
      background: #faf8f3;
      margin-bottom: 24px;
    }
    .summary-row {
      display: flex;
      justify-content: space-between;
      padding: 6px 0;
      font-size: 13px;
    }
    .summary-row.highlight {
      border-top: 2px dashed #c98a4b;
      margin-top: 8px;
      padding-top: 10px;
      font-size: 16px;
      font-weight: 900;
      color: #1F4E3D;
    }
    .banks-grid {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
      gap: 12px;
    }
    .no-print {
      text-align: center;
      margin-bottom: 16px;
    }
    .btn-print {
      background: #1F4E3D;
      color: #ffffff;
      border: none;
      padding: 10px 24px;
      border-radius: 10px;
      font-weight: 800;
      font-size: 13px;
      cursor: pointer;
    }
    @media print {
      body { background: #fff; padding: 0; }
      .sheet { box-shadow: none; border-radius: 0; padding: 20px 24px; max-width: 100%; }
      .no-print { display: none !important; }
    }
  </style>
</head>
<body>
  <div class="no-print">
    <button class="btn-print" onclick="window.print()">Cetak / Simpan PDF</button>
  </div>
  <div class="sheet">
    <div class="top-bar"></div>
    <div class="header">
      <div>
        <div style="font-size:22px;font-weight:900;color:#1F4E3D;letter-spacing:-0.5px;">INVOICE TAGIHAN</div>
        <div style="font-size:12px;color:#597067;font-weight:700;margin-top:2px;">PT Rasyatech Digital Zenith • Master Billing</div>
        <div style="font-family:monospace;font-size:13px;font-weight:800;margin-top:8px;color:#152822;">No: ${escapeHtml(primaryInvoice.number)}</div>
      </div>
      <div style="text-align:right;">
        <div class="stamp">${escapeHtml(stampConfig.text)}</div>
        <div style="font-size:11px;color:#597067;margin-top:10px;">
          Terbit: <strong>${escapeHtml(formatDateId(primaryInvoice.issued_at))}</strong><br/>
          Jatuh Tempo: <strong>${escapeHtml(formatDateId(primaryInvoice.due_at))}</strong>
        </div>
      </div>
    </div>

    <div class="grid-2">
      <div class="box">
        <div class="label">Ditagihkan Kepada</div>
        <div style="font-size:15px;font-weight:900;color:#152822;">${escapeHtml(school?.name || '-')}</div>
        <div style="font-size:12px;color:#3f554d;margin-top:4px;">
          NPSN / Kode: <strong>${escapeHtml(school?.npsn || '-')}</strong><br/>
          Subdomain: ${escapeHtml(school?.subdomain || '-')}<br/>
          Aplikasi: ${escapeHtml(school?.app_type || '-')}
        </div>
      </div>
      <div class="box">
        <div class="label">Detail Paket & Langganan</div>
        <div style="font-size:14px;font-weight:800;color:#1F4E3D;">${escapeHtml(school?.package || '-')}</div>
        <div style="font-size:12px;color:#3f554d;margin-top:4px;">
          Status Langganan: <strong style="text-transform:uppercase;">${escapeHtml(subscription?.status || '-')}</strong><br/>
          Masa Aktif s.d.: <strong>${escapeHtml(formatDateId(subscription?.expires_at))}</strong><br/>
          Judul Tagihan: ${escapeHtml(primaryInvoice.title)}
        </div>
      </div>
    </div>

    <div class="label" style="margin-bottom:8px;">Rincian Tagihan Utama</div>
    <table>
      <thead>
        <tr>
          <th>Deskripsi</th>
          <th style="text-align:right;">Total Tagihan</th>
        </tr>
      </thead>
      <tbody>
        <tr>
          <td style="padding:12px;border-bottom:1px solid #e5e7eb;">
            <strong>${escapeHtml(primaryInvoice.title)}</strong><br/>
            <span style="font-size:11px;color:#597067;">Paket: ${escapeHtml(school?.package || '-')} (${escapeHtml(school?.app_type || '-')})</span>
          </td>
          <td style="padding:12px;border-bottom:1px solid #e5e7eb;text-align:right;font-weight:800;">${escapeHtml(formatRupiah(totalAmount))}</td>
        </tr>
      </tbody>
    </table>

    <div class="label" style="margin-bottom:8px;">Rincian Pembayaran / DP Masuk</div>
    <table>
      <thead>
        <tr>
          <th style="width:45px;text-align:center;">No</th>
          <th style="width:115px;">Tanggal</th>
          <th>Keterangan & Referensi</th>
          <th style="width:95px;text-align:center;">Status</th>
          <th style="width:140px;text-align:right;">Nominal</th>
        </tr>
      </thead>
      <tbody>
        ${paymentRowsHtml}
      </tbody>
    </table>

    <div class="summary">
      <div class="summary-row">
        <span>Total Tagihan</span>
        <strong>${escapeHtml(formatRupiah(totalAmount))}</strong>
      </div>
      <div class="summary-row" style="color:#15803d;">
        <span>${effectiveStatus === 'partial' ? 'Total DP / Terbayar' : 'Total Terbayar'}</span>
        <strong>- ${escapeHtml(formatRupiah(paidAmount))}</strong>
      </div>
      <div class="summary-row highlight">
        <span>Sisa Tagihan</span>
        <span>${escapeHtml(formatRupiah(remainingAmount))}</span>
      </div>
    </div>

    <div style="border-top:1px solid #e6ebe4;padding-top:18px;">
      <div class="label" style="margin-bottom:10px;">Rekening Pembayaran Resmi</div>
      <div class="banks-grid">
        ${bankRowsHtml}
      </div>
    </div>

    <div style="margin-top:26px;font-size:10.5px;color:#748a81;text-align:center;border-top:1px dashed #dce3dc;padding-top:12px;">
      Dokumen ini disinkronkan langsung dari Rasyatech Master Admin • Dicetak pada ${escapeHtml(new Date().toLocaleString('id-ID'))}
    </div>
  </div>
  <script>
    window.onload = function() {
      setTimeout(function() { window.print(); }, 250);
    };
  </script>
</body>
</html>`);
    printWindow.document.close();
  };

  const paymentStatusBadge =
    billing?.payment_status === 'paid'
      ? {
          label: 'LUNAS',
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        }
      : billing?.payment_status === 'partial'
        ? {
            label: 'DP (PEMBAYARAN SEBAGIAN)',
            cls: 'bg-amber-100 text-amber-800 border-amber-200',
          }
        : {
            label: 'BELUM BAYAR',
            cls: 'bg-red-100 text-red-700 border-red-200',
          };

  const subscriptionStatusBadge =
    subscription?.status === 'active'
      ? {
          label: `AKTIF • s.d. ${formatDateId(subscription.expires_at)}`,
          cls: 'bg-emerald-100 text-emerald-800 border-emerald-200',
        }
      : subscription?.status === 'expired' || subscription?.status === 'suspended'
        ? {
            label:
              subscription.status === 'suspended'
                ? 'DITANGGUHKAN'
                : `KEDALUWARSA • ${formatDateId(subscription.expires_at)}`,
            cls: 'bg-red-100 text-red-700 border-red-200',
          }
        : {
            label: `TRIAL • Sisa ${Math.max(0, Number(subscription?.days_remaining) || 0)} hari`,
            cls: 'bg-blue-100 text-blue-800 border-blue-200',
          };

  return (
    <div className="space-y-6 animate-fadeIn">
      {/* Header & Controls */}
      <div className="bg-white border border-[#DCE3DC] rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <div className="w-11 h-11 rounded-2xl bg-[#1F4E3D] text-[#FAF8F3] flex items-center justify-center shrink-0 shadow-xs">
              <CreditCard className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-black text-[#152822] uppercase tracking-tight">
                  Status Langganan & Tagihan Terpusat
                </h3>
                <span
                  className={`text-[9.5px] font-black uppercase tracking-wider px-2.5 py-0.5 rounded-full border ${
                    billingResponse?.source === 'master_admin'
                      ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                      : 'bg-amber-50 text-amber-700 border-amber-200'
                  }`}
                >
                  {billingResponse?.source === 'master_admin'
                    ? '✓ Rasyatech Master Admin Live'
                    : 'Mode Fallback Lokal'}
                </span>
              </div>
              <p className="text-xs text-[#597067] font-medium mt-0.5">
                Sinkronisasi real-time status langganan, rincian DP/Lunas, rekening resmi, dan cetak invoice PDF.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {onTestConnection && (
              <button
                type="button"
                onClick={async () => {
                  setTestingConn(true);
                  try {
                    const res = await onTestConnection();
                    if (res) setConnResult(res);
                  } finally {
                    setTestingConn(false);
                  }
                }}
                disabled={testingConn}
                className="px-3.5 py-2.5 rounded-xl border border-[#DCE3DC] bg-white hover:bg-[#F3F5F0] text-[#152822] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
              >
                <ShieldCheck className={`w-3.5 h-3.5 text-[#1F4E3D] ${testingConn ? 'animate-pulse' : ''}`} />
                <span>{testingConn ? 'Menguji...' : 'Uji Koneksi'}</span>
              </button>
            )}
            {onPullBackup && (
              <button
                type="button"
                onClick={() => onPullBackup()}
                disabled={loading}
                className="px-3.5 py-2.5 rounded-xl border border-[#DCE3DC] bg-[#F3F5F0] hover:bg-[#EBF1EC] text-[#1F4E3D] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Tarik Cadangan</span>
              </button>
            )}
            <button
              type="button"
              onClick={onRefresh}
              disabled={loading}
              className="px-3.5 py-2.5 rounded-xl border border-[#DCE3DC] bg-[#F3F5F0] hover:bg-[#EBF1EC] text-[#1F4E3D] text-xs font-black uppercase tracking-wider flex items-center gap-1.5 transition-all cursor-pointer disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
              <span>Sinkronkan</span>
            </button>
            <button
              type="button"
              onClick={handlePrintInvoice}
              disabled={!data || !primaryInvoice}
              className="px-4 py-2.5 rounded-xl bg-[#C98A4B] hover:bg-[#B0753A] text-white text-xs font-black uppercase tracking-wider flex items-center gap-1.5 shadow-sm transition-all cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-4 h-4" />
              <span>Cetak Invoice (PDF)</span>
            </button>
          </div>
        </div>

        {connResult && (
          <div
            className={`rounded-2xl p-3 text-xs font-semibold flex items-center justify-between gap-2 border ${
              connResult.connected
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <span>{connResult.connected ? '✓ ' : '⚠️ '}{connResult.message}</span>
            <button
              type="button"
              onClick={() => setConnResult(null)}
              className="text-[10px] font-black uppercase underline cursor-pointer"
            >
              Tutup
            </button>
          </div>
        )}

        {/* NPSN / Tenant Code Sync Form */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            const cleaned = npsnInput.trim();
            if (cleaned) onChangeNpsnAndSync(cleaned);
          }}
          className="flex flex-col sm:flex-row gap-2.5 pt-3 border-t border-[#EDF1EB]"
        >
          <div className="flex-1 flex items-center gap-2 bg-[#F3F5F0] border border-[#DCE3DC] rounded-xl px-3.5 py-2">
            <span className="text-[10px] font-black uppercase tracking-wider text-[#597067] shrink-0">
              NPSN / Kode Tenant:
            </span>
            <input
              type="text"
              value={npsnInput}
              onChange={(e) => setNpsnInput(e.target.value)}
              placeholder="Contoh: P9996315"
              className="flex-1 bg-transparent text-xs font-mono font-bold text-[#152822] focus:outline-none"
            />
          </div>
          <button
            type="submit"
            disabled={loading}
            className="px-4 py-2.5 rounded-xl bg-[#1F4E3D] hover:bg-[#163A2D] text-white text-xs font-black uppercase tracking-wider transition-all cursor-pointer disabled:opacity-60"
          >
            Terapkan & Cek Status
          </button>
        </form>

        {billingResponse?.source === 'fallback' && billingResponse.fallback_reason && (
          <div className="bg-amber-50 border border-amber-200 rounded-2xl p-3 text-xs text-amber-900 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
            <div>
              <span className="font-extrabold">Menampilkan data fallback lokal: </span>
              <span>{billingResponse.fallback_reason}</span>
            </div>
          </div>
        )}
      </div>

      {/* School / Tenant & Subscription Overview */}
      {data && (
        <div className="bg-gradient-to-br from-[#1F4E3D] to-[#163A2D] text-[#FAF8F3] rounded-3xl p-5 shadow-md border border-[#2E6F56]/40">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[#E8D5BE] text-[10px] font-black uppercase tracking-widest">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{school?.app_type || 'Aplikasi'} • {school?.package || 'Paket Langganan'}</span>
              </div>
              <h4 className="text-xl font-black tracking-tight">{school?.name || 'Tenant Aktif'}</h4>
              <p className="text-xs text-[#DCE7DF] font-mono">
                NPSN/Kode: <strong>{school?.npsn}</strong>
                {school?.subdomain ? ` • Subdomain: ${school.subdomain}` : ''}
              </p>
            </div>
            <div className="flex flex-col sm:items-end gap-2">
              <span className={`px-3 py-1 rounded-full text-xs font-black border ${subscriptionStatusBadge.cls}`}>
                {subscriptionStatusBadge.label}
              </span>
              <span className="text-[11px] text-[#DCE7DF] flex items-center gap-1.5">
                <Calendar className="w-3.5 h-3.5 text-[#C98A4B]" />
                <span>Berlaku s.d. {formatDateId(subscription?.expires_at)}</span>
              </span>
            </div>
          </div>
        </div>
      )}

      {/* Billing Summary Cards */}
      {billing && (
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <h4 className="text-xs font-black text-[#152822] uppercase tracking-wider flex items-center gap-1.5">
              <Receipt className="w-4 h-4 text-[#1F4E3D]" />
              <span>Ringkasan Tagihan</span>
            </h4>
            <span className={`px-3 py-1 rounded-full text-[10px] font-black uppercase tracking-wider border ${paymentStatusBadge.cls}`}>
              {paymentStatusBadge.label}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            <div className="bg-white border border-[#DCE3DC] rounded-2xl p-4 shadow-xs">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#597067]">Total Tagihan</p>
              <p className="text-xl font-black text-[#152822] mt-1 font-mono">
                {formatRupiah(billing.total_amount)}
              </p>
              {primaryInvoice && (
                <p className="text-[10px] text-[#748A81] mt-1 font-mono truncate">
                  {primaryInvoice.number}
                </p>
              )}
            </div>

            <div className="bg-white border border-emerald-200 rounded-2xl p-4 shadow-xs">
              <p className="text-[10px] font-black uppercase tracking-wider text-emerald-700">
                Total Terbayar / DP
              </p>
              <p className="text-xl font-black text-emerald-700 mt-1 font-mono">
                {formatRupiah(billing.paid_amount)}
              </p>
              <p className="text-[10px] text-emerald-600/80 mt-1 font-semibold">
                {payments.length} transaksi pembayaran tercatat
              </p>
            </div>

            <div className="bg-white border border-[#C98A4B]/40 rounded-2xl p-4 shadow-xs">
              <p className="text-[10px] font-black uppercase tracking-wider text-[#B0753A]">
                Sisa Tagihan
              </p>
              <p className="text-xl font-black text-[#1F4E3D] mt-1 font-mono">
                {formatRupiah(billing.remaining_amount)}
              </p>
              <p className="text-[10px] text-[#597067] mt-1 font-semibold">
                {billing.remaining_amount <= 0
                  ? 'Seluruh tagihan telah lunas'
                  : `Jatuh tempo ${formatDateId(primaryInvoice?.due_at || subscription?.expires_at)}`}
              </p>
            </div>
          </div>
        </div>
      )}

      {/* Payment History Table */}
      <div className="bg-white border border-[#DCE3DC] rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex items-center justify-between pb-3 border-b border-[#EDF1EB]">
          <div>
            <h4 className="text-xs font-black text-[#152822] uppercase tracking-wider">
              Riwayat Pembayaran (DP / Lunas)
            </h4>
            <p className="text-[10.5px] text-[#597067] font-medium mt-0.5">
              Rincian pembayaran yang sudah diverifikasi di Rasyatech Master Admin
            </p>
          </div>
          <span className="text-[10px] font-black text-[#1F4E3D] bg-[#EBF1EC] px-2.5 py-1 rounded-full">
            {payments.length} Pembayaran
          </span>
        </div>

        <div className="overflow-x-auto rounded-2xl border border-[#E6EBE4]">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#F3F5F0] border-b border-[#E6EBE4] text-[#3F554D] font-black uppercase text-[9.5px] tracking-wider">
                <th className="p-3.5">Tanggal</th>
                <th className="p-3.5">Keterangan</th>
                <th className="p-3.5">Metode & Referensi</th>
                <th className="p-3.5 text-center">Status</th>
                <th className="p-3.5 text-right">Nominal</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EDF1EB]">
              {payments.length === 0 ? (
                <tr>
                  <td colSpan={5} className="p-8 text-center text-[#748A81] font-medium italic">
                    Belum ada riwayat pembayaran tercatat.
                  </td>
                </tr>
              ) : (
                payments.map((payment) => {
                  const isLunas = String(payment.status).toUpperCase() === 'LUNAS';
                  return (
                    <tr key={payment.id} className="hover:bg-[#FAF8F3] transition-colors">
                      <td className="p-3.5 font-mono text-[11px] text-[#3F554D] whitespace-nowrap">
                        {formatDateId(payment.date)}
                      </td>
                      <td className="p-3.5 font-bold text-[#152822]">{payment.title}</td>
                      <td className="p-3.5">
                        <div className="font-semibold text-[#3F554D]">{payment.method || '-'}</div>
                        <div className="text-[10px] font-mono text-[#748A81]">
                          {payment.reference || '-'}
                        </div>
                      </td>
                      <td className="p-3.5 text-center">
                        <span
                          className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-[9.5px] font-black uppercase border ${
                            isLunas
                              ? 'bg-emerald-100 text-emerald-800 border-emerald-200'
                              : 'bg-amber-100 text-amber-800 border-amber-200'
                          }`}
                        >
                          {isLunas ? <CheckCircle2 className="w-3 h-3" /> : <Clock className="w-3 h-3" />}
                          <span>{payment.status}</span>
                        </span>
                      </td>
                      <td className="p-3.5 text-right font-mono font-black text-[#1F4E3D] whitespace-nowrap">
                        {formatRupiah(payment.amount)}
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Official Bank Accounts */}
      <div className="bg-white border border-[#DCE3DC] rounded-3xl p-5 shadow-xs space-y-4">
        <div className="flex items-center gap-2 pb-3 border-b border-[#EDF1EB]">
          <Building2 className="w-4.5 h-4.5 text-[#1F4E3D]" />
          <div>
            <h4 className="text-xs font-black text-[#152822] uppercase tracking-wider">
              Daftar Rekening Pembayaran Resmi
            </h4>
            <p className="text-[10.5px] text-[#597067] font-medium">
              Transfer pembayaran langganan / pelunasan DP hanya ke rekening resmi berikut
            </p>
          </div>
        </div>

        {banks.length === 0 ? (
          <div className="bg-[#F3F5F0] border border-[#DCE3DC] rounded-2xl p-6 text-center text-xs text-[#597067]">
            Belum ada data rekening resmi dari Master Admin. Pastikan koneksi Master Admin aktif.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {banks.map((bank, idx) => (
              <div
                key={`${bank.bank_name}-${bank.account_number}-${idx}`}
                className="bg-[#FAF8F3] border border-[#DCE3DC] rounded-2xl p-4 flex flex-col justify-between gap-3"
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <span className="inline-block text-[10px] font-black uppercase tracking-wider bg-[#1F4E3D] text-[#FAF8F3] px-2.5 py-0.5 rounded-lg">
                      {bank.bank_name}
                    </span>
                    {bank.type && (
                      <span className="ml-2 text-[10px] font-bold text-[#597067]">{bank.type}</span>
                    )}
                  </div>
                  {bank.branch && (
                    <span className="text-[10px] font-semibold text-[#748A81]">
                      Cab. {bank.branch}
                    </span>
                  )}
                </div>

                <div className="flex items-center justify-between gap-2 bg-white border border-[#E6EBE4] rounded-xl px-3.5 py-2.5">
                  <span className="font-mono text-sm font-black text-[#152822] tracking-wider">
                    {bank.account_number}
                  </span>
                  <button
                    type="button"
                    onClick={() => handleCopyAccount(bank.account_number)}
                    className="px-2.5 py-1 rounded-lg bg-[#EBF1EC] hover:bg-[#1F4E3D] hover:text-white text-[#1F4E3D] text-[10px] font-black uppercase flex items-center gap-1 transition-colors cursor-pointer"
                  >
                    {copiedAccount === bank.account_number ? (
                      <>
                        <Check className="w-3 h-3" />
                        <span>Tersalin</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>Salin</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="text-xs text-[#3F554D]">
                  Atas Nama: <strong className="text-[#152822]">{bank.account_holder}</strong>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
};
