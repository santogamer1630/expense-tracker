import { useState } from 'react';
import {
  BarChart3,
  Bot,
  Camera,
  CheckCircle2,
  Eye,
  EyeOff,
  FileSpreadsheet,
  Flame,
  HardDrive,
  Heart,
  LayoutDashboard,
  ListOrdered,
  LogOut,
  Menu,
  PieChart,
  Plus,
  Repeat,
  Scale,
  Settings,
  Share2,
  Target,
  User,
  Wallet,
  X,
} from 'lucide-react';
import { AccountsView } from './components/AccountsView';
import { AiCfoView } from './components/AiCfoView';
import { AnalyticsView } from './components/AnalyticsView';
import { AuthView } from './components/AuthView';
import { BillScannerView } from './components/BillScannerView';
import { BudgetsView } from './components/BudgetsView';
import { CreditDebitBalanceView } from './components/CreditDebitBalanceView';
import { DashboardView } from './components/DashboardView';
import { ForecastingView } from './components/ForecastingView';
import { GoalsAndIousView } from './components/GoalsAndIousView';
import { RealtimeAiChatbot } from './components/RealtimeAiChatbot';
import { RecurringView } from './components/RecurringView';
import { ReferFriendModal } from './components/ReferFriendModal';
import { SettingsModal } from './components/SettingsModal';
import { SpreadsheetView } from './components/SpreadsheetView';
import { TransactionModal } from './components/TransactionModal';
import { TransactionsView } from './components/TransactionsView';
import { WishlistView } from './components/WishlistView';
import { FinanceProvider, readUrlAuthParams, useFinance } from './context/FinanceContext';
import type { NavTab, Transaction, TransactionType } from './types/finance';

const NAV_ITEMS: Array<{ id: NavTab; label: string; icon: React.ComponentType<{ className?: string }> }> = [
  { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
  { id: 'analytics', label: 'Data Representation', icon: BarChart3 },
  { id: 'cdb', label: 'Credit / Debit / Bal', icon: Scale },
  { id: 'accounts', label: 'Accounts', icon: Wallet },
  { id: 'transactions', label: 'History', icon: ListOrdered },
  { id: 'spreadsheet', label: 'Spreadsheet', icon: FileSpreadsheet },
  { id: 'budgets', label: 'Categories & Budgets', icon: PieChart },
  { id: 'recurring', label: 'Recurring Bills', icon: Repeat },
  { id: 'forecasting', label: 'Runway & Scenarios', icon: Flame },
  { id: 'cfo', label: 'AI CFO', icon: Bot },
  { id: 'scanner', label: 'Scan Bill / Screenshot', icon: Camera },
  { id: 'goals', label: 'Goals & IOUs', icon: Target },
  { id: 'wishlist', label: 'Wishlist', icon: Heart },
];

function AppShell() {
  const {
    state,
    authStatus,
    authUser,
    authNotice,
    logout,
    saveStatus,
    storageMode,
    lastSavedAt,
    forceSaveNow,
    updateSettings,
  } = useFinance();

  const [activeTab, setActiveTab] = useState<NavTab>('dashboard');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  const [txModalOpen, setTxModalOpen] = useState(false);
  const [txInitialType, setTxInitialType] = useState<TransactionType>('debit');
  const [txInitialAccountId, setTxInitialAccountId] = useState<string | undefined>(undefined);
  const [editingTx, setEditingTx] = useState<Transaction | null>(null);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [referOpen, setReferOpen] = useState(false);

  const urlParams = readUrlAuthParams();

  if (authStatus === 'loading') {
    return (
      <div className="min-h-dvh bg-black text-zinc-300 flex flex-col items-center justify-center gap-3">
        <div className="w-8 h-8 rounded-full border-2 border-zinc-700 border-t-zinc-100 animate-spin" />
        <p className="text-xs text-zinc-400">Verifying encrypted session...</p>
      </div>
    );
  }

  if (authStatus !== 'authenticated' || !authUser || urlParams.resetToken) {
    return (
      <div>
        {authNotice && (
          <div className="fixed top-4 inset-x-4 max-w-md mx-auto z-50 px-4 py-2.5 rounded-xl bg-rose-500/20 border border-rose-500/40 text-rose-200 text-xs text-center">
            {authNotice}
          </div>
        )}
        <AuthView
          initialResetToken={urlParams.resetToken || ''}
          referralName={urlParams.referralName || ''}
          referredBy={urlParams.referredBy || ''}
        />
      </div>
    );
  }

  const openQuickAdd = (type: TransactionType, accountId?: string) => {
    setEditingTx(null);
    setTxInitialType(type);
    setTxInitialAccountId(accountId);
    setTxModalOpen(true);
  };

  const openEditTx = (tx: Transaction) => {
    setEditingTx(tx);
    setTxInitialType(tx.type);
    setTxInitialAccountId(tx.accountId);
    setTxModalOpen(true);
  };

  const handleNav = (tab: NavTab) => {
    setActiveTab(tab);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-dvh bg-black text-zinc-100 flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex flex-col w-64 shrink-0 border-r border-zinc-800/80 bg-black/95 sticky top-0 h-dvh">
        <div className="p-5 flex items-center gap-2.5 border-b border-zinc-800/80">
          <div className="w-9 h-9 rounded-xl bg-gradient-to-br from-zinc-700 to-zinc-900 border border-zinc-600 flex items-center justify-center font-black text-white shadow-lg shadow-black/40 shrink-0">
            P
          </div>
          <div className="min-w-0">
            <div className="font-bold text-white leading-tight text-sm truncate">Personal Expense Tracker</div>
            <div className="text-[11px] text-zinc-400 truncate">
              {state.settings.userName}
              {state.settings.referredBy ? ` • via ${state.settings.referredBy}` : ''}
            </div>
          </div>
        </div>

        <nav className="flex-1 p-3 space-y-1 overflow-y-auto">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => handleNav(item.id)}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-medium transition ${
                  active
                    ? 'bg-zinc-200 text-black font-bold shadow-md shadow-black/40'
                    : 'text-zinc-400 hover:bg-zinc-950 hover:text-zinc-100'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-zinc-800/80 space-y-2">
          <button
            onClick={() => openQuickAdd('debit')}
            className="w-full py-2.5 rounded-xl bg-zinc-800/80 hover:bg-zinc-800 border border-zinc-700 text-zinc-200 text-xs font-semibold flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" /> Quick Entry
          </button>
          <button
            onClick={() => setReferOpen(true)}
            className="w-full py-2 rounded-xl bg-zinc-950 hover:bg-zinc-900 border border-zinc-800 text-zinc-200 text-xs font-medium flex items-center justify-center gap-1.5"
          >
            <Share2 className="w-3.5 h-3.5" /> Refer to Friends
          </button>
          <button
            onClick={() => setSettingsOpen(true)}
            className="w-full py-2 rounded-xl text-zinc-400 hover:bg-zinc-950 hover:text-white text-xs flex items-center justify-center gap-1.5"
          >
            <Settings className="w-3.5 h-3.5" /> Settings & Security
          </button>
        </div>
      </aside>

      {/* Mobile Drawer Menu */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div className="w-72 bg-black border-r border-zinc-800 h-full p-4 flex flex-col">
            <div className="flex items-center justify-between pb-4 border-b border-zinc-800">
              <div>
                <div className="font-bold text-white text-sm">Personal Expense Tracker</div>
                <div className="text-[11px] text-zinc-400">{state.settings.userName}</div>
              </div>
              <button onClick={() => setMobileMenuOpen(false)} className="p-1 text-zinc-400">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="flex-1 py-3 space-y-1 overflow-y-auto">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                return (
                  <button
                    key={item.id}
                    onClick={() => handleNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-xl text-sm ${
                      activeTab === item.id ? 'bg-zinc-200 text-black font-bold' : 'text-zinc-300'
                    }`}
                  >
                    <Icon className="w-4 h-4" />
                    {item.label}
                  </button>
                );
              })}
            </div>
            <div className="space-y-2 pt-2 border-t border-zinc-800">
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setReferOpen(true);
                }}
                className="w-full py-2.5 rounded-xl bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 flex items-center justify-center gap-2"
              >
                <Share2 className="w-4 h-4" /> Refer to Friends
              </button>
              <button
                onClick={() => {
                  setMobileMenuOpen(false);
                  setSettingsOpen(true);
                }}
                className="w-full py-2.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 flex items-center justify-center gap-2"
              >
                <Settings className="w-4 h-4" /> Settings & Security
              </button>
            </div>
          </div>
          <div className="flex-1 bg-black/60" onClick={() => setMobileMenuOpen(false)} />
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0 pb-28 lg:pb-6">
        {/* Top Bar */}
        <header className="sticky top-0 z-30 bg-black/90 backdrop-blur-md border-b border-zinc-800/80 px-4 sm:px-6 py-3 flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <button
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300"
            >
              <Menu className="w-4 h-4" />
            </button>
            <div>
              <h1 className="text-sm sm:text-base font-semibold text-white">
                {NAV_ITEMS.find((n) => n.id === activeTab)?.label}
              </h1>
            </div>
          </div>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setSettingsOpen(true)}
              className="hidden md:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-200 hover:border-zinc-600"
              title="Verified session"
            >
              <User className="w-3.5 h-3.5 text-emerald-400" />
              <span className="font-semibold">{state.settings.userName}</span>
            </button>

            <button
              onClick={() => setReferOpen(true)}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 hover:text-white"
              title="Refer to a Friend"
            >
              <Share2 className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Refer</span>
            </button>

            <button
              onClick={forceSaveNow}
              title={
                storageMode === 'cloud+browser'
                  ? 'Auto-saved to Vercel Cloud & Persistent Browser storage'
                  : storageMode === 'disk+browser'
                    ? 'Auto-saved to local encrypted store & browser'
                    : 'Auto-saved to Persistent Browser IndexedDB & localStorage'
              }
              className="hidden sm:flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-emerald-500/10 border border-emerald-500/25 text-[11px] text-emerald-300 hover:bg-emerald-500/20"
            >
              {storageMode === 'disk+browser' || storageMode === 'cloud+browser' ? (
                <HardDrive className="w-3.5 h-3.5" />
              ) : (
                <CheckCircle2 className="w-3.5 h-3.5" />
              )}
              <span>
                {saveStatus === 'saving'
                  ? 'Saving...'
                  : storageMode === 'cloud+browser'
                    ? `Cloud Synced (${lastSavedAt})`
                    : storageMode === 'disk+browser'
                      ? `Saved on Disk (${lastSavedAt})`
                      : `Saved (${lastSavedAt})`}
              </span>
            </button>

            <button
              onClick={() => updateSettings({ privacyMode: !state.settings.privacyMode })}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 hover:text-white"
              title="Toggle Privacy Blur"
            >
              {state.settings.privacyMode ? (
                <EyeOff className="w-3.5 h-3.5 text-zinc-300" />
              ) : (
                <Eye className="w-3.5 h-3.5" />
              )}
              <span className="hidden sm:inline">
                {state.settings.privacyMode ? 'Hidden' : 'Privacy'}
              </span>
            </button>

            <button
              onClick={logout}
              className="flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-zinc-950 border border-zinc-800 text-xs text-zinc-300 hover:text-white"
              title="Sign Out"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>

            <button
              onClick={() => setSettingsOpen(true)}
              className="p-2 rounded-xl bg-zinc-950 border border-zinc-800 text-zinc-300 hover:text-white"
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>

            <button
              onClick={() => openQuickAdd('debit')}
              className="flex items-center gap-1 px-3 py-1.5 rounded-xl bg-zinc-200 hover:bg-white text-black font-bold text-xs"
            >
              <Plus className="w-3.5 h-3.5" /> Add
            </button>
          </div>
        </header>

        <main className="flex-1 p-4 sm:p-6 max-w-7xl w-full mx-auto">
          {activeTab === 'dashboard' && (
            <DashboardView
              onNavigate={handleNav}
              onQuickAdd={openQuickAdd}
              onEditTx={openEditTx}
            />
          )}
          {activeTab === 'analytics' && <AnalyticsView />}
          {activeTab === 'cdb' && (
            <CreditDebitBalanceView onQuickAdd={openQuickAdd} onEditTx={openEditTx} />
          )}
          {activeTab === 'accounts' && <AccountsView onQuickAdd={openQuickAdd} />}
          {activeTab === 'transactions' && (
            <TransactionsView onQuickAdd={openQuickAdd} onEditTx={openEditTx} />
          )}
          {activeTab === 'spreadsheet' && <SpreadsheetView />}
          {activeTab === 'budgets' && <BudgetsView />}
          {activeTab === 'recurring' && <RecurringView />}
          {activeTab === 'forecasting' && <ForecastingView />}
          {activeTab === 'cfo' && <AiCfoView onOpenSettings={() => setSettingsOpen(true)} />}
          {activeTab === 'scanner' && <BillScannerView onSaved={() => handleNav('transactions')} />}
          {activeTab === 'goals' && <GoalsAndIousView />}
          {activeTab === 'wishlist' && <WishlistView />}
        </main>
      </div>

      {/* Mobile Bottom Navigation */}
      <nav className="lg:hidden fixed bottom-0 inset-x-0 z-40 bg-black/95 backdrop-blur-md border-t border-zinc-800 grid grid-cols-5 px-1 pt-1.5 pb-[max(0.375rem,env(safe-area-inset-bottom))]">
        {(
          [
            { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
            { id: 'analytics', label: 'Charts', icon: BarChart3 },
            { id: 'transactions', label: 'History', icon: ListOrdered },
            { id: 'scanner', label: 'Scan', icon: Camera },
            { id: 'cfo', label: 'AI CFO', icon: Bot },
          ] as const
        ).map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => handleNav(item.id)}
              className={`flex flex-col items-center justify-center py-1 rounded-xl text-[10px] font-medium ${
                active ? 'text-white font-semibold' : 'text-zinc-500'
              }`}
            >
              <Icon className="w-4 h-4 mb-0.5" />
              {item.label}
            </button>
          );
        })}
      </nav>

      {/* Floating Realtime AI Chatbot available on every screen */}
      <RealtimeAiChatbot onOpenSettings={() => setSettingsOpen(true)} />

      <TransactionModal
        key={`${txModalOpen}-${editingTx?.id || 'new'}-${txInitialType}-${txInitialAccountId || 'default'}`}
        isOpen={txModalOpen}
        onClose={() => setTxModalOpen(false)}
        initialType={txInitialType}
        initialAccountId={txInitialAccountId}
        editingTx={editingTx}
      />

      <SettingsModal isOpen={settingsOpen} onClose={() => setSettingsOpen(false)} />

      <ReferFriendModal isOpen={referOpen} onClose={() => setReferOpen(false)} />
    </div>
  );
}

export default function App() {
  return (
    <FinanceProvider>
      <AppShell />
    </FinanceProvider>
  );
}
