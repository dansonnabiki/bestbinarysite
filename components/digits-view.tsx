'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { Ban, Radio, Sparkles } from 'lucide-react';
import { toast } from 'sonner';
import { Localize } from '@deriv-com/translations';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Footer, FooterBar } from '@/components/custom/footer';
import { Header } from '@/components/custom/header';
import { LoginPromptDialog } from '@/components/custom/login-prompt-dialog';
import { PinnedBuyBar } from '@/components/custom/pinned-buy-bar';
import { Skeleton } from '@/components/ui/skeleton';
import { useIsMobile } from '@/hooks/use-is-mobile';
import { useAppTranslations } from '@/components/custom/i18n-provider';
import { formatAmount } from '@/lib/locale-format';
import { ConfigurableDigitsControls, ConfigurableBuyButton } from './configurable-digits-controls';
import { SymbolSelector } from '@/components/custom/symbol-selector';
import { ThemeToggle } from '@/components/custom/theme-toggle';
import { CurrentTickDisplay } from './current-tick-display';
import type {
  AuthState,
  DerivAccount,
  ActiveSymbol,
  Tick,
  ProposalInfo,
  DurationLimits,
  BuyResult,
} from '@deriv/core';
import type { ContractMode, TradeType, DigitStats } from '../lib/types';
import { ALL_CONTROL_KEYS } from '../lib/app-config';
import type { ControlKey, DigitsAppConfig } from '../lib/app-config';

/**
 * Desktop no-code column split. Digits has no chart, so the market-data blocks
 * (symbol, tick, digit stats) stand in for it on the left, mirroring the
 * chart-left / controls-right desktop layout of rise-fall and accumulators —
 * and the 3-column desktop the standard Digits layout has always had. The
 * blocks keep their configured relative order inside each column; the
 * drag-to-reorder editor is phone-framed, so the single mobile column stays
 * the source of truth and desktop is a grouped projection of it.
 */
const MARKET_COLUMN_KEYS: ControlKey[] = ['symbol', 'tick', 'digitStats'];
const CONTROLS_COLUMN_KEYS: ControlKey[] = ALL_CONTROL_KEYS.filter(
  (key) => !MARKET_COLUMN_KEYS.includes(key)
);

function getDigitTradeTypeOptions(
  localize: (text: string) => string
): { value: TradeType; label: string }[] {
  return [
    { value: 'matches-differs', label: localize('Matches/Differs') },
    { value: 'over-under', label: localize('Over/Under') },
    { value: 'even-odd', label: localize('Even/Odd') },
  ];
}

// Edit-mode stand-in for the login prompt's auth handlers — same rule as the
// header: no OAuth navigation out of the editor.
const noopAsyncAuth = async () => {};

export interface DigitsViewProps {
  // Auth
  authState: AuthState;
  accounts: DerivAccount[];
  activeAccount: DerivAccount | null;
  onLogin: () => Promise<void>;
  onSignUp: () => Promise<void>;
  onLogout: () => void;
  onSwitchAccount: (accountId: string) => Promise<void>;

  // Connection / loading
  isConnected: boolean;
  isLoading: boolean;
  error: string | null;

  // Market data
  symbols: ActiveSymbol[];
  activeSymbol: ActiveSymbol | null;
  selectSymbol: (symbol: string) => void;
  currentTick: Tick | null;
  prices: number[];
  lastDigit: number | null;
  digitStats: DigitStats;
  pipSize: number;

  // Trade controls
  tradeType: TradeType;
  setTradeType: (type: TradeType) => void;
  contractMode: ContractMode;
  setContractMode: (mode: ContractMode) => void;
  selectedDigit: number;
  setSelectedDigit: (digit: number) => void;
  stake: string;
  setStake: (value: string) => void;
  duration: number;
  setDuration: (value: number) => void;
  durationLimits: DurationLimits;
  proposal: ProposalInfo | null;
  isProposalLoading: boolean;
  buyContract: () => Promise<void>;
  isBuying: boolean;
  buyResult: BuyResult | null;
  buyError: string | null;
  clearBuyResult: () => void;
  // Branding (used by preview route; no-op in the real app)
  logoSrc?: string;
  appName?: string;
  showAppName?: boolean;

  /**
   * No-code config. When provided, the controls render in configurable
   * styles/order (ConfigurableDigitsControls). When omitted, the standard
   * DigitsView layout renders unchanged.
   */
  appConfig?: DigitsAppConfig;
  /** Edit mode — components become selectable (click opens their accordion). */
  editMode?: boolean;
  /** Called when an editable component is clicked (e.g. "stake"). */
  onSelect?: (key: string) => void;
  /** Currently selected component (highlighted). */
  selectedKey?: string | null;
  /** Rearrange mode — drag blocks in the phone to reorder the layout. */
  rearrangeMode?: boolean;
  /** Called with the new block order after a drag-drop reorder. */
  onReorder?: (order: DigitsAppConfig['order']) => void;
}

type DashboardProps = Pick<
  DigitsViewProps,
  | 'symbols'
  | 'activeSymbol'
  | 'selectSymbol'
  | 'currentTick'
  | 'prices'
  | 'lastDigit'
  | 'digitStats'
  | 'pipSize'
  | 'tradeType'
  | 'setTradeType'
  | 'contractMode'
  | 'setContractMode'
  | 'selectedDigit'
  | 'setSelectedDigit'
  | 'stake'
  | 'setStake'
  | 'duration'
  | 'setDuration'
  | 'durationLimits'
  | 'proposal'
  | 'isProposalLoading'
  | 'isConnected'
  | 'isLoading'
  | 'isBuying'
> & { onBuy: () => Promise<void> };

function TickLineChart({ prices }: { prices: number[] }) {
  const points = useMemo(() => {
    const values = prices.slice(-48).filter(Number.isFinite);
    if (values.length < 2) return '';
    const min = Math.min(...values);
    const range = Math.max(...values) - min || 1;
    return values
      .map((value, index) => {
        const x = (index / (values.length - 1)) * 100;
        const y = 88 - ((value - min) / range) * 76;
        return `${x},${y}`;
      })
      .join(' ');
  }, [prices]);

  return (
    <svg className="h-32 w-full overflow-visible sm:h-40" viewBox="0 0 100 100" preserveAspectRatio="none" role="img" aria-label="Live tick price chart">
      <defs>
        <linearGradient id="tick-chart-fill" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0%" stopColor="#34d399" stopOpacity=".25" />
          <stop offset="100%" stopColor="#34d399" stopOpacity="0" />
        </linearGradient>
      </defs>
      {[25, 50, 75].map((y) => (
        <line key={y} x1="0" x2="100" y1={y} y2={y} stroke="rgba(148,163,184,.14)" strokeDasharray="2 3" />
      ))}
      {points && (
        <>
          <polygon points={`0,100 ${points} 100,100`} fill="url(#tick-chart-fill)" />
          <polyline points={points} fill="none" stroke="#34d399" strokeWidth="1.6" vectorEffect="non-scaling-stroke" />
        </>
      )}
    </svg>
  );
}

function StandardDigitsDashboard(props: DashboardProps) {
  const {
    symbols, activeSymbol, selectSymbol, currentTick, prices, lastDigit, digitStats,
    pipSize, tradeType, setTradeType, contractMode, setContractMode, selectedDigit,
    setSelectedDigit, stake, setStake, duration, setDuration, durationLimits,
    proposal, isProposalLoading, isConnected, isLoading, isBuying, onBuy,
  } = props;
  const { localize, locale } = useAppTranslations();
  const [autoMode, setAutoMode] = useState(false);
  const [aiScanner, setAiScanner] = useState(false);
  const [targetProfit, setTargetProfit] = useState('100');
  const [targetLoss, setTargetLoss] = useState('50');
  const [lossMultiple, setLossMultiple] = useState('2');
  const contractOptions: Record<TradeType, { value: ContractMode; label: string }[]> = {
    'matches-differs': [
      { value: 'DIGITMATCH', label: localize('Matches') },
      { value: 'DIGITDIFF', label: localize('Differs') },
    ],
    'even-odd': [
      { value: 'DIGITEVEN', label: localize('Even') },
      { value: 'DIGITODD', label: localize('Odd') },
    ],
    'over-under': [
      { value: 'DIGITOVER', label: localize('Over') },
      { value: 'DIGITUNDER', label: localize('Under') },
    ],
  };
  const isMatchingMode = contractMode === 'DIGITMATCH' || contractMode === 'DIGITDIFF';
  const isOverUnder = contractMode === 'DIGITOVER' || contractMode === 'DIGITUNDER';
  const evenOddMode = tradeType === 'even-odd' && (contractMode === 'DIGITEVEN' || contractMode === 'DIGITODD');
  const quickStake = (increment: number) => {
    const next = (Number(stake) || 0) + increment;
    setStake(Number.isInteger(next) ? String(next) : next.toFixed(2));
  };
  const chooseEvenOdd = (mode: 'DIGITEVEN' | 'DIGITODD') => {
    if (!evenOddMode || contractMode !== mode) {
      setTradeType('even-odd');
      setContractMode(mode);
      return;
    }
    void onBuy();
  };

  if (isLoading) {
    return <div className="mx-auto w-full max-w-6xl space-y-4 px-4 py-6"><Skeleton className="h-12 w-full rounded-xl" /><Skeleton className="h-64 w-full rounded-xl" /><Skeleton className="h-80 w-full rounded-xl" /></div>;
  }

  return (
    <div className="dark min-h-[calc(100dvh-64px)] bg-[#080c12] pb-28 text-slate-100">
      <div className="mx-auto w-full max-w-6xl space-y-4 px-3 py-4 sm:px-6 sm:py-6">
        <div className="flex items-center gap-2 overflow-x-auto rounded-xl border border-white/[0.08] bg-[#101721] p-1.5">
          {getDigitTradeTypeOptions(localize).map((option) => (
            <button key={option.value} onClick={() => setTradeType(option.value)} className={`shrink-0 rounded-lg px-4 py-2 text-sm font-semibold transition-colors ${tradeType === option.value ? 'bg-emerald-400 text-slate-950' : 'text-slate-400 hover:bg-white/[0.06] hover:text-white'}`}>
              {option.label}
            </button>
          ))}
        </div>

        <div className="grid gap-4 lg:grid-cols-[minmax(0,1.55fr)_minmax(340px,0.9fr)]">
          <section className="space-y-4">
            <Card className="overflow-hidden border-white/[0.08] bg-[#101721] text-white shadow-xl shadow-black/20">
              <CardContent className="space-y-3 p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-[220px] flex-1">
                    <p className="mb-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">Volatility index</p>
                    <SymbolSelector symbols={symbols} activeSymbol={activeSymbol} onSymbolChange={selectSymbol} />
                  </div>
                  <div className="rounded-lg border border-emerald-400/20 bg-emerald-400/[0.06] px-3 py-2 text-right">
                    <div className="flex items-center justify-end gap-1.5 text-[11px] font-medium uppercase tracking-wide text-emerald-300">
                      <Radio className="h-3 w-3" /> Live
                    </div>
                    <p className="mt-1 font-mono text-lg font-bold tabular-nums text-white">{activeSymbol?.underlying_symbol ?? '—'}</p>
                  </div>
                </div>
                <div className="flex items-end justify-between border-t border-white/[0.07] pt-3">
                  <div>
                    <p className="text-xs text-slate-500">Current price</p>
                    <CurrentTickDisplay tick={currentTick} lastDigit={lastDigit} activeSymbol={activeSymbol} pipSize={pipSize} />
                  </div>
                  <span className="pb-2 text-xs text-slate-500">{digitStats.totalTicks} ticks observed</span>
                </div>
                <TickLineChart prices={prices} />
              </CardContent>
            </Card>

            <Card className="border-white/[0.08] bg-[#101721] text-white">
              <CardContent className="p-4 sm:p-5">
                <div className="mb-4 flex items-center justify-between">
                  <div>
                    <h2 className="text-sm font-semibold">Digit frequency</h2>
                    <p className="mt-1 text-xs text-slate-500">Recent last-digit distribution</p>
                  </div>
                  <span className="text-xs text-slate-500">{digitStats.totalTicks} ticks</span>
                </div>
                <div className="grid grid-cols-5 gap-x-3 gap-y-3 sm:grid-cols-10">
                  {digitStats.percentages.map((percentage, digit) => (
                    <button key={digit} onClick={() => setSelectedDigit(digit)} className={`group flex min-w-0 flex-col gap-1.5 rounded-lg border p-2 text-left transition-colors ${selectedDigit === digit ? 'border-emerald-400/50 bg-emerald-400/[0.08]' : 'border-white/[0.06] bg-white/[0.02] hover:border-white/20'}`}>
                      <span className={`text-sm font-bold tabular-nums ${selectedDigit === digit ? 'text-emerald-300' : 'text-slate-300'}`}>{digit}</span>
                      <span className="h-1 w-full overflow-hidden rounded-full bg-white/10">
                        <span className="block h-full rounded-full bg-emerald-400" style={{ width: `${Math.min(100, percentage)}%` }} />
                      </span>
                      <span className="text-[10px] tabular-nums text-slate-500">{percentage.toFixed(1)}%</span>
                    </button>
                  ))}
                </div>
              </CardContent>
            </Card>

            <Card className="border-white/[0.08] bg-[#101721] text-white">
              <CardContent className="p-4 sm:p-5">
                <h2 className="mb-3 text-sm font-semibold">Last session</h2>
                <div className="grid grid-cols-3 gap-3">
                  <div className="rounded-lg bg-white/[0.035] p-3"><p className="text-[11px] text-slate-500">Ticks seen</p><p className="mt-1 text-lg font-bold tabular-nums">{digitStats.totalTicks}</p></div>
                  <div className="rounded-lg bg-white/[0.035] p-3"><p className="text-[11px] text-slate-500">Last digit</p><p className="mt-1 text-lg font-bold tabular-nums text-emerald-300">{lastDigit ?? '—'}</p></div>
                  <div className="rounded-lg bg-white/[0.035] p-3"><p className="text-[11px] text-slate-500">Market</p><p className="mt-1 truncate text-sm font-bold">{activeSymbol?.underlying_symbol ?? '—'}</p></div>
                </div>
              </CardContent>
            </Card>
          </section>

          <section className="space-y-4">
            <Card className="border-white/[0.08] bg-[#101721] text-white">
              <CardContent className="space-y-5 p-4 sm:p-5">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1 rounded-lg bg-white/[0.05] p-1">
                    {(['Manual', 'Auto'] as const).map((mode) => (
                      <button key={mode} onClick={() => setAutoMode(mode === 'Auto')} className={`rounded-md px-3 py-1.5 text-xs font-semibold ${autoMode === (mode === 'Auto') ? 'bg-emerald-400 text-slate-950' : 'text-slate-400'}`}>{mode}</button>
                    ))}
                  </div>
                  <button onClick={() => setAiScanner((enabled) => !enabled)} className={`flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-semibold ${aiScanner ? 'border-violet-400/40 bg-violet-400/10 text-violet-200' : 'border-white/10 text-slate-400 hover:text-white'}`} aria-pressed={aiScanner}>
                    <Sparkles className="h-3.5 w-3.5" /> AI Scanner <span className={`h-1.5 w-1.5 rounded-full ${aiScanner ? 'bg-violet-300' : 'bg-slate-600'}`} />
                  </button>
                </div>

                <div className="grid grid-cols-3 gap-2">
                  {([
                    ['Target Profit', targetProfit, setTargetProfit],
                    ['Target Loss', targetLoss, setTargetLoss],
                    ['Loss Multiple', lossMultiple, setLossMultiple],
                  ] as const).map(([label, value, setter]) => (
                    <label key={label} className="min-w-0 space-y-1.5">
                      <span className="block truncate text-[11px] text-slate-500">{label}</span>
                      <Input type="number" min="0" value={value} onChange={(event) => setter(event.target.value)} className="h-10 border-white/10 bg-[#0b1119] px-2 text-sm text-white" />
                    </label>
                  ))}
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <Label htmlFor="stake" className="text-xs font-medium text-slate-400">Stake</Label>
                    <span className="text-xs text-slate-500">USD</span>
                  </div>
                  <Input id="stake" type="number" min="0" step="0.01" value={stake} onChange={(event) => setStake(event.target.value)} className="h-11 border-white/10 bg-[#0b1119] text-lg font-semibold text-white" />
                  <div className="grid grid-cols-5 gap-2">
                    {[1, 5, 10, 25, 50].map((increment) => (
                      <button key={increment} onClick={() => quickStake(increment)} className="rounded-md border border-white/[0.08] bg-white/[0.03] py-1.5 text-xs font-medium text-slate-400 hover:border-emerald-400/30 hover:text-emerald-300">+{increment}</button>
                    ))}
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <label className="space-y-1.5"><span className="block text-[11px] text-slate-500">Contract type</span>
                    <div className="flex gap-1 rounded-lg bg-white/[0.04] p-1">
                      {contractOptions[tradeType].map((option) => (
                        <button key={option.value} onClick={() => setContractMode(option.value)} className={`flex-1 rounded-md py-2 text-xs font-semibold ${contractMode === option.value ? 'bg-white/10 text-white' : 'text-slate-500 hover:text-slate-300'}`}>{option.label}</button>
                      ))}
                    </div>
                  </label>
                  <label className="space-y-1.5"><span className="block text-[11px] text-slate-500">Duration</span>
                    <div className="flex h-10 items-center rounded-lg border border-white/10 bg-[#0b1119] px-2">
                      <Input type="number" min={durationLimits.min} max={durationLimits.max} value={duration} onChange={(event) => { const next = Number.parseInt(event.target.value, 10); if (!Number.isNaN(next)) setDuration(next); }} className="h-full border-0 bg-transparent px-1 text-sm text-white shadow-none focus-visible:ring-0" />
                      <span className="text-[10px] text-slate-500">ticks</span>
                    </div>
                  </label>
                </div>
                {(isMatchingMode || isOverUnder) && (
                  <div className="flex items-center justify-between rounded-lg border border-white/[0.07] bg-white/[0.025] px-3 py-2">
                    <span className="text-xs text-slate-400">{isMatchingMode ? 'Prediction digit' : 'Barrier digit'}</span>
                    <div className="flex items-center gap-2"><button onClick={() => setSelectedDigit(Math.max(0, selectedDigit - 1))} className="h-7 w-7 rounded-md bg-white/[0.06] text-slate-300">−</button><span className="w-5 text-center font-mono font-bold text-emerald-300">{selectedDigit}</span><button onClick={() => setSelectedDigit(Math.min(9, selectedDigit + 1))} className="h-7 w-7 rounded-md bg-white/[0.06] text-slate-300">+</button></div>
                  </div>
                )}
                <div className="flex items-center justify-between border-t border-white/[0.07] pt-3 text-sm">
                  <span className="text-slate-400">Payout</span>
                  {isProposalLoading ? <Skeleton className="h-4 w-20" /> : <span className="font-bold text-white">{proposal ? `${formatAmount(proposal.payout, locale)} USD` : '—'}</span>}
                </div>
                <Button onClick={() => void onBuy()} disabled={!isConnected || !proposal || isBuying} className="h-12 w-full bg-emerald-400 font-bold text-slate-950 hover:bg-emerald-300">
                  {isBuying ? 'Placing trade…' : proposal ? `Place trade · ${formatAmount(proposal.askPrice, locale)} USD` : 'Waiting for proposal'}
                </Button>
              </CardContent>
            </Card>
          </section>
        </div>

        <div className="fixed inset-x-0 bottom-0 z-40 border-t border-white/[0.08] bg-[#090d13]/95 p-3 pb-[calc(env(safe-area-inset-bottom)+0.75rem)] backdrop-blur-xl">
          <div className="mx-auto grid max-w-6xl grid-cols-2 gap-3">
            {([
              ['DIGITEVEN', 'Even', 'bg-emerald-400 hover:bg-emerald-300'],
              ['DIGITODD', 'Odd', 'bg-rose-500 hover:bg-rose-400'],
            ] as const).map(([mode, label, color]) => (
              <button key={mode} onClick={() => chooseEvenOdd(mode)} disabled={isBuying} className={`flex min-h-14 items-center justify-between rounded-xl px-4 text-left font-bold text-slate-950 transition-colors disabled:opacity-60 ${color}`}>
                <span>{label}{evenOddMode && contractMode === mode ? ' · Buy' : ''}</span>
                <span className="text-right text-xs font-semibold leading-tight">{proposal && evenOddMode && contractMode === mode ? `${formatAmount(proposal.payout, locale)} USD` : 'Select · Payout'}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export function DigitsView({
  authState,
  accounts,
  activeAccount,
  onLogin,
  onSignUp,
  onLogout,
  onSwitchAccount,
  isConnected,
  isLoading,
  error,
  symbols,
  activeSymbol,
  selectSymbol,
  currentTick,
  prices,
  lastDigit,
  digitStats,
  pipSize,
  tradeType,
  setTradeType,
  contractMode,
  setContractMode,
  selectedDigit,
  setSelectedDigit,
  stake,
  setStake,
  duration,
  setDuration,
  durationLimits,
  proposal,
  isProposalLoading,
  buyContract,
  isBuying,
  buyResult,
  buyError,
  clearBuyResult,
  logoSrc,
  appName,
  showAppName,
  appConfig,
  editMode,
  onSelect,
  selectedKey,
  rearrangeMode,
  onReorder,
}: DigitsViewProps) {
  const isMobile = useIsMobile();
  // Pinning is a mobile affordance: on desktop the controls card grows to fit,
  // so the Buy button is never scroll-clipped and a viewport-wide bar under a
  // 400px column would look detached.
  const pinBuy = !!appConfig?.buy?.pinned && isMobile;
  // With Buy unpinned the footer still has to sit at the end of the mobile
  // column — and a `fixed` footer makes that column reserve clearance for it.
  // That reservation was a guess (`pb-28`, 112px) for a footer that measures
  // 40px, leaving 72px of dead space under the Buy button at the bottom of the
  // scroll. Rendering it in flow, exactly as PinnedBuyBar does, ends the column
  // where the footer begins and removes the number to guess.
  //
  // Note what this does NOT depend on: `buy.pinned`. Every no-code mobile
  // render gets the in-flow band, so an existing unpinned project also moves
  // off the translucent `fixed` footer on its next redeploy. That is deliberate
  // — it is the dead-space fix — but it means the backward-compatibility rule
  // covers Buy's PLACEMENT, not the footer treatment: a pre-existing project
  // keeps Buy scrolling in the column, while its footer becomes the opaque
  // bordered band. A footer that moved after a redeploy is expected here, not a
  // regression.
  const inFlowFooter = !!appConfig && isMobile;
  const { localize, locale } = useAppTranslations();
  const [showLoginPrompt, setShowLoginPrompt] = useState(false);

  // Logged-out Buy opens the login/sign-up prompt instead of sending a buy that
  // would fail with a "Purchase Failed" toast. One gate covers every Buy
  // surface (standard, configurable, pinned). Edit mode stays inert — the
  // editor owns Buy clicks there, and its auth actions are already no-ops.
  const handleBuy = useCallback(async () => {
    if (editMode) return;
    // Mid-OAuth (the ?code= callback) the header already shows a login in
    // progress — don't stack a "please log in" prompt on top of it.
    if (authState === 'authenticating') return;
    if (authState !== 'authenticated') {
      setShowLoginPrompt(true);
      return;
    }
    await buyContract();
  }, [editMode, authState, buyContract]);

  // Purchase feedback lives here for both layouts. The configurable desktop
  // layout mounts its controls once per column, so per-instance effects would
  // otherwise fire duplicate toasts.
  const hasAppConfig = !!appConfig;
  useEffect(() => {
    if (hasAppConfig || !buyError) return;
    toast.error(localize('Purchase Failed'), { description: buyError });
    clearBuyResult();
  }, [hasAppConfig, buyError, clearBuyResult, localize]);
  useEffect(() => {
    if (hasAppConfig || !buyResult) return;
    toast.success(localize('Contract Purchased'), {
      description: localize(
        'Buy price: {{buyPrice}} USD | Payout: {{payout}} USD | Balance: {{balance}} USD',
        {
          buyPrice: formatAmount(buyResult.buyPrice, locale),
          payout: formatAmount(buyResult.payout, locale),
          balance: formatAmount(buyResult.balanceAfter, locale),
        }
      ),
    });
    clearBuyResult();
  }, [hasAppConfig, buyResult, clearBuyResult, localize, locale]);

  // In edit mode, login/sign-up/account actions are inert (no OAuth navigation
  // out of the editor) — only the theme toggle stays interactive.
  const headerEl = useMemo(() => {
    const noop = () => {};
    const noopAsync = async () => {};
    return (
      <Header
        authState={authState}
        accounts={accounts}
        activeAccount={activeAccount}
        onLogin={editMode ? noopAsync : onLogin}
        onSignUp={editMode ? noopAsync : onSignUp}
        onLogout={editMode ? noop : onLogout}
        onSwitchAccount={editMode ? noopAsync : onSwitchAccount}
        logoSrc={logoSrc}
        appName={appName}
        showAppName={showAppName}
        actions={<ThemeToggle />}
      />
    );
  }, [
    authState,
    accounts,
    activeAccount,
    editMode,
    onLogin,
    onSignUp,
    onLogout,
    onSwitchAccount,
    logoSrc,
    appName,
    showAppName,
  ]);

  if (error) {
    return (
      <main className="flex flex-col bg-background items-center justify-center px-4 min-h-dvh">
        <Card className="max-w-md w-full">
          <CardHeader>
            <CardTitle className="text-destructive">
              <Localize i18n_default_text="Connection Error" />
            </CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm text-muted-foreground">{error}</p>
          </CardContent>
        </Card>
      </main>
    );
  }

  // The configurable controls — a reorderable column. `keys` narrows the
  // instance to one desktop column; omitted, it renders every block.
  const renderConfigurable = (keys?: ControlKey[], showPositionsLink?: boolean) =>
    appConfig ? (
      <ConfigurableDigitsControls
        config={appConfig}
        keys={keys}
        showPositionsLink={showPositionsLink}
        symbols={symbols}
        activeSymbol={activeSymbol}
        selectSymbol={selectSymbol}
        currentTick={currentTick}
        lastDigit={lastDigit}
        digitStats={digitStats}
        pipSize={pipSize}
        tradeType={tradeType}
        onTradeTypeChange={setTradeType}
        contractMode={contractMode}
        onContractModeChange={setContractMode}
        selectedDigit={selectedDigit}
        onDigitSelect={setSelectedDigit}
        stake={stake}
        onStakeChange={setStake}
        duration={duration}
        onDurationChange={setDuration}
        durationLimits={durationLimits}
        proposal={proposal}
        isProposalLoading={isProposalLoading}
        onBuy={handleBuy}
        isBuying={isBuying}
        isConnected={isConnected}
        isAuthenticated={authState === 'authenticated'}
        editMode={editMode}
        onSelect={onSelect}
        selectedKey={selectedKey}
        rearrangeMode={rearrangeMode}
        onReorder={onReorder}
        pinBuy={pinBuy}
      />
    ) : null;

  return (
    <main
      className={`flex flex-col max-lg:h-dvh max-lg:overflow-y-auto lg:overflow-visible ${
        editMode ? 'bg-muted/50' : 'bg-background'
      }`}
    >
      {editMode ? (
        <div className="group/hdr sticky top-0 z-50">
          {headerEl}
          <div className="pointer-events-none absolute inset-0 z-[60] opacity-0 ring-2 ring-inset ring-muted-foreground/25 transition-opacity group-hover/hdr:opacity-100">
            <span className="absolute left-3 top-1/2 flex -translate-y-1/2 items-center gap-1.5 rounded-md bg-background/90 px-2 py-1 text-[11px] font-medium text-muted-foreground shadow-sm ring-1 ring-border">
              <Ban className="h-3.5 w-3.5" />
              <Localize i18n_default_text="Not editable" />
            </span>
          </div>
        </div>
      ) : (
        headerEl
      )}

      {appConfig ? (
        isMobile ? (
          /* No-code mobile layout: a single, reorderable column of blocks. */
          <div className="flex-1 min-h-0 overflow-y-auto overscroll-contain">
            <div className="mx-auto flex w-full max-w-md flex-col gap-3 px-3 py-3">
              {isLoading ? <Skeleton className="h-[420px] w-full rounded-xl" /> : renderConfigurable()}
            </div>
          </div>
        ) : (
          /* No-code desktop layout: two columns, like rise-fall and
             accumulators — market data (symbol, tick, digit stats) left where
             those templates put the chart, controls card right. See
             MARKET_COLUMN_KEYS for the split. The controls column is 440px
             (not the siblings' 400px) because the trade-type chips row lives
             here and needs ~370px of card content in English — 400px would
             clip it, and longer locales need the headroom.

             The 440px track is guarded behind `lg:` because useIsMobile
             initialises to false — on SSR and the first client render every
             viewport takes this desktop branch, and an unguarded fixed track
             would overflow a phone until hydration flips the flag. The hook's
             (max-width: 1023px) query is the same boundary as `lg`, so the
             CSS and the JS branch agree once hydrated.

             Edit mode shares this layout (as in rise-fall/accumulators), so
             the builder's desktop viewport shows what deploys: selection works
             across both columns, and rearrange drags reorder within a column
             (each column keys the same full config.order, so a within-column
             drop still produces the correct full order; a cross-column drop is
             a no-op because each instance tracks its own drag). Full reordering
             lives in the builder's phone viewport, which renders the single
             mobile column. */
          <div className="flex w-full max-w-5xl mx-auto flex-col px-4 py-4 pb-24">
            {isLoading ? (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_440px]">
                <Skeleton className="h-[420px] w-full rounded-xl" />
                <Skeleton className="h-[420px] w-full rounded-xl" />
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-[1fr_440px]">
                <Card data-testid="market-column">
                  <CardContent className="pt-4">
                    {renderConfigurable(MARKET_COLUMN_KEYS, false)}
                  </CardContent>
                </Card>
                <Card data-testid="controls-column">
                  <CardContent className="pt-4">
                    {renderConfigurable(CONTROLS_COLUMN_KEYS)}
                  </CardContent>
                </Card>
              </div>
            )}
          </div>
        )
      ) : (
        <StandardDigitsDashboard
          symbols={symbols}
          activeSymbol={activeSymbol}
          selectSymbol={selectSymbol}
          currentTick={currentTick}
          prices={prices}
          lastDigit={lastDigit}
          digitStats={digitStats}
          pipSize={pipSize}
          tradeType={tradeType}
          setTradeType={setTradeType}
          contractMode={contractMode}
          setContractMode={setContractMode}
          selectedDigit={selectedDigit}
          setSelectedDigit={setSelectedDigit}
          stake={stake}
          setStake={setStake}
          duration={duration}
          setDuration={setDuration}
          durationLimits={durationLimits}
          proposal={proposal}
          isProposalLoading={isProposalLoading}
          isConnected={isConnected}
          isLoading={isLoading}
          isBuying={isBuying}
          onBuy={handleBuy}
        />
      )}

      {pinBuy ? (
        <PinnedBuyBar
          editMode={editMode}
          rearrangeMode={rearrangeMode}
          selected={selectedKey === 'buy'}
          onSelect={() => onSelect?.('buy')}
          label={localize('Buy button')}
        >
          <ConfigurableBuyButton
            variant={appConfig!.styles.buy}
            isConnected={isConnected}
            proposal={proposal}
            onBuy={handleBuy}
            isBuying={isBuying}
          />
        </PinnedBuyBar>
      ) : inFlowFooter ? (
        /* Unpinned mobile: the same band the pinned bar ends in, minus the Buy
           button — in flow at the end of the h-dvh column, so the scroll area
           ends where it begins and nothing reserves clearance for it. Sharing
           the band is what keeps the footer from moving when the pin toggles. */
        <FooterBar />
      ) : (
        /* Fixed footer — desktop and the standard layout, which scroll the
           document rather than an inner column. */
        <div className="fixed bottom-0 left-0 right-0 py-2 text-center bg-background/80 backdrop-blur-sm">
          <Footer />
        </div>
      )}

      <LoginPromptDialog
        open={showLoginPrompt}
        onOpenChange={setShowLoginPrompt}
        onLogin={editMode ? noopAsyncAuth : onLogin}
        onSignUp={editMode ? noopAsyncAuth : onSignUp}
      />
    </main>
  );
}
