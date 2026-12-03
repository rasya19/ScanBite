export interface MenuItem {
  id: string;
  name: string;
  description: string;
  price: number;
  category: 'coffee' | 'non-coffee' | 'food' | 'dessert';
  image: string;
  rating: number;
  isPopular?: boolean;
  isOrganic?: boolean;
}

export interface CartItem {
  menuItemId: string;
  user: string; // Name of the person who ordered this item (useful for Split Bill!)
  quantity: number;
  notes?: string;
}

export interface TableSession {
  tableNumber: string;
  currentUser: string;
  roommates: string[]; // Other simulated people on the same table
  joinedAt: Date;
}

export interface JukeboxTrack {
  id: string;
  title: string;
  artist: string;
  requestedBy: string;
  votes: number;
  isPlaying?: boolean;
  duration: string;
  artworkUrl?: string;
  youtubeId?: string;
  spotifyUri?: string;
}

export interface CafeOrder {
  id: string;
  tableNumber: string;
  customerName: string;
  items: {
    name: string;
    price: number;
    quantity: number;
    orderedBy: string;
  }[];
  totalPrice: number;
  status: 'pending' | 'preparing' | 'ready' | 'delivered' | string;
  sync_status?: 'pending' | 'synced';
  createdAt: string;
  createdAtDate?: Date | string;
  paymentMethod?: string;
  paymentStatus?: string;
  sessionId?: string;
}

export interface UserBill {
  name: string;
  items: {
    name: string;
    price: number;
    quantity: number;
    total: number;
  }[];
  subtotal: number;
  taxAndService: number;
  grandTotal: number;
  isPaid: boolean;
  payMethod?: string;
  pay_method?: string; // support snake_case synonym format
  cashAmount?: number;
  changeAmount?: number;
}

export type MasterPackageTier = 'Basic' | 'Reguler' | 'Pro';
export type MasterSubscriptionStatus = 'trial' | 'active' | 'expired' | 'suspended';

export interface MasterSchoolInfo {
  id: string;
  npsn: string;
  name: string;
  subdomain: string;
  app_type: string;
  package: string;
  package_tier?: MasterPackageTier;
}

export interface MasterSubscriptionInfo {
  status: MasterSubscriptionStatus;
  expires_at: string;
  days_remaining: number;
  is_expiring_soon: boolean;
}

export interface MasterInvoice {
  id: string;
  number: string;
  title: string;
  issued_at: string;
  due_at: string;
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
}

export interface MasterPayment {
  id: string;
  date: string;
  title: string;
  amount: number;
  status: 'DP' | 'LUNAS' | string;
  method: string;
  reference: string;
}

export interface MasterBankAccount {
  bank_name: string;
  account_number: string;
  account_holder: string;
  branch?: string;
  type?: string;
}

export interface MasterBillingInfo {
  total_amount: number;
  paid_amount: number;
  remaining_amount: number;
  payment_status: 'unpaid' | 'partial' | 'paid';
  invoices: MasterInvoice[];
  payments: MasterPayment[];
}

export interface MasterBillingData {
  school: MasterSchoolInfo;
  subscription: MasterSubscriptionInfo;
  billing: MasterBillingInfo;
  banks: MasterBankAccount[];
  generated_at: string;
}

export interface MasterBillingResponse {
  success: boolean;
  source: 'master_admin' | 'fallback';
  fallback_reason?: string;
  data: MasterBillingData;
}
