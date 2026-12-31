export type AccountType = 'cash' | 'card' | 'gpay' | 'bank' | 'investment' | 'wallet';

export interface Account {
  id: string;
  name: string;
  type: AccountType;
  balance: number;
  openingBalance?: number;
  institution?: string;
  last4?: string;
  color: string;
  isLiquid: boolean;
  updatedAt: string;
}

export type TransactionType = 'credit' | 'debit' | 'transfer';

export interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  date: string; // YYYY-MM-DD (supports 2020-2030+)
  time?: string; // HH:mm
  title: string;
  merchant?: string;
  categoryId: string;
  accountId: string;
  toAccountId?: string;
  notes?: string;
  tags?: string[];
  isRecurring?: boolean;
  recurringId?: string;
  receiptImage?: string;
  source?: 'manual' | 'scanner' | 'spreadsheet' | 'recurring';
  status?: 'completed' | 'pending';
  createdAt: string;
}

export interface Category {
  id: string;
  name: string;
  icon: string;
  color: string;
  type: 'credit' | 'debit' | 'both';
  monthlyBudget: number;
  isEssential: boolean;
}

export type RecurringFrequency = 'weekly' | 'monthly' | 'quarterly' | 'yearly';

export interface RecurringRule {
  id: string;
  title: string;
  merchant?: string;
  type: TransactionType;
  amount: number;
  frequency: RecurringFrequency;
  billingDay?: number; // Preferred day of month (1-31) for monthly/quarterly/yearly rules
  nextDueDate: string;
  lastLoggedDate?: string;
  accountId: string;
  toAccountId?: string;
  categoryId: string;
  active: boolean;
  autoLog: boolean;
}

export interface Goal {
  id: string;
  name: string;
  targetAmount: number;
  currentAmount: number;
  deadline: string;
  category: string;
  color: string;
}

export interface IOURecord {
  id: string;
  person: string;
  amount: number;
  direction: 'owed_to_me' | 'i_owe';
  description: string;
  dueDate?: string;
  settled: boolean;
  accountId?: string;
  createdAt: string;
}

export type WishlistPriority = 'high' | 'medium' | 'low';
export type WishlistStatus = 'planning' | 'saving' | 'ready' | 'purchased';

export interface WishlistItem {
  id: string;
  name: string;
  category: string;
  estimatedPrice: number;
  savedAmount: number;
  targetDate: string;
  priority: WishlistPriority;
  accountId: string;
  status: WishlistStatus;
  url?: string;
  notes?: string;
  purchasedAt?: string;
  createdAt: string;
}

export interface MerchantRule {
  id: string;
  pattern: string;
  categoryId: string;
  preferredAccountId?: string;
  hits: number;
}

export interface ScenarioConfig {
  months: 6 | 12 | 24 | 48;
  monthlyIncomeDeltaPct: number;
  discretionaryCutPct: number;
  fixedCostDelta: number;
  newEmiMonthly: number;
  newEmiMonths: number;
  oneTimeExpense: number;
  oneTimeMonth: number;
  investmentReturnPct: number;
}

export type CurrencyCode = 'INR' | 'USD' | 'EUR';

export interface AppSettings {
  currency: CurrencyCode;
  privacyMode: boolean;
  theme: 'dark';
  userName: string;
  referredBy?: string;
  monthlySavingsTarget: number;
  lowRunwayAlertMonths: number;
  defaultDebitAccountId: string;
  selectedDashboardAccountId?: string;
  autoLearnMerchantRules: boolean;
}

export interface FinanceState {
  accounts: Account[];
  transactions: Transaction[];
  categories: Category[];
  recurring: RecurringRule[];
  goals: Goal[];
  ious: IOURecord[];
  wishlist?: WishlistItem[];
  merchantRules: MerchantRule[];
  settings: AppSettings;
  lastModified?: string;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  timestamp: string;
  mode?: 'gemini' | 'local';
}

export interface ScannedReceipt {
  title: string;
  merchant: string;
  amount: number;
  date: string;
  time: string;
  type: TransactionType;
  accountId: string;
  categoryId: string;
  confidence: number;
  notes: string;
  lineItems: Array<{ name: string; amount: number }>;
  rawSummary: string;
  engine: 'gemini' | 'local';
}

export type NavTab =
  | 'dashboard'
  | 'analytics'
  | 'cdb'
  | 'accounts'
  | 'transactions'
  | 'spreadsheet'
  | 'budgets'
  | 'recurring'
  | 'forecasting'
  | 'cfo'
  | 'scanner'
  | 'goals'
  | 'wishlist';
