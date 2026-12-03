'use client';

import React, { useState } from 'react';
import { Check, Loader2, Plus, RefreshCw, Trash2 } from 'lucide-react';
import { formatTripoliDateTime } from '@/lib/format';
import type { ExchangeRates, PaymentAccount, PlatformWallet, WalletControlSettings } from '@/lib/types';

export function AdminRatesTab({
  rates: initialRates,
  walletSettings: initialWalletSettings,
  onReload,
}: {
  rates: ExchangeRates;
  walletSettings?: WalletControlSettings | null;
  onReload: () => void;
}) {
  const [msg, setMsg] = useState('');
  const syncKey = `${initialRates.last_fetched_at}-${initialRates.source}-${initialRates.buy_rate}-${initialRates.sell_rate}-${initialRates.buy_enabled}-${initialRates.sell_enabled}-${initialRates.min_order_usdt}-${initialRates.max_order_usdt}-${initialRates.unverified_daily_limit_usdt}-${initialRates.verified_daily_limit_usdt}-${initialWalletSettings?.updated_at || ''}`;

  return (
    <RatesEditorBody
      key={syncKey}
      initialRates={initialRates}
      initialWalletSettings={initialWalletSettings}
      msg={msg}
      setMsg={setMsg}
      onReload={onReload}
    />
  );
}

function RatesEditorBody({
  initialRates,
  initialWalletSettings,
  msg,
  setMsg,
  onReload,
}: {
  initialRates: ExchangeRates;
  initialWalletSettings?: WalletControlSettings | null;
  msg: string;
  setMsg: (val: string) => void;
  onReload: () => void;
}) {
  const [rates, setRates] = useState(initialRates);
  const [walletSettings, setWalletSettings] = useState<WalletControlSettings>(
    initialWalletSettings || {
      wallet_topup_enabled: true,
      wallet_buy_only: true,
      min_topup_lyd: 50,
      max_topup_lyd: 50000,
      updated_at: new Date().toISOString(),
    }
  );
  const [notifyUsers, setNotifyUsers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [savingWallet, setSavingWallet] = useState(false);

  const saveRates = async (syncNow = false) => {
    setSaving(true);
    setMsg('');
    try {
      const res = await fetch('/api/admin/rates', {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(
          syncNow
            ? { syncNow: true, notifyUsers }
            : {
                source: rates.source,
                base_usd_lyd: Number(rates.base_usd_lyd),
                buy_margin: Number(rates.buy_margin),
                sell_margin: Number(rates.sell_margin),
                buy_rate: Number(rates.buy_rate),
                sell_rate: Number(rates.sell_rate),
                auto_update_enabled: rates.auto_update_enabled,
                buy_enabled: rates.buy_enabled,
                sell_enabled: rates.sell_enabled,
                min_order_usdt: Number(rates.min_order_usdt),
                max_order_usdt: Number(rates.max_order_usdt),
                unverified_daily_limit_usdt: Number(rates.unverified_daily_limit_usdt),
                verified_daily_limit_usdt: Number(rates.verified_daily_limit_usdt),
                notifyUsers,
              }
        ),
      });
      const data = (await res.json()) as { rates?: ExchangeRates; error?: string };
      if (res.ok && data.rates) {
        setRates(data.rates);
        setMsg(syncNow ? 'تمت المزامنة مع Prices.ly وتحديث الأسعار.' : 'تم حفظ إعدادات التسعير والحدود اليومية بنجاح.');
        onReload();
      } else {
        setMsg(data.error || 'تعذر حفظ التسعير');
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="tl-glass-card rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/10 pb-3">
        <div>
          <h2 className="text-base font-extrabold text-white">إدارة التسعير ومصدر Prices.ly</h2>
          <p className="text-xs text-slate-400">
            آخر تحديث: {formatTripoliDateTime(rates.last_fetched_at)}
          </p>
        </div>
        <button
          type="button"
          onClick={() => saveRates(true)}
          disabled={saving}
          className="px-4 py-2 rounded-xl bg-sky-500 text-white font-bold text-xs inline-flex items-center gap-2"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${saving ? 'animate-spin' : ''}`} />
          <span>مزامنة فورية مع Prices.ly</span>
        </button>
      </div>

      {msg && <p className="text-xs text-[#10F5A6] font-semibold">{msg}</p>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
        <div>
          <label className="block text-slate-300 mb-1">مصدر التسعير</label>
          <select
            value={rates.source}
            onChange={(e) => setRates({ ...rates, source: e.target.value as 'prices_ly' | 'manual' })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white"
          >
            <option value="prices_ly">Prices.ly + هامش المنصة</option>
            <option value="manual">تحديد يدوي مباشر</option>
          </select>
        </div>
        <div>
          <label className="block text-slate-300 mb-1">السعر الأساسي (USD/LYD)</label>
          <input
            type="number"
            step="0.001"
            dir="ltr"
            value={rates.base_usd_lyd}
            onChange={(e) => setRates({ ...rates, base_usd_lyd: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums"
          />
        </div>
        <div className="flex items-end gap-2">
          <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#071124] border border-white/15 w-full cursor-pointer">
            <input
              type="checkbox"
              checked={rates.auto_update_enabled}
              onChange={(e) => setRates({ ...rates, auto_update_enabled: e.target.checked })}
              className="accent-[#10F5A6]"
            />
            <span className="text-white">تفعيل التحديث التلقائي</span>
          </label>
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-slate-300 mb-1">هامش الشراء (+)</label>
          <input
            type="number"
            step="0.001"
            dir="ltr"
            value={rates.buy_margin}
            onChange={(e) => setRates({ ...rates, buy_margin: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-[#10F5A6] tabular-nums"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">هامش البيع (-)</label>
          <input
            type="number"
            step="0.001"
            dir="ltr"
            value={rates.sell_margin}
            onChange={(e) => setRates({ ...rates, sell_margin: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-sky-300 tabular-nums"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">سعر الشراء النهائي</label>
          <input
            type="number"
            step="0.001"
            dir="ltr"
            disabled={rates.source !== 'manual'}
            value={rates.source === 'manual' ? rates.buy_rate : (Number(rates.base_usd_lyd) + Number(rates.buy_margin)).toFixed(3)}
            onChange={(e) => setRates({ ...rates, buy_rate: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums disabled:opacity-70"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">سعر البيع النهائي</label>
          <input
            type="number"
            step="0.001"
            dir="ltr"
            disabled={rates.source !== 'manual'}
            value={rates.source === 'manual' ? rates.sell_rate : (Number(rates.base_usd_lyd) + Number(rates.sell_margin)).toFixed(3)}
            onChange={(e) => setRates({ ...rates, sell_rate: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums disabled:opacity-70"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
        <div>
          <label className="block text-slate-300 mb-1">أقل مبلغ للطلب (USDT)</label>
          <input
            type="number"
            dir="ltr"
            value={rates.min_order_usdt}
            onChange={(e) => setRates({ ...rates, min_order_usdt: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">أعلى مبلغ للطلب (USDT)</label>
          <input
            type="number"
            dir="ltr"
            value={rates.max_order_usdt}
            onChange={(e) => setRates({ ...rates, max_order_usdt: Number(e.target.value) })}
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">الحد اليومي لغير الموثق (USDT)</label>
          <input
            type="number"
            min={1}
            dir="ltr"
            value={rates.unverified_daily_limit_usdt ?? 100}
            onChange={(e) =>
              setRates({ ...rates, unverified_daily_limit_usdt: Number(e.target.value) })
            }
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-amber-300 tabular-nums"
          />
        </div>
        <div>
          <label className="block text-slate-300 mb-1">الحد اليومي للموثق (USDT)</label>
          <input
            type="number"
            min={1}
            dir="ltr"
            value={rates.verified_daily_limit_usdt ?? 1000}
            onChange={(e) =>
              setRates({ ...rates, verified_daily_limit_usdt: Number(e.target.value) })
            }
            className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-[#10F5A6] tabular-nums"
          />
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 text-xs">
        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#071124] border border-white/15 cursor-pointer">
          <input
            type="checkbox"
            checked={rates.buy_enabled}
            onChange={(e) => setRates({ ...rates, buy_enabled: e.target.checked })}
            className="accent-[#10F5A6]"
          />
          <span className="text-white">تفعيل الشراء</span>
        </label>
        <label className="flex items-center gap-2 p-2.5 rounded-xl bg-[#071124] border border-white/15 cursor-pointer">
          <input
            type="checkbox"
            checked={rates.sell_enabled}
            onChange={(e) => setRates({ ...rates, sell_enabled: e.target.checked })}
            className="accent-sky-500"
          />
          <span className="text-white">تفعيل البيع</span>
        </label>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-white/10">
        <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
          <input
            type="checkbox"
            checked={notifyUsers}
            onChange={(e) => setNotifyUsers(e.target.checked)}
            className="accent-[#10F5A6]"
          />
          <span>إرسال إشعار فوري للمستخدمين بتحديث السعر</span>
        </label>

        <button
          type="button"
          onClick={() => saveRates(false)}
          disabled={saving}
          className="px-6 py-2.5 rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer"
        >
          {saving && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>حفظ إعدادات التسعير</span>
        </button>
      </div>

      {/* Wallet & Top-Up Controls Section */}
      <div className="pt-4 mt-2 border-t border-white/15 space-y-4">
        <div>
          <h3 className="text-sm font-extrabold text-white">إعدادات المحفظة وآلية الشراء</h3>
          <p className="text-[11px] text-slate-400 mt-0.5">
            التحكم الكامل في شحن المحافظ بالدينار الليبي وإلزامية الشراء عبر رصيد المحفظة
          </p>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#071124] border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={walletSettings.wallet_topup_enabled}
              onChange={(e) =>
                setWalletSettings({ ...walletSettings, wallet_topup_enabled: e.target.checked })
              }
              className="accent-[#10F5A6]"
            />
            <div>
              <span className="text-white font-bold block">تفعيل استقبال طلبات شحن المحفظة</span>
              <span className="text-[11px] text-slate-400">السماح للعملاء بإرسال إيصالات شحن LYD</span>
            </div>
          </label>

          <label className="flex items-center gap-2.5 p-3 rounded-xl bg-[#071124] border border-white/15 cursor-pointer">
            <input
              type="checkbox"
              checked={walletSettings.wallet_buy_only}
              onChange={(e) =>
                setWalletSettings({ ...walletSettings, wallet_buy_only: e.target.checked })
              }
              className="accent-sky-400"
            />
            <div>
              <span className="text-white font-bold block">الشراء حصرياً من رصيد المحفظة</span>
              <span className="text-[11px] text-slate-400">
                عند التفعيل، يشتري العميل من رصيده المشحون بدون رفع إيصال عند الشراء
              </span>
            </div>
          </label>
        </div>

        <div className="grid grid-cols-2 gap-3 text-xs">
          <div>
            <label className="block text-slate-300 mb-1">أقل مبلغ لشحن المحفظة (د.ل)</label>
            <input
              type="number"
              min={1}
              dir="ltr"
              value={walletSettings.min_topup_lyd}
              onChange={(e) =>
                setWalletSettings({ ...walletSettings, min_topup_lyd: Number(e.target.value) })
              }
              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums"
            />
          </div>
          <div>
            <label className="block text-slate-300 mb-1">أعلى مبلغ لشحن المحفظة (د.ل)</label>
            <input
              type="number"
              min={10}
              dir="ltr"
              value={walletSettings.max_topup_lyd}
              onChange={(e) =>
                setWalletSettings({ ...walletSettings, max_topup_lyd: Number(e.target.value) })
              }
              className="w-full rounded-xl bg-[#071124] border border-white/15 px-3 py-2.5 text-white tabular-nums"
            />
          </div>
        </div>

        <div className="flex justify-end">
          <button
            type="button"
            disabled={savingWallet}
            onClick={async () => {
              setSavingWallet(true);
              setMsg('');
              try {
                const res = await fetch('/api/admin/wallet', {
                  method: 'PATCH',
                  headers: { 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    wallet_topup_enabled: walletSettings.wallet_topup_enabled,
                    wallet_buy_only: walletSettings.wallet_buy_only,
                    min_topup_lyd: Number(walletSettings.min_topup_lyd),
                    max_topup_lyd: Number(walletSettings.max_topup_lyd),
                  }),
                });
                const data = (await res.json()) as {
                  settings?: WalletControlSettings;
                  error?: string;
                };
                if (res.ok && data.settings) {
                  setWalletSettings(data.settings);
                  setMsg('تم حفظ إعدادات المحفظة والشحن بنجاح.');
                  onReload();
                } else {
                  setMsg(data.error || 'تعذر حفظ إعدادات المحفظة');
                }
              } finally {
                setSavingWallet(false);
              }
            }}
            className="px-6 py-2.5 rounded-xl bg-sky-500 hover:bg-sky-400 text-white font-extrabold text-xs inline-flex items-center gap-2 cursor-pointer"
          >
            {savingWallet && <Loader2 className="w-4 h-4 animate-spin" />}
            <span>حفظ إعدادات المحفظة والشحن</span>
          </button>
        </div>
      </div>
    </div>
  );
}

export function AdminPaymentsWalletsTab({
  accounts,
  wallets,
  onReload,
}: {
  accounts: PaymentAccount[];
  wallets: PlatformWallet[];
  onReload: () => void;
}) {
  const [newAccount, setNewAccount] = useState({
    method: 'lypay' as PaymentAccount['method'],
    bank_name: '',
    account_holder: '',
    account_number: '',
    iban: '',
    phone_or_id: '',
    instructions: '',
    is_active: true,
  });

  const [newWallet, setNewWallet] = useState({
    label: '',
    address: '',
    is_active: true,
  });

  const [busy, setBusy] = useState(false);
  const [confirmDeleteAccountId, setConfirmDeleteAccountId] = useState<string | null>(null);
  const [deletingAccountId, setDeletingAccountId] = useState<string | null>(null);
  const [confirmDeleteWalletId, setConfirmDeleteWalletId] = useState<string | null>(null);
  const [deletingWalletId, setDeletingWalletId] = useState<string | null>(null);
  const [msg, setMsg] = useState('');
  const [err, setErr] = useState('');

  const addAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await fetch('/api/admin/payment-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newAccount),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(data.error || 'تعذر إضافة وسيلة الدفع');
        return;
      }
      setNewAccount({
        method: 'lypay',
        bank_name: '',
        account_holder: '',
        account_number: '',
        iban: '',
        phone_or_id: '',
        instructions: '',
        is_active: true,
      });
      setMsg('تمت إضافة وسيلة الدفع بنجاح');
      onReload();
    } catch {
      setErr('حدث خطأ في الاتصال بالخادم');
    } finally {
      setBusy(false);
    }
  };

  const toggleAccount = async (acc: PaymentAccount) => {
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/admin/payment-accounts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...acc, is_active: !acc.is_active }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(data.error || 'تعذر تحديث حالة الحساب');
        return;
      }
      onReload();
    } catch {
      setErr('حدث خطأ في الاتصال بالخادم');
    }
  };

  const deleteAccount = async (id: string) => {
    setErr('');
    setMsg('');
    setDeletingAccountId(id);
    try {
      const res = await fetch(`/api/admin/payment-accounts?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErr(data.error || 'تعذر حذف الحساب المصرفي');
        return;
      }
      setConfirmDeleteAccountId(null);
      setMsg('تم حذف وسيلة الدفع بنجاح.');
      onReload();
    } catch {
      setErr('حدث خطأ أثناء حذف الحساب المصرفي');
    } finally {
      setDeletingAccountId(null);
    }
  };

  const addWallet = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setMsg('');
    setErr('');
    try {
      const res = await fetch('/api/admin/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(newWallet),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(data.error || 'تعذر إضافة المحفظة');
        return;
      }
      setNewWallet({ label: '', address: '', is_active: true });
      setMsg('تمت إضافة محفظة TRON وتوليد رمز QR بنجاح');
      onReload();
    } catch {
      setErr('حدث خطأ في الاتصال بالخادم');
    } finally {
      setBusy(false);
    }
  };

  const activateWallet = async (w: PlatformWallet) => {
    setErr('');
    setMsg('');
    try {
      const res = await fetch('/api/admin/wallets', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...w, is_active: true }),
      });
      const data = (await res.json().catch(() => ({}))) as { error?: string };
      if (!res.ok) {
        setErr(data.error || 'تعذر تفعيل المحفظة');
        return;
      }
      setMsg(`تم تعيين "${w.label}" كمحفظة الاستقبال النشطة.`);
      onReload();
    } catch {
      setErr('حدث خطأ في الاتصال بالخادم');
    }
  };

  const deleteWallet = async (id: string) => {
    setErr('');
    setMsg('');
    setDeletingWalletId(id);
    try {
      const res = await fetch(`/api/admin/wallets?id=${encodeURIComponent(id)}`, {
        method: 'DELETE',
      });
      const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (!res.ok || !data.ok) {
        setErr(data.error || 'تعذر حذف المحفظة');
        return;
      }
      setConfirmDeleteWalletId(null);
      setMsg('تم حذف محفظة الاستقبال بنجاح.');
      onReload();
    } catch {
      setErr('حدث خطأ أثناء حذف المحفظة');
    } finally {
      setDeletingWalletId(null);
    }
  };

  return (
    <div className="space-y-5">
      {msg && (
        <div className="rounded-xl bg-emerald-500/15 border border-[#10F5A6]/35 px-4 py-2.5 text-xs text-[#10F5A6] font-bold">
          {msg}
        </div>
      )}
      {err && (
        <div className="rounded-xl bg-rose-500/15 border border-rose-400/35 px-4 py-2.5 text-xs text-rose-200 font-bold">
          {err}
        </div>
      )}

      {/* Payment Accounts Section */}
      <div className="tl-glass-card rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-extrabold text-white">وسائل الدفع والحسابات المصرفية (LYPay / OnePay)</h2>
        {accounts.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">لا توجد حسابات دفع مضافة حالياً.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {accounts.map((acc) => (
              <div key={acc.id} className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 text-xs space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-white">{acc.bank_name}</span>
                  <span className="text-[11px] font-mono text-[#10F5A6]">{acc.method.toUpperCase()}</span>
                </div>
                <p className="text-slate-300">المستفيد: {acc.account_holder}</p>
                <p className="text-slate-300 font-mono">الحساب: {acc.account_number}</p>
                {acc.phone_or_id && <p className="text-slate-400 font-mono">ID/الهاتف: {acc.phone_or_id}</p>}
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                  <button
                    type="button"
                    onClick={() => toggleAccount(acc)}
                    className={`px-2.5 py-1 rounded-lg font-bold ${
                      acc.is_active ? 'bg-emerald-500/20 text-[#10F5A6]' : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {acc.is_active ? 'نشط' : 'معطل'}
                  </button>

                  {confirmDeleteAccountId === acc.id ? (
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        disabled={deletingAccountId === acc.id}
                        onClick={() => deleteAccount(acc.id)}
                        className="px-2.5 py-1 rounded-lg bg-rose-500 text-white font-bold inline-flex items-center gap-1 disabled:opacity-60"
                      >
                        {deletingAccountId === acc.id && <Loader2 className="w-3 h-3 animate-spin" />}
                        <span>تأكيد الحذف</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmDeleteAccountId(null)}
                        className="px-2 py-1 rounded-lg bg-white/10 text-slate-300"
                      >
                        إلغاء
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      onClick={() => {
                        setConfirmDeleteAccountId(acc.id);
                        setErr('');
                      }}
                      className="text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-rose-500/10 transition"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                      <span>حذف</span>
                    </button>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={addAccount} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-white/10 text-xs">
          <select
            value={newAccount.method}
            onChange={(e) => setNewAccount({ ...newAccount, method: e.target.value as PaymentAccount['method'] })}
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          >
            <option value="lypay">LYPay</option>
            <option value="onepay">OnePay</option>
            <option value="bank_transfer">تحويل مصرفي</option>
          </select>
          <input
            type="text"
            required
            value={newAccount.bank_name}
            onChange={(e) => setNewAccount({ ...newAccount, bank_name: e.target.value })}
            placeholder="اسم المصرف / الخدمة"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          />
          <input
            type="text"
            required
            value={newAccount.account_holder}
            onChange={(e) => setNewAccount({ ...newAccount, account_holder: e.target.value })}
            placeholder="اسم المستفيد"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          />
          <input
            type="text"
            required
            dir="ltr"
            value={newAccount.account_number}
            onChange={(e) => setNewAccount({ ...newAccount, account_number: e.target.value })}
            placeholder="رقم الحساب"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white font-mono"
          />
          <input
            type="text"
            dir="ltr"
            value={newAccount.phone_or_id}
            onChange={(e) => setNewAccount({ ...newAccount, phone_or_id: e.target.value })}
            placeholder="معرف LYPay/OnePay"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-[#10F5A6] text-slate-950 font-extrabold px-4 py-2 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة حساب</span>
          </button>
        </form>
      </div>

      {/* Platform TRON Wallets Section */}
      <div className="tl-glass-card rounded-2xl p-5 space-y-4">
        <h2 className="text-base font-extrabold text-white">محافظ المنصة (TRON TRC20 + QR Code)</h2>
        {wallets.length === 0 ? (
          <p className="text-xs text-slate-400 py-4 text-center">لا توجد محافظ مضافة حالياً.</p>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {wallets.map((w) => (
              <div key={w.id} className="rounded-2xl bg-[#071124] border border-white/10 p-3.5 text-xs flex items-center gap-3">
                {w.qr_code_url && (
                  <img src={w.qr_code_url} alt={w.label} className="w-16 h-16 rounded-xl bg-white p-1 shrink-0" referrerPolicy="no-referrer" />
                )}
                <div className="min-w-0 flex-1 space-y-1">
                  <div className="font-bold text-white flex items-center justify-between gap-2">
                    <span className="truncate">{w.label}</span>
                    <span className="text-[#10F5A6]">TRC20</span>
                  </div>
                  <p dir="ltr" className="font-mono text-[11px] text-slate-300 break-all">
                    {w.address}
                  </p>
                  <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => activateWallet(w)}
                      className={`px-2.5 py-1 rounded-lg font-bold inline-flex items-center gap-1 ${
                        w.is_active ? 'bg-emerald-500/20 text-[#10F5A6]' : 'bg-slate-800 text-slate-300'
                      }`}
                    >
                      {w.is_active && <Check className="w-3 h-3" />}
                      <span>{w.is_active ? 'المحفظة النشطة' : 'تعيين كنشطة'}</span>
                    </button>

                    {confirmDeleteWalletId === w.id ? (
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          disabled={deletingWalletId === w.id}
                          onClick={() => deleteWallet(w.id)}
                          className="px-2.5 py-1 rounded-lg bg-rose-500 text-white font-bold inline-flex items-center gap-1 disabled:opacity-60"
                        >
                          {deletingWalletId === w.id && <Loader2 className="w-3 h-3 animate-spin" />}
                          <span>تأكيد الحذف</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => setConfirmDeleteWalletId(null)}
                          className="px-2 py-1 rounded-lg bg-white/10 text-slate-300"
                        >
                          إلغاء
                        </button>
                      </div>
                    ) : (
                      <button
                        type="button"
                        onClick={() => {
                          setConfirmDeleteWalletId(w.id);
                          setErr('');
                        }}
                        className="text-rose-400 hover:text-rose-300 inline-flex items-center gap-1 px-2 py-1 rounded-lg hover:bg-rose-500/10 transition"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>حذف</span>
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        <form onSubmit={addWallet} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-3 border-t border-white/10 text-xs">
          <input
            type="text"
            required
            value={newWallet.label}
            onChange={(e) => setNewWallet({ ...newWallet, label: e.target.value })}
            placeholder="اسم المحفظة (مثال: محفظة الاستقبال 2)"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white"
          />
          <input
            type="text"
            required
            dir="ltr"
            value={newWallet.address}
            onChange={(e) => setNewWallet({ ...newWallet, address: e.target.value })}
            placeholder="T... (TRON TRC20 Address)"
            className="rounded-xl bg-[#071124] border border-white/15 px-3 py-2 text-white font-mono"
          />
          <button
            type="submit"
            disabled={busy}
            className="rounded-xl bg-sky-500 text-white font-extrabold px-4 py-2 inline-flex items-center justify-center gap-1.5"
          >
            <Plus className="w-4 h-4" />
            <span>إضافة محفظة TRON</span>
          </button>
        </form>
      </div>
    </div>
  );
}
