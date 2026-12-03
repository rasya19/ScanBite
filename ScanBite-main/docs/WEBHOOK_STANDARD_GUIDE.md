# Rasyatech Master Admin — 2-Way Webhook & Sync Standard Guide (ScanBite)

Dokumen ini menjadi kontrak standar integrasi 2-arah antara **ScanBite** dan **Rasyatech Master Admin**.

---

## 1. Environment Variables (Server-Side Only)

Jangan pernah menggunakan prefix `VITE_` atau mengekspos variabel berikut ke client/browser:

| Variabel | Wajib | Keterangan |
|---|---|---|
| `MASTER_ADMIN_URL` | Ya (produksi) | Base URL Rasyatech Master Admin, mis. `https://rsch.web.id` |
| `RASYATECH_MASTER_API_KEY` | Ya (produksi) | Shared Bearer API key untuk panggilan keluar ke Master Admin |
| `RASYATECH_WEBHOOK_SECRET` | Opsional | Secret khusus validasi webhook masuk (fallback ke `RASYATECH_MASTER_API_KEY`) |
| `DEFAULT_TENANT_NPSN` | Opsional | Default `npsn` / `kode_tenant` aktif (default: `scanbite_live`) |
| `SUPABASE_SERVICE_ROLE_KEY` | Opsional | Kunci service-role server untuk sinkronisasi & pembersihan data tenant di Supabase |

---

## 2. Autentikasi & Keamanan

### A. Outbound (ScanBite → Master Admin)
- Header wajib:
  - `Authorization: Bearer ${RASYATECH_MASTER_API_KEY}`
  - `Accept: application/json`
  - `X-Idempotency-Key: <uuid/key>` (untuk request mutasi/POST)
- `cache: "no-store"`, timeout **8 detik** (`AbortController`).

### B. Inbound Webhook (Master Admin → ScanBite)
Endpoint: `POST /api/webhooks/master-admin` (alias: `POST /api/webhook/master-admin`, `POST /api/master-admin/webhook`)

Menerima salah satu metode autentikasi berikut (dibandingkan dengan `crypto.timingSafeEqual`):
1. `Authorization: Bearer <RASYATECH_WEBHOOK_SECRET | RASYATECH_MASTER_API_KEY>`
2. `X-Webhook-Secret: <secret>` atau `X-API-Key: <secret>`
3. Opsional HMAC-SHA256: `X-Rasyatech-Signature: sha256=<hex>` (atau `X-Webhook-Signature`) dihitung dari raw JSON body.

Response error autentikasi: `401 Unauthorized`.

---

## 3. Idempotency

- Header `Idempotency-Key` / `X-Idempotency-Key` / `X-Webhook-Id` atau field `event_id` / `idempotency_key` pada body.
- Jika event ID yang sama sudah pernah diproses, server mengembalikan `200 OK` dengan `{ "success": true, "idempotent": true, "duplicate": true }` tanpa memproses ulang mutasi atau mencatat pembayaran ganda.

---

## 4. Kontrak Event Inbound Webhook

| Event | Alias yang Didukung | Aksi di ScanBite |
|---|---|---|
| `ping` | `test`, `connection.test` | Uji koneksi; balas `200 OK` dengan info versi & timestamp |
| `tenant.created` | `school.registered`, `trial.started`, `registration.created` | Buat/upsert data tenant baru dengan status `trial` & paket (`Basic` / `Reguler` / `Pro`) |
| `tenant.verified` | `tenant.provisioned`, `school.verified` | Tandai tenant terverifikasi & sinkronisasi pengaturan dasar (`sb_settings`) |
| `package.updated` | `plan.changed`, `subscription.upgraded`, `tenant.package_updated` | Normalisasi & perbarui paket (`Basic`, `Reguler`, `Pro`) serta hak fitur |
| `subscription.updated` | `status.changed`, `tenant.status_updated`, `subscription.renewed`, `subscription.expired`, `tenant.suspended` | Perbarui status (`trial`, `active`, `expired`, `suspended`), `expires_at`, dan `days_remaining` |
| `payment.recorded` | `payment.received`, `invoice.paid`, `billing.updated` | Catat pembayaran (`DP` / `LUNAS`) secara idempoten, hitung ulang `paid_amount` & `remaining_amount`, serta **auto-aktivasi** langganan saat `LUNAS` (atau saat `auto_activate: true`) |
| `tenant.deleted` | `school.deleted`, `tenant.removed` | Hapus aman data tenant terkait (`sb_orders`, `sb_tables`, `sb_menus`, `sb_song_requests`, `sb_settings` terisolasi per `tenant_id`) & bersihkan cache lokal |

---

## 5. Endpoint Internal Admin (ScanBite)

Semua endpoint berikut memerlukan sesi admin terautentikasi (`sb_admin_session` HttpOnly cookie atau header `X-ScanBite-Admin: verified`):

- `GET /api/billing/status?npsn=<kode>` — Proxy status langganan, tagihan, pembayaran, & rekening dari Master Admin (`source: "master_admin"` atau `"fallback"`).
- `POST /api/billing/test-connection` — Uji koneksi live ke Master Admin & laporkan latensi/status HTTP.
- `POST /api/billing/pull-backup` — Penarikan paksa data cadangan terbaru dari Master Admin untuk tenant aktif.
- `POST /api/billing/register-trial` — Kirim event pendaftaran/trial baru dari ScanBite ke Master Admin secara idempoten.
