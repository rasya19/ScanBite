export function normalizeTableNumber(value: unknown): string {
  const cleaned = (value ?? '')
    .toString()
    .replace(/^meja\s*/i, '')
    .trim();

  if (!cleaned || cleaned === '-' || cleaned === '0' || cleaned === '00') {
    return '';
  }

  return /^\d+$/.test(cleaned) ? cleaned.padStart(2, '0') : cleaned;
}

export function isSameTableNumber(left: unknown, right: unknown): boolean {
  const normalizedLeft = normalizeTableNumber(left);
  const normalizedRight = normalizeTableNumber(right);
  return !!normalizedLeft && !!normalizedRight && normalizedLeft === normalizedRight;
}

export function getSessionTableNumber(): string {
  if (typeof window !== 'undefined') {
    const params = new URLSearchParams(window.location.search);
    const queryTable = normalizeTableNumber(params.get('table'));
    if (queryTable) {
      sessionStorage.setItem('scanbite_table', queryTable);
      return queryTable;
    }

    const sessionTable = normalizeTableNumber(sessionStorage.getItem('scanbite_table'));
    if (sessionTable) {
      return sessionTable;
    }
  }
  return '';
}

export function setSessionTableNumber(tableNum: string): string {
  const normalized = normalizeTableNumber(tableNum);
  if (typeof window !== 'undefined') {
    if (normalized) {
      sessionStorage.setItem('scanbite_table', normalized);
    } else {
      sessionStorage.removeItem('scanbite_table');
    }
  }
  return normalized;
}

export function getSessionCustomerName(): string {
  if (typeof window !== 'undefined') {
    return sessionStorage.getItem('scanbite_customer_name') || '';
  }
  return '';
}

export function setSessionCustomerName(name: string): string {
  const trimmed = name.trim();
  if (typeof window !== 'undefined') {
    if (trimmed) {
      sessionStorage.setItem('scanbite_customer_name', trimmed);
    } else {
      sessionStorage.removeItem('scanbite_customer_name');
    }
  }
  return trimmed;
}
