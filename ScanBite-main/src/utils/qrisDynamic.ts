/**
 * EMVCo / Bank Indonesia QRIS Static-to-Dynamic Converter
 * Converts a static QRIS payload (starting with "000201...") into a dynamic QRIS payload
 * by setting Point of Initiation Method (tag 01) to "12", injecting Transaction Amount (tag 54),
 * and recalculating the CRC16-CCITT-FALSE checksum (tag 63).
 */

export interface QrisMerchantInfo {
  isValidQris: boolean;
  merchantName: string;
  merchantCity: string;
  nmid: string;
}

export interface DynamicQrisResult {
  payload: string;
  isDynamic: boolean;
  isValidQris: boolean;
  merchantName: string;
  merchantCity: string;
  nmid: string;
}

interface TlvField {
  tag: string;
  value: string;
}

/**
 * Standard EMVCo CRC16-CCITT-FALSE (poly 0x1021, init 0xFFFF, no reflection, no final XOR)
 */
export function crc16Ccitt(input: string): string {
  let crc = 0xffff;
  for (let i = 0; i < input.length; i++) {
    crc ^= input.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

function parseTopLevelTlv(raw: string): TlvField[] | null {
  const fields: TlvField[] = [];
  let idx = 0;

  while (idx < raw.length) {
    if (idx + 4 > raw.length) return null;
    const tag = raw.slice(idx, idx + 2);
    const lenStr = raw.slice(idx + 2, idx + 4);
    if (!/^\d{2}$/.test(tag) || !/^\d{2}$/.test(lenStr)) {
      return null;
    }
    const len = parseInt(lenStr, 10);
    if (idx + 4 + len > raw.length) return null;
    const value = raw.slice(idx + 4, idx + 4 + len);
    fields.push({ tag, value });
    idx += 4 + len;
  }

  return fields.length > 0 ? fields : null;
}

function serializeTlv(fields: TlvField[]): string {
  return fields
    .map((f) => `${f.tag}${f.value.length.toString().padStart(2, '0')}${f.value}`)
    .join('');
}

function extractNmidFromSubTlv(fields: TlvField[]): string {
  for (const field of fields) {
    const tagNum = parseInt(field.tag, 10);
    // Merchant Account Information tags 26-51 often contain NMID in sub-tag 02
    if (tagNum >= 26 && tagNum <= 51) {
      const subFields = parseTopLevelTlv(field.value);
      if (subFields) {
        const sub02 = subFields.find((sf) => sf.tag === '02' && sf.value.toUpperCase().startsWith('ID'));
        if (sub02) return sub02.value;
      }
    }
  }
  return '';
}

export function inspectQrisPayload(rawPayload: string): QrisMerchantInfo {
  const cleaned = (rawPayload || '').replace(/[\r\n]+/g, '').trim();
  if (!cleaned.startsWith('000201')) {
    return {
      isValidQris: false,
      merchantName: '',
      merchantCity: '',
      nmid: cleaned.toUpperCase().startsWith('ID') ? cleaned : '',
    };
  }

  const fields = parseTopLevelTlv(cleaned);
  if (!fields) {
    return {
      isValidQris: false,
      merchantName: '',
      merchantCity: '',
      nmid: '',
    };
  }

  const hasFormatIndicator = fields.some((f) => f.tag === '00' && f.value === '01');
  const merchantName = fields.find((f) => f.tag === '59')?.value || '';
  const merchantCity = fields.find((f) => f.tag === '60')?.value || '';
  const nmid = extractNmidFromSubTlv(fields);

  return {
    isValidQris: hasFormatIndicator && fields.some((f) => f.tag === '58'),
    merchantName,
    merchantCity,
    nmid,
  };
}

/**
 * Generate dynamic QRIS payload with embedded IDR transaction amount (Tag 54) + valid CRC16 (Tag 63).
 */
export function buildDynamicQrisPayload(rawStaticPayload: string, amount: number): DynamicQrisResult {
  const cleaned = (rawStaticPayload || '').replace(/[\r\n]+/g, '').trim();
  const info = inspectQrisPayload(cleaned);

  if (!info.isValidQris) {
    return {
      payload: cleaned || 'ID1030438189',
      isDynamic: false,
      isValidQris: false,
      merchantName: info.merchantName,
      merchantCity: info.merchantCity,
      nmid: info.nmid || cleaned || 'ID1030438189',
    };
  }

  const fields = parseTopLevelTlv(cleaned);
  if (!fields) {
    return {
      payload: cleaned,
      isDynamic: false,
      isValidQris: false,
      merchantName: info.merchantName,
      merchantCity: info.merchantCity,
      nmid: info.nmid,
    };
  }

  const roundedAmount = Math.max(0, Math.round(Number(amount) || 0));
  if (roundedAmount <= 0) {
    return {
      payload: cleaned,
      isDynamic: false,
      isValidQris: true,
      merchantName: info.merchantName,
      merchantCity: info.merchantCity,
      nmid: info.nmid,
    };
  }

  // Filter out existing Tag 54 (Amount) and Tag 63 (CRC)
  const filtered: TlvField[] = [];
  let insertedAmount = false;
  const amountField: TlvField = { tag: '54', value: roundedAmount.toString() };

  for (const field of fields) {
    if (field.tag === '54' || field.tag === '63') {
      continue;
    }

    if (field.tag === '01') {
      // 12 = Dynamic QR (single-use / amount embedded)
      filtered.push({ tag: '01', value: '12' });
      continue;
    }

    if (field.tag === '58' && !insertedAmount) {
      filtered.push(amountField);
      insertedAmount = true;
    }

    filtered.push(field);

    if (field.tag === '53' && !insertedAmount) {
      filtered.push(amountField);
      insertedAmount = true;
    }
  }

  if (!insertedAmount) {
    filtered.push(amountField);
  }

  const bodyWithoutCrc = `${serializeTlv(filtered)}6304`;
  const crc = crc16Ccitt(bodyWithoutCrc);

  return {
    payload: `${bodyWithoutCrc}${crc}`,
    isDynamic: true,
    isValidQris: true,
    merchantName: info.merchantName,
    merchantCity: info.merchantCity,
    nmid: info.nmid,
  };
}

/**
 * Export a high-resolution scannable PNG card from a rendered QRCodeCanvas element
 * so customers paying on the same phone can scan directly from their gallery.
 */
export function downloadQrisPaymentCard(params: {
  sourceCanvas: HTMLCanvasElement | null;
  cafeName: string;
  merchantName?: string;
  tableNumber: string;
  formattedTotal: string;
  rawAmount: number;
  nmid?: string;
  isDynamic: boolean;
}): boolean {
  const {
    sourceCanvas,
    cafeName,
    merchantName,
    tableNumber,
    formattedTotal,
    rawAmount,
    nmid,
    isDynamic,
  } = params;

  if (!sourceCanvas) return false;

  const width = 680;
  const height = 880;
  const cardCanvas = document.createElement('canvas');
  cardCanvas.width = width;
  cardCanvas.height = height;
  const ctx = cardCanvas.getContext('2d');
  if (!ctx) return false;

  // Background
  ctx.fillStyle = '#FAF8F3';
  ctx.fillRect(0, 0, width, height);

  // Top Header Band (Matcha Forest)
  ctx.fillStyle = '#1F4E3D';
  ctx.fillRect(0, 0, width, 128);

  // Warm Terracotta Gold accent stripe
  ctx.fillStyle = '#C98A4B';
  ctx.fillRect(0, 128, width, 6);

  ctx.fillStyle = '#FAF8F3';
  ctx.font = 'bold 30px sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText((merchantName || cafeName || 'ScanBite').toUpperCase(), width / 2, 58);

  ctx.fillStyle = '#E8D5BE';
  ctx.font = 'bold 18px sans-serif';
  ctx.fillText(
    isDynamic ? 'QRIS DINAMIS • NOMINAL OTOMATIS' : 'QRIS PEMBAYARAN',
    width / 2,
    96
  );

  // Subtle card border around QR with generous quiet zone
  const qrBoxSize = 440;
  const qrBoxX = (width - qrBoxSize) / 2;
  const qrBoxY = 165;

  ctx.fillStyle = '#FFFFFF';
  ctx.fillRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);
  ctx.strokeStyle = '#DCE3DC';
  ctx.lineWidth = 3;
  ctx.strokeRect(qrBoxX, qrBoxY, qrBoxSize, qrBoxSize);

  // Draw QR canvas centered with padding (quiet zone)
  const qrPadding = 28;
  const qrDrawSize = qrBoxSize - qrPadding * 2;
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(sourceCanvas, qrBoxX + qrPadding, qrBoxY + qrPadding, qrDrawSize, qrDrawSize);

  // Table & Total info
  ctx.fillStyle = '#597067';
  ctx.font = 'bold 20px sans-serif';
  ctx.fillText(`MEJA ${tableNumber || '-'}`, width / 2, 650);

  ctx.fillStyle = '#152822';
  ctx.font = 'bold 42px sans-serif';
  ctx.fillText(formattedTotal, width / 2, 706);

  if (nmid) {
    ctx.fillStyle = '#1F4E3D';
    ctx.font = 'bold 16px monospace';
    ctx.fillText(`NMID: ${nmid}`, width / 2, 744);
  }

  // Divider
  ctx.strokeStyle = '#DCE3DC';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(60, 776);
  ctx.lineTo(width - 60, 776);
  ctx.stroke();

  // Footer instruction
  ctx.fillStyle = '#3F554D';
  ctx.font = '17px sans-serif';
  ctx.fillText('Simpan ke Galeri & pilih "Upload/Scan dari Galeri"', width / 2, 814);
  ctx.fillStyle = '#C98A4B';
  ctx.font = 'bold 16px sans-serif';
  ctx.fillText('GoPay • OVO • DANA • ShopeePay • LinkAja • M-Banking', width / 2, 844);

  const dataUrl = cardCanvas.toDataURL('image/png');
  const link = document.createElement('a');
  const safeTable = (tableNumber || 'meja').replace(/[^a-zA-Z0-9_-]/g, '');
  link.href = dataUrl;
  link.download = `QRIS_Meja_${safeTable}_Rp${Math.round(rawAmount)}.png`;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  return true;
}
