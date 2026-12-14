import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Archive,
  ArrowLeftRight,
  BatteryCharging,
  Check,
  ChevronDown,
  ChevronRight,
  Clock,
  Copy,
  Cpu,
  Download,
  ExternalLink,
  Eye,
  EyeOff,
  FileCode,
  FileText,
  Filter,
  FolderGit2,
  GitCompareArrows,
  Mail,
  Moon,
  Pencil,
  RefreshCw,
  RotateCcw,
  Search,
  Send,
  ShieldCheck,
  Smartphone,
  StickyNote,
  Terminal,
  Trash2,
  TrendingUp,
  UserCheck,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import {
  Area,
  CartesianGrid,
  Cell,
  ComposedChart,
  Line,
  LineChart,
  ReferenceArea,
  ReferenceLine,
  ResponsiveContainer,
  Scatter,
  ScatterChart,
  Tooltip,
  XAxis,
  YAxis,
  ZAxis,
} from 'recharts';
import { PROJECT_FILES } from './moduleFiles';
import {
  clearTrendOccurrencesIdbBackups,
  computeTrendOccurrencesSignature,
  type HighUsageTrendOccurrence,
  mergeRecoveredTrendOccurrences,
  readLatestTrendOccurrencesIdbBackup,
  reconcileTrendOccurrencesArchiveStatus,
  sanitizeTrendOccurrenceList,
  TREND_ARCHIVE_AGE_MS,
  TREND_OCCURRENCE_MAX_ITEMS,
  type TrendOccurrenceStatus,
  type TrendSpikePoint,
  writeTrendOccurrencesIdbBackup,
} from './trendBackupIdb';
import { buildZipBlob } from './zipBuilder';

type UiLang = 'zh' | 'en';
type HudTheme = 'MIUIX' | 'MD3' | 'LIQUID_GLASS';
type HudDockEdge = 'NONE' | 'LEFT' | 'RIGHT';
type ActiveView = 'simulator' | 'trend_analysis' | 'files' | 'spec';
type DevEventType =
  | 'APP_OPEN'
  | 'QUERY_SENT'
  | 'ACCOUNT_SWITCH'
  | 'MANUAL_TAP'
  | 'BACKGROUND_SLEEP'
  | 'PROTO_SCAN'
  | 'FULL_PROTOCOL_SCAN'
  | 'BATTERY_IMPACT'
  | 'ZERO_GUARD'
  | 'LINK_ANOMALY';

interface CachedSnapshotEntry {
  cachedAtStr: string;
  fiveHourQuota: string;
  fiveHourReset: string;
  weeklyLimit: string;
  weeklyReset: string;
  source: string;
}

interface EnergyTimelineEntry {
  index: number;
  timestampIso: string;
  timeHms: string;
  sessionTag: string;
  event: string;
  maWindowSize: number;
  filteredScore: number;
  rawScore: number;
  scoreDelta: number;
  spikeBypass: boolean;
  aboveHighThreshold: boolean;
  cpuMs: number;
  wallMs: number;
  fgDispatches: number;
  netReqs: number;
  estimatedMah: number;
}

function buildTrendSpikePoints(
  samples: Array<{ ts: number; score: number; event: string }>
): TrendSpikePoint[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  return samples.map((sample) => {
    const d = new Date(sample.ts);
    return {
      time: `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`,
      score: Math.round(sample.score * 100) / 100,
      event: sample.event,
    };
  });
}

function TrendScoreSparkline({
  points,
  compact = false,
  active = true,
  isZh = false,
}: {
  points: TrendSpikePoint[];
  compact?: boolean;
  active?: boolean;
  isZh?: boolean;
}) {
  const rawId = React.useId();
  const gradId = `trend-spark-${rawId.replace(/[^a-zA-Z0-9_-]/g, '')}`;

  if (!points || points.length === 0) return null;

  const width = compact ? 84 : 136;
  const height = compact ? 24 : 36;
  const padX = compact ? 4 : 6;
  const padY = compact ? 4 : 5;
  const plotW = width - padX * 2;
  const plotH = height - padY * 2;

  const scores = points.map((p) => p.score);
  const minScore = Math.min(...scores);
  const maxScore = Math.max(...scores);
  const span = maxScore - minScore;

  const coords = points.map((p, idx) => {
    const x =
      points.length === 1
        ? width / 2
        : padX + (idx / (points.length - 1)) * plotW;
    const norm = span > 0 ? (p.score - minScore) / span : 0.5;
    const y = padY + plotH - norm * plotH;
    return {
      x: Math.round(x * 10) / 10,
      y: Math.round(y * 10) / 10,
      point: p,
    };
  });

  const linePoints = coords.map((c) => `${c.x},${c.y}`).join(' ');
  const firstCoord = coords[0];
  const lastCoord = coords[coords.length - 1];
  const areaPoints =
    coords.length >= 2
      ? `${firstCoord.x},${height - padY} ${linePoints} ${lastCoord.x},${height - padY}`
      : '';

  const strokeColor = active ? '#fb7185' : '#f59e0b';
  const fillStopTop = active ? '#f43f5e' : '#f59e0b';
  const peakColor = active ? '#fda4af' : '#fcd34d';
  const tooltipText = points
    .map((p) => `${p.score.toFixed(2)} (${p.time} · ${p.event})`)
    .join(' -> ');

  return (
    <div
      title={
        isZh
          ? `功耗尖峰轨迹: ${tooltipText}`
          : `Energy Spike Trajectory: ${tooltipText}`
      }
      className={`inline-flex items-center gap-1.5 rounded border px-1.5 py-0.5 shrink-0 ${
        active
          ? 'border-rose-500/35 bg-rose-950/60'
          : 'border-slate-700/80 bg-slate-900/90'
      }`}
    >
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={compact ? 'w-[84px] h-[24px] overflow-visible' : 'w-[136px] h-[36px] overflow-visible'}
        role="img"
        aria-label={
          isZh
            ? `功耗尖峰折线图：${minScore.toFixed(2)} 至 ${maxScore.toFixed(2)}`
            : `Energy score spike sparkline: ${minScore.toFixed(2)} to ${maxScore.toFixed(2)}`
        }
      >
        <title>{tooltipText}</title>
        <defs>
          <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={fillStopTop} stopOpacity="0.42" />
            <stop offset="100%" stopColor={fillStopTop} stopOpacity="0.02" />
          </linearGradient>
        </defs>
        <line
          x1={padX}
          y1={firstCoord.y}
          x2={width - padX}
          y2={firstCoord.y}
          stroke={active ? 'rgba(251, 113, 133, 0.25)' : 'rgba(148, 163, 184, 0.25)'}
          strokeWidth="1"
          strokeDasharray="2 2"
        />
        {areaPoints && <polygon points={areaPoints} fill={`url(#${gradId})`} />}
        {coords.length >= 2 && (
          <polyline
            fill="none"
            stroke={strokeColor}
            strokeWidth={compact ? '1.6' : '2'}
            strokeLinecap="round"
            strokeLinejoin="round"
            points={linePoints}
          />
        )}
        {coords.map((c, idx) => {
          const isLast = idx === coords.length - 1;
          const isFirst = idx === 0;
          return (
            <circle
              key={`${c.point.time}-${idx}`}
              cx={c.x}
              cy={c.y}
              r={isLast ? (compact ? 2.6 : 3.2) : isFirst ? 1.8 : 1.5}
              fill={isLast ? peakColor : strokeColor}
              stroke={isLast ? '#0f172a' : 'none'}
              strokeWidth={isLast ? '1' : '0'}
            />
          );
        })}
      </svg>
      {!compact && (
        <div className="flex flex-col leading-tight font-mono text-[9.5px] tabular-nums pr-0.5">
          <span className="text-rose-200 font-bold">{maxScore.toFixed(2)}</span>
          <span className="text-slate-400">{minScore.toFixed(2)}</span>
        </div>
      )}
    </div>
  );
}

interface TrendWindowChartPoint {
  time: string;
  ts: number;
  score: number;
  streak: number;
  deltaFromPrev: number;
  event: string;
  alertTriggered: boolean;
}

function buildTrendWindowChartSeries(
  samples: Array<{ ts: number; score: number; event: string }>,
  alertStreakThreshold = 3,
  minScoreDelta = 0.1
): TrendWindowChartPoint[] {
  const pad = (n: number) => String(n).padStart(2, '0');
  let runningStreak = 0;
  return samples.map((sample, idx) => {
    const prev = idx > 0 ? samples[idx - 1] : null;
    const deltaFromPrev = prev ? Math.round((sample.score - prev.score) * 100) / 100 : 0;
    if (prev && deltaFromPrev >= minScoreDelta) {
      runningStreak += 1;
    } else {
      runningStreak = 0;
    }
    const d = new Date(sample.ts);
    const time = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    return {
      time,
      ts: sample.ts,
      score: sample.score,
      streak: runningStreak,
      deltaFromPrev,
      event: sample.event,
      alertTriggered: runningStreak >= alertStreakThreshold,
    };
  });
}

function csvEscape(value: string | number | boolean): string {
  const s = String(value);
  if (s.includes(',') || s.includes('"') || s.includes('\n') || s.includes('\r')) {
    return `"${s.replace(/"/g, '""')}"`;
  }
  return s;
}

function formatFullTimestampMs(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  const padMs = (n: number) => String(n).padStart(3, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(
    date.getHours()
  )}:${pad(date.getMinutes())}:${pad(date.getSeconds())}.${padMs(date.getMilliseconds())}`;
}

interface HudSnapshot {
  fiveHourPct: number;
  fiveHourQuota: string;
  fiveHourReset: string;
  weeklyPct: number;
  weeklyLimit: string;
  weeklyReset: string;
  source: string;
}

interface SimulatedAccountSession {
  id: string;
  sessionTag: string;
  accountLabelZh: string;
  accountLabelEn: string;
  headerSummary: string;
  parsed: HudSnapshot;
}

function formatWeeklyResetLabel(rawToken: string, lang: UiLang): string {
  const clean = rawToken.replace(/\s+/g, '').trim();
  if (!clean || clean === '--') return '--';
  const unit = lang === 'zh' ? '天' : 'day';
  const lower = clean.toLowerCase();

  const dhMatch = lower.match(/^(\d{1,3})d(\d{1,2})h$/);
  if (dhMatch) {
    const d = parseInt(dhMatch[1], 10);
    const h = parseInt(dhMatch[2], 10);
    const extraDays = Math.floor(h / 24);
    const remH = h % 24;
    return `${d + extraDays}${unit}${remH}h`;
  }

  const intDayMatch = lower.match(/^(\d{1,3})d$/);
  if (intDayMatch) {
    const d = parseInt(intDayMatch[1], 10);
    return `${d}${unit}0h`;
  }

  const decDayMatch = lower.match(/^(\d{1,3}\.\d+)d$/);
  if (decDayMatch) {
    const decDays = parseFloat(decDayMatch[1]);
    const totalHours = Math.max(0, Math.round(decDays * 24));
    const d = Math.floor(totalHours / 24);
    const h = totalHours % 24;
    return `${d}${unit}${h}h`;
  }

  const hmMatch = lower.match(/^(?:(\d{1,3})h)?(?:(\d{1,2})m)?$/);
  if (hmMatch && (hmMatch[1] || hmMatch[2])) {
    const h = hmMatch[1] ? parseInt(hmMatch[1], 10) : 0;
    const d = Math.floor(h / 24);
    const remH = h % 24;
    return `${d}${unit}${remH}h`;
  }

  return clean;
}

const ACCOUNT_SESSIONS: SimulatedAccountSession[] = [
  {
    id: 'account-primary',
    sessionTag: 'sess_8f3a91c04b12',
    accountLabelZh: '主账号 · Google Pro (X-Goog-AuthUser: 0)',
    accountLabelEn: 'Primary Account · Google Pro (X-Goog-AuthUser: 0)',
    headerSummary: 'Cronet UrlRequest.Builder.addHeader("Cookie", "__Secure-1PSID=...") -> sess_8f3a91c04b12',
    parsed: {
      fiveHourPct: 15,
      fiveHourQuota: '15%',
      fiveHourReset: '1h52m',
      weeklyPct: 29,
      weeklyLimit: '29%',
      weeklyReset: '23h52m',
      source: 'Cronet-PB',
    },
  },
  {
    id: 'account-workspace',
    sessionTag: 'sess_2d7e44b910ca',
    accountLabelZh: '切换账号 · Workspace 账号 (X-Goog-AuthUser: 1)',
    accountLabelEn: 'Switched Account · Workspace (X-Goog-AuthUser: 1)',
    headerSummary: 'gRPC Metadata.put("authorization", "Bearer ya29...") -> sess_2d7e44b910ca',
    parsed: {
      fiveHourPct: 42,
      fiveHourQuota: '42%',
      fiveHourReset: '3h18m',
      weeklyPct: 64,
      weeklyLimit: '64%',
      weeklyReset: '4d12h',
      source: 'gRPC-PB',
    },
  },
  {
    id: 'account-heavy',
    sessionTag: 'sess_c91b05e781f4',
    accountLabelZh: '备用账号 · 高负载会话 (X-Goog-AuthUser: 2)',
    accountLabelEn: 'Secondary Account · High Usage (X-Goog-AuthUser: 2)',
    headerSummary: 'OkHttp Request.Builder.header("Authorization", "Bearer ya29...") -> sess_c91b05e781f4',
    parsed: {
      fiveHourPct: 84,
      fiveHourQuota: '84%',
      fiveHourReset: '28m',
      weeklyPct: 92,
      weeklyLimit: '92%',
      weeklyReset: '11h05m',
      source: 'StateFlow',
    },
  },
];

const DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD = 20;
const HIGH_BATTERY_THRESHOLD_MIN = 5;
const HIGH_BATTERY_THRESHOLD_MAX = 60;
const HIGH_BATTERY_THRESHOLD_STORAGE_KEY = 'gemini_eye_high_battery_threshold';

function clampHighBatteryThreshold(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD;
  return Math.min(HIGH_BATTERY_THRESHOLD_MAX, Math.max(HIGH_BATTERY_THRESHOLD_MIN, Math.round(val)));
}

function loadPersistedHighBatteryThreshold(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD;
    }
    const raw = window.localStorage.getItem(HIGH_BATTERY_THRESHOLD_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD;
    }
    return clampHighBatteryThreshold(Number(raw));
  } catch {
    return DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD;
  }
}

const DEFAULT_TREND_CONSECUTIVE_THRESHOLD = 3;
const TREND_CONSECUTIVE_MIN = 2;
const TREND_CONSECUTIVE_MAX = 10;
const TREND_CONSECUTIVE_STORAGE_KEY = 'gemini_eye_trend_consecutive_threshold';

function clampTrendConsecutiveThreshold(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_TREND_CONSECUTIVE_THRESHOLD;
  return Math.min(TREND_CONSECUTIVE_MAX, Math.max(TREND_CONSECUTIVE_MIN, Math.round(val)));
}

function loadPersistedTrendConsecutiveThreshold(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_TREND_CONSECUTIVE_THRESHOLD;
    }
    const raw = window.localStorage.getItem(TREND_CONSECUTIVE_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_TREND_CONSECUTIVE_THRESHOLD;
    }
    return clampTrendConsecutiveThreshold(Number(raw));
  } catch {
    return DEFAULT_TREND_CONSECUTIVE_THRESHOLD;
  }
}

const DEFAULT_TREND_MIN_DELTA = 0.1;
const TREND_MIN_DELTA_MIN = 0.05;
const TREND_MIN_DELTA_MAX = 5.0;
const TREND_MIN_DELTA_STEP = 0.05;
const TREND_MIN_DELTA_STORAGE_KEY = 'gemini_eye_trend_min_delta';

function clampTrendMinDelta(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_TREND_MIN_DELTA;
  const clamped = Math.min(TREND_MIN_DELTA_MAX, Math.max(TREND_MIN_DELTA_MIN, val));
  return Math.round(clamped * 100) / 100;
}

function loadPersistedTrendMinDelta(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_TREND_MIN_DELTA;
    }
    const raw = window.localStorage.getItem(TREND_MIN_DELTA_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_TREND_MIN_DELTA;
    }
    return clampTrendMinDelta(Number(raw));
  } catch {
    return DEFAULT_TREND_MIN_DELTA;
  }
}

type TrendThresholdPresetId = 'aggressive' | 'standard' | 'balanced';

interface TrendThresholdPreset {
  id: TrendThresholdPresetId;
  labelEn: string;
  labelZh: string;
  streakThreshold: number;
  minDelta: number;
  descEn: string;
  descZh: string;
}

const TREND_THRESHOLD_PRESETS: readonly TrendThresholdPreset[] = [
  {
    id: 'aggressive',
    labelEn: 'Aggressive',
    labelZh: '激进模式 (Aggressive)',
    streakThreshold: 2,
    minDelta: 0.05,
    descEn: 'Catches rapid micro-climbs early with minimal filtering.',
    descZh: '高敏快速捕获微小攀升，最小化噪声过滤阈值。',
  },
  {
    id: 'standard',
    labelEn: 'Standard',
    labelZh: '标准默认 (Standard)',
    streakThreshold: DEFAULT_TREND_CONSECUTIVE_THRESHOLD,
    minDelta: DEFAULT_TREND_MIN_DELTA,
    descEn: 'Recommended baseline for general session monitoring.',
    descZh: '默认推荐监测基线，兼顾灵敏度与稳定性。',
  },
  {
    id: 'balanced',
    labelEn: 'Balanced',
    labelZh: '均衡降噪 (Balanced)',
    streakThreshold: 4,
    minDelta: 0.25,
    descEn: 'Suppresses minor jitter and isolates sustained escalations.',
    descZh: '过滤日常微小抖动，聚焦持续性中高幅度升温。',
  },
];

const DEFAULT_TREND_AUTO_DISMISS_SEC = 15;
const TREND_AUTO_DISMISS_MIN_SEC = 5;
const TREND_AUTO_DISMISS_MAX_SEC = 60;
const TREND_AUTO_DISMISS_SEC_STORAGE_KEY = 'gemini_eye_trend_auto_dismiss_sec';
const TREND_AUTO_DISMISS_ENABLED_STORAGE_KEY = 'gemini_eye_trend_auto_dismiss_enabled';

function clampTrendAutoDismissSec(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_TREND_AUTO_DISMISS_SEC;
  return Math.min(TREND_AUTO_DISMISS_MAX_SEC, Math.max(TREND_AUTO_DISMISS_MIN_SEC, Math.round(val)));
}

function loadPersistedTrendAutoDismissSec(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_TREND_AUTO_DISMISS_SEC;
    }
    const raw = window.localStorage.getItem(TREND_AUTO_DISMISS_SEC_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_TREND_AUTO_DISMISS_SEC;
    }
    return clampTrendAutoDismissSec(Number(raw));
  } catch {
    return DEFAULT_TREND_AUTO_DISMISS_SEC;
  }
}

function loadPersistedTrendAutoDismissEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const raw = window.localStorage.getItem(TREND_AUTO_DISMISS_ENABLED_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return true;
    }
    return raw !== 'false';
  } catch {
    return true;
  }
}

const DEFAULT_TREND_NOTIFICATION_DELAY_SEC = 30;
const TREND_NOTIFICATION_DELAY_MIN_SEC = 0;
const TREND_NOTIFICATION_DELAY_MAX_SEC = 300;
const TREND_NOTIFICATION_DELAY_STORAGE_KEY = 'gemini_eye_trend_notification_delay_sec';
const TREND_NOTIFICATION_DELAY_OPTIONS: Array<{
  sec: number;
  labelEn: string;
  labelZh: string;
}> = [
  { sec: 0, labelEn: '0s (No Delay)', labelZh: '0s (不限制)' },
  { sec: 15, labelEn: '15s', labelZh: '15 秒 (15s)' },
  { sec: 30, labelEn: '30s (Default)', labelZh: '30 秒 (默认)' },
  { sec: 60, labelEn: '60s (1m)', labelZh: '60 秒 (1m)' },
  { sec: 180, labelEn: '3m (180s)', labelZh: '3 分钟 (3m)' },
  { sec: 300, labelEn: '5m (300s)', labelZh: '5 分钟 (5m)' },
];

function clampTrendNotificationDelaySec(val: number): number {
  if (!Number.isFinite(val)) return DEFAULT_TREND_NOTIFICATION_DELAY_SEC;
  return Math.min(
    TREND_NOTIFICATION_DELAY_MAX_SEC,
    Math.max(TREND_NOTIFICATION_DELAY_MIN_SEC, Math.round(val))
  );
}

function loadPersistedTrendNotificationDelaySec(): number {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return DEFAULT_TREND_NOTIFICATION_DELAY_SEC;
    }
    const raw = window.localStorage.getItem(TREND_NOTIFICATION_DELAY_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return DEFAULT_TREND_NOTIFICATION_DELAY_SEC;
    }
    return clampTrendNotificationDelaySec(Number(raw));
  } catch {
    return DEFAULT_TREND_NOTIFICATION_DELAY_SEC;
  }
}

function formatTrendCooldownLabel(sec: number): string {
  const safe = clampTrendNotificationDelaySec(sec);
  if (safe === 0) return '0s (Off)';
  if (safe < 60) return `${safe}s`;
  if (safe % 60 === 0) return `${safe / 60}m`;
  return `${Math.floor(safe / 60)}m ${safe % 60}s`;
}

const TREND_SOUND_ENABLED_STORAGE_KEY = 'gemini_eye_trend_sound_enabled';
const TREND_SOUND_TONE_STORAGE_KEY = 'gemini_eye_trend_sound_tone';

type TrendSoundTone = 'soft_chime' | 'triple_arp' | 'amber_pulse' | 'telemetry_ping';

const TREND_SOUND_TONE_OPTIONS: Array<{
  id: TrendSoundTone;
  labelEn: string;
  labelZh: string;
  descEn: string;
  descZh: string;
}> = [
  {
    id: 'soft_chime',
    labelEn: 'Soft Dual Chime (Default)',
    labelZh: '柔和双音 (默认)',
    descEn: 'D5 -> G5 gentle sine/triangle',
    descZh: 'D5 -> G5 柔和正弦/三角波',
  },
  {
    id: 'triple_arp',
    labelEn: 'Crystal Tri-Chime',
    labelZh: '清脆三连音',
    descEn: 'C5 -> E5 -> A5 ascending chime',
    descZh: 'C5 -> E5 -> A5 阶梯清脆提示音',
  },
  {
    id: 'amber_pulse',
    labelEn: 'Amber Alert Pulse',
    labelZh: '警示双脉冲',
    descEn: 'A4 -> D5 -> A4 warm pulse',
    descZh: 'A4 -> D5 -> A4 温暖警示脉冲',
  },
  {
    id: 'telemetry_ping',
    labelEn: 'Telemetry Sonar Ping',
    labelZh: '遥测雷达短鸣',
    descEn: 'E6 -> B5 crisp instrumentation ping',
    descZh: 'E6 -> B5 高频仪器短鸣',
  },
];

function isTrendSoundTone(value: string): value is TrendSoundTone {
  return (
    value === 'soft_chime' ||
    value === 'triple_arp' ||
    value === 'amber_pulse' ||
    value === 'telemetry_ping'
  );
}

function loadPersistedTrendSoundEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const raw = window.localStorage.getItem(TREND_SOUND_ENABLED_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return true;
    }
    return raw !== 'false';
  } catch {
    return true;
  }
}

function loadPersistedTrendSoundTone(): TrendSoundTone {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return 'soft_chime';
    }
    const raw = window.localStorage.getItem(TREND_SOUND_TONE_STORAGE_KEY);
    if (raw && isTrendSoundTone(raw)) {
      return raw;
    }
    return 'soft_chime';
  } catch {
    return 'soft_chime';
  }
}

const TRIGGER_CONFIDENCE_WINDOW_MS = 30_000;

function computeTriggerConfidenceFromWindow(
  samples: Array<{ ts: number; score: number; event: string }>,
  triggerTsMs: number
): {
  confidencePct: number;
  eventCount30s: number;
  densityPerSec: number;
} {
  const cutoff = triggerTsMs - TRIGGER_CONFIDENCE_WINDOW_MS;
  const activeInWindow = samples.filter(
    (s) =>
      s.ts >= cutoff &&
      s.ts <= triggerTsMs &&
      s.event !== 'INIT' &&
      s.event !== 'INIT_BASELINE' &&
      s.event !== 'RESET' &&
      s.event !== 'STREAK_RESET'
  );
  const eventCount30s = activeInWindow.length;
  const densityPerSec = Math.round((eventCount30s / 30) * 100) / 100;
  const rawProb = 1 / (1 + Math.exp(-0.58 * (eventCount30s - 2.15)));
  const confidencePct = Math.max(5, Math.min(99, Math.round(rawProb * 100)));
  return { confidencePct, eventCount30s, densityPerSec };
}

function formatStreakDuration(durationMs: number): string {
  const safeMs = Math.max(0, Math.round(durationMs));
  if (safeMs < 1000) {
    return `${safeMs}ms`;
  }
  if (safeMs < 60_000) {
    const secStr = (safeMs / 1000).toFixed(1).replace(/\.0$/, '');
    return `${secStr}s`;
  }
  const mins = Math.floor(safeMs / 60_000);
  const secs = Math.round((safeMs % 60_000) / 1000);
  return secs > 0 ? `${mins}m ${secs}s` : `${mins}m`;
}

const STREAK_DURATION_SHORT_MAX_MS = 10_000;
const STREAK_DURATION_MEDIUM_MAX_MS = 60_000;

function classifyStreakDurationTier(durationMs: number): 'short' | 'medium' | 'long' {
  const safeMs = Math.max(0, Number(durationMs) || 0);
  if (safeMs < STREAK_DURATION_SHORT_MAX_MS) return 'short';
  if (safeMs < STREAK_DURATION_MEDIUM_MAX_MS) return 'medium';
  return 'long';
}

const STREAK_COUNT_HEATMAP_BUCKETS = [
  { key: '5+', label: '5x+' },
  { key: '4', label: '4x' },
  { key: '3', label: '3x' },
  { key: '2', label: '2x' },
] as const;

const SCORE_DELTA_HEATMAP_BUCKETS = [
  { key: 'lt2', label: '<2 pts', shortLabel: '<2' },
  { key: '2to5', label: '2–5 pts', shortLabel: '2–5' },
  { key: '5to10', label: '5–10 pts', shortLabel: '5–10' },
  { key: '10to20', label: '10–20 pts', shortLabel: '10–20' },
  { key: 'gte20', label: '>=20 pts', shortLabel: '>=20' },
] as const;

type StreakCountHeatmapKey = (typeof STREAK_COUNT_HEATMAP_BUCKETS)[number]['key'];
type ScoreDeltaHeatmapKey = (typeof SCORE_DELTA_HEATMAP_BUCKETS)[number]['key'];

function classifyStreakCountBucket(consecutiveIncreases: number): StreakCountHeatmapKey {
  if (consecutiveIncreases >= 5) return '5+';
  if (consecutiveIncreases === 4) return '4';
  if (consecutiveIncreases === 3) return '3';
  return '2';
}

function classifyScoreDeltaBucket(delta: number): ScoreDeltaHeatmapKey {
  const safeDelta = Number(delta) || 0;
  if (safeDelta < 2) return 'lt2';
  if (safeDelta < 5) return '2to5';
  if (safeDelta < 10) return '5to10';
  if (safeDelta < 20) return '10to20';
  return 'gte20';
}

function parseEventTrailSearchTokens(query: string): string[] {
  const trimmed = query.trim();
  if (!trimmed) return [];
  return trimmed
    .split(/\s*(?:->|=>|>|,|\|)\s*|\s+/)
    .map((t) => t.trim().toUpperCase())
    .filter(Boolean);
}

function matchesEventTrailQuery(events: string[], query: string): boolean {
  const trimmed = query.trim();
  if (!trimmed) return true;
  if (!Array.isArray(events) || events.length === 0) return false;
  const upperEvents = events.map((ev) => ev.toUpperCase());
  const joinedTrail = upperEvents.join(' -> ');
  if (joinedTrail.includes(trimmed.toUpperCase())) {
    return true;
  }
  const tokens = parseEventTrailSearchTokens(trimmed);
  if (tokens.length === 0) return true;
  let searchFrom = 0;
  for (const token of tokens) {
    let foundIdx = -1;
    for (let i = searchFrom; i < upperEvents.length; i++) {
      if (upperEvents[i].includes(token)) {
        foundIdx = i;
        break;
      }
    }
    if (foundIdx === -1) return false;
    searchFrom = foundIdx + 1;
  }
  return true;
}

const HIGH_USAGE_TREND_ENABLED_STORAGE_KEY = 'gemini_eye_high_usage_trend_enabled';

function loadPersistedHighUsageTrendEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const raw = window.localStorage.getItem(HIGH_USAGE_TREND_ENABLED_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return true;
    }
    return raw !== 'false';
  } catch {
    return true;
  }
}

const TREND_OCCURRENCES_STORAGE_KEY = 'gemini_eye_trend_occurrences';

function parsePersistedTrendOccurrences(raw: string | null): HighUsageTrendOccurrence[] {
  if (!raw || raw.trim() === '') return [];
  try {
    const parsed = JSON.parse(raw);
    return sanitizeTrendOccurrenceList(parsed);
  } catch {
    return [];
  }
}

function loadPersistedTrendOccurrences(): HighUsageTrendOccurrence[] {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return [];
    }
    const persisted = parsePersistedTrendOccurrences(
      window.localStorage.getItem(TREND_OCCURRENCES_STORAGE_KEY)
    );
    return reconcileTrendOccurrencesArchiveStatus(persisted).items;
  } catch {
    return [];
  }
}

interface TrendComparisonPoint {
  axisKey: string;
  axisLabel: string;
  stepIndex: number;
  progressPct: number;
  scoreA: number | null;
  timeA: string | null;
  eventA: string | null;
  stepDeltaA: number | null;
  scoreB: number | null;
  timeB: string | null;
  eventB: string | null;
  stepDeltaB: number | null;
}

function normalizeOccurrenceTrajectory(occ: HighUsageTrendOccurrence): TrendSpikePoint[] {
  if (occ.scores && occ.scores.length > 0) {
    return occ.scores.map((pt) => ({
      time: pt.time || occ.timeMs,
      score: Math.round((Number(pt.score) || 0) * 100) / 100,
      event: pt.event || 'SAMPLE',
    }));
  }
  const fallbackStartEvent = occ.events[0] ?? 'STREAK_START';
  const fallbackEndEvent = occ.events[occ.events.length - 1] ?? 'TREND_TRIGGER';
  return [
    {
      time: occ.streakStartTimeMs || occ.timeMs,
      score: Math.round((Number(occ.startScore) || 0) * 100) / 100,
      event: fallbackStartEvent,
    },
    {
      time: occ.timeMs,
      score: Math.round((Number(occ.curScore) || 0) * 100) / 100,
      event: fallbackEndEvent,
    },
  ];
}

function buildTrendComparisonChartData(
  occA: HighUsageTrendOccurrence,
  occB: HighUsageTrendOccurrence,
  axisMode: 'steps' | 'progress'
): TrendComparisonPoint[] {
  const ptsA = normalizeOccurrenceTrajectory(occA);
  const ptsB = normalizeOccurrenceTrajectory(occB);

  if (axisMode === 'steps') {
    const maxLen = Math.max(ptsA.length, ptsB.length, 1);
    const rows: TrendComparisonPoint[] = [];
    for (let i = 0; i < maxLen; i++) {
      const a = ptsA[i] ?? null;
      const prevA = i > 0 ? ptsA[i - 1] ?? null : null;
      const b = ptsB[i] ?? null;
      const prevB = i > 0 ? ptsB[i - 1] ?? null : null;
      rows.push({
        axisKey: `S${i + 1}`,
        axisLabel: `#${i + 1}`,
        stepIndex: i + 1,
        progressPct: maxLen > 1 ? Math.round((i / (maxLen - 1)) * 100) : 100,
        scoreA: a ? a.score : null,
        timeA: a ? a.time : null,
        eventA: a ? a.event : null,
        stepDeltaA: a && prevA ? Math.round((a.score - prevA.score) * 100) / 100 : null,
        scoreB: b ? b.score : null,
        timeB: b ? b.time : null,
        eventB: b ? b.event : null,
        stepDeltaB: b && prevB ? Math.round((b.score - prevB.score) * 100) / 100 : null,
      });
    }
    return rows;
  }

  const interpolateAtPct = (
    pts: TrendSpikePoint[],
    pct: number
  ): { score: number; time: string; event: string; stepDelta: number | null } => {
    if (pts.length === 1) {
      return { score: pts[0].score, time: pts[0].time, event: pts[0].event, stepDelta: null };
    }
    const ratio = (pct / 100) * (pts.length - 1);
    const lowIdx = Math.floor(ratio);
    const highIdx = Math.min(pts.length - 1, Math.ceil(ratio));
    const frac = ratio - lowIdx;
    const score =
      lowIdx === highIdx
        ? pts[lowIdx].score
        : Math.round((pts[lowIdx].score + (pts[highIdx].score - pts[lowIdx].score) * frac) * 100) /
          100;
    const nearestIdx = Math.round(ratio);
    const nearest = pts[nearestIdx] ?? pts[lowIdx];
    const stepDelta =
      nearestIdx > 0
        ? Math.round((nearest.score - pts[nearestIdx - 1].score) * 100) / 100
        : null;
    return {
      score,
      time: nearest.time,
      event: nearest.event,
      stepDelta,
    };
  };

  const pctSteps = [0, 10, 20, 30, 40, 50, 60, 70, 80, 90, 100];
  return pctSteps.map((pct, idx) => {
    const a = interpolateAtPct(ptsA, pct);
    const b = interpolateAtPct(ptsB, pct);
    return {
      axisKey: `${pct}%`,
      axisLabel: `${pct}%`,
      stepIndex: idx + 1,
      progressPct: pct,
      scoreA: a.score,
      timeA: a.time,
      eventA: a.event,
      stepDeltaA: a.stepDelta,
      scoreB: b.score,
      timeB: b.time,
      eventB: b.event,
      stepDeltaB: b.stepDelta,
    };
  });
}

function computeEventTrailComparison(eventsA: string[], eventsB: string[]) {
  const setA = new Set(eventsA);
  const setB = new Set(eventsB);
  const sharedSet = new Set<string>();
  for (const ev of setA) {
    if (setB.has(ev)) sharedSet.add(ev);
  }
  const sharedEvents = Array.from(sharedSet);
  const onlyInA = Array.from(setA).filter((ev) => !setB.has(ev));
  const onlyInB = Array.from(setB).filter((ev) => !setA.has(ev));
  const unionSize = new Set([...eventsA, ...eventsB]).size;
  const similarityPct =
    unionSize === 0 ? 100 : Math.round((sharedEvents.length / unionSize) * 100);
  const commonLen = Math.min(eventsA.length, eventsB.length);
  let alignedMatches = 0;
  for (let i = 0; i < commonLen; i++) {
    if (eventsA[i] === eventsB[i]) alignedMatches += 1;
  }
  return {
    sharedSet,
    sharedEvents,
    onlyInA,
    onlyInB,
    similarityPct,
    alignedMatches,
    commonLen,
  };
}

const TREND_AUTO_REFRESH_ENABLED_STORAGE_KEY = 'gemini_eye_trend_auto_refresh_enabled';

function loadPersistedTrendAutoRefreshEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return true;
    }
    const raw = window.localStorage.getItem(TREND_AUTO_REFRESH_ENABLED_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return true;
    }
    return raw !== 'false';
  } catch {
    return true;
  }
}

const TREND_EMAIL_ENABLED_STORAGE_KEY = 'gemini_eye_trend_email_enabled';
const TREND_EMAIL_RECIPIENT_STORAGE_KEY = 'gemini_eye_trend_email_recipient';

function loadPersistedTrendEmailEnabled(): boolean {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return false;
    }
    const raw = window.localStorage.getItem(TREND_EMAIL_ENABLED_STORAGE_KEY);
    if (raw === null || raw.trim() === '') {
      return false;
    }
    return raw === 'true';
  } catch {
    return false;
  }
}

function loadPersistedTrendEmailRecipient(): string {
  try {
    if (typeof window === 'undefined' || !window.localStorage) {
      return '';
    }
    return window.localStorage.getItem(TREND_EMAIL_RECIPIENT_STORAGE_KEY) ?? '';
  } catch {
    return '';
  }
}

interface TrendEmailReportEntry {
  id: string;
  recipient: string;
  subject: string;
  bodyText: string;
  sentAtMs: number;
  timeMs: string;
  consecutiveIncreases: number;
  thresholdAtTrigger: number;
  startScore: number;
  curScore: number;
  delta: number;
  windowSec: number;
  sessionTag: string;
  events: string[];
  isTest: boolean;
}

export default function App() {
  const [uiLang, setUiLang] = useState<UiLang>('zh');
  const [hudLang, setHudLang] = useState<UiLang>('zh');
  const [hudTheme, setHudTheme] = useState<HudTheme>('MIUIX');
  const [hudOpacity, setHudOpacity] = useState<number>(85);
  const [highBatteryImpactThreshold, setHighBatteryImpactThreshold] = useState<number>(() =>
    loadPersistedHighBatteryThreshold()
  );
  const [highUsageTrendEnabled, setHighUsageTrendEnabled] = useState<boolean>(() =>
    loadPersistedHighUsageTrendEnabled()
  );
  const [trendConsecutiveThreshold, setTrendConsecutiveThreshold] = useState<number>(() =>
    loadPersistedTrendConsecutiveThreshold()
  );
  const [trendMinDelta, setTrendMinDelta] = useState<number>(() => loadPersistedTrendMinDelta());
  const [trendAutoDismissEnabled, setTrendAutoDismissEnabled] = useState<boolean>(() =>
    loadPersistedTrendAutoDismissEnabled()
  );
  const [trendAutoDismissSec, setTrendAutoDismissSec] = useState<number>(() =>
    loadPersistedTrendAutoDismissSec()
  );
  const [trendNotificationDelaySec, setTrendNotificationDelaySec] = useState<number>(() =>
    loadPersistedTrendNotificationDelaySec()
  );
  const [trendSoundEnabled, setTrendSoundEnabled] = useState<boolean>(() =>
    loadPersistedTrendSoundEnabled()
  );
  const [trendSoundTone, setTrendSoundTone] = useState<TrendSoundTone>(() =>
    loadPersistedTrendSoundTone()
  );
  const [trendEmailEnabled, setTrendEmailEnabled] = useState<boolean>(() =>
    loadPersistedTrendEmailEnabled()
  );
  const [trendEmailRecipient, setTrendEmailRecipient] = useState<string>(() =>
    loadPersistedTrendEmailRecipient()
  );
  const [trendEmailReports, setTrendEmailReports] = useState<TrendEmailReportEntry[]>([]);
  const [expandedEmailReportId, setExpandedEmailReportId] = useState<string | null>(null);
  const [copiedEmailReportId, setCopiedEmailReportId] = useState<string | null>(null);
  const [trendAlertRemainingSec, setTrendAlertRemainingSec] = useState<number | null>(null);
  const [activeView, setActiveView] = useState<ActiveView>('simulator');
  const [selectedPath, setSelectedPath] = useState<string>(
    'app/src/main/java/com/example/bardquotahook/QuotaCoreEngine.kt'
  );
  const [fileQuery, setFileQuery] = useState('');
  const [copiedPath, setCopiedPath] = useState<string | null>(null);
  const [zipDownloaded, setZipDownloaded] = useState(false);

  const [selectedAccountId, setSelectedAccountId] = useState<string>('account-primary');
  const [simDarkTheme, setSimDarkTheme] = useState<boolean>(false);
  const [isGeminiForeground, setIsGeminiForeground] = useState<boolean>(true);
  const [isRefreshingHud, setIsRefreshingHud] = useState<boolean>(false);
  const [usageSheetOpen, setUsageSheetOpen] = useState<boolean>(false);
  const [lastSyncNote, setLastSyncNote] = useState<string>('');
  const [lastDiagTraceSummary, setLastDiagTraceSummary] = useState<string>('');
  const [devConsoleOpen, setDevConsoleOpen] = useState<boolean>(true);
  const [isStaleOffline, setIsStaleOffline] = useState<boolean>(false);
  const [lastCachedTimestamp, setLastCachedTimestamp] = useState<string>('');
  const [isSessionDeepCleaned, setIsSessionDeepCleaned] = useState<boolean>(false);
  const [zeroGuardCount, setZeroGuardCount] = useState<number>(0);
  const [linkAnomalyCount, setLinkAnomalyCount] = useState<number>(0);
  const [bgWakeupCount, setBgWakeupCount] = useState<number>(0);
  const [fgDispatchCount, setFgDispatchCount] = useState<number>(1);
  const [activePoolThreads, setActivePoolThreads] = useState<number>(0);
  const [poolStateLabel, setPoolStateLabel] = useState<'IDLE_ZERO_THREADS' | 'FG_ON_DEMAND_ACTIVE' | 'SLEEP_PURGED'>('IDLE_ZERO_THREADS');
  const [batteryImpactCount, setBatteryImpactCount] = useState<number>(1);
  const [showEnergyImpactStats, setShowEnergyImpactStats] = useState<boolean>(true);
  const [energyCpuMs, setEnergyCpuMs] = useState<number>(3.4);
  const [energyWallMs, setEnergyWallMs] = useState<number>(18.2);
  const [energyHookEvents, setEnergyHookEvents] = useState<number>(12);
  const [energyNetReqs, setEnergyNetReqs] = useState<number>(1);
  const [energyNetBytes, setEnergyNetBytes] = useState<number>(1420);
  const [energyBgSuppressed, setEnergyBgSuppressed] = useState<number>(2);
  const [energyScoreHistory, setEnergyScoreHistory] = useState<
    Array<{ time: string; score: number; rawScore: number; spikeBypass: boolean; cpuMs: number; event: string }>
  >([
    { time: '09:41:00', score: 0.08, rawScore: 0.08, spikeBypass: false, cpuMs: 0.6, event: 'INIT' },
    { time: '09:41:01', score: 0.15, rawScore: 0.21, spikeBypass: false, cpuMs: 1.4, event: 'HOOK_BIND' },
    { time: '09:41:02', score: 0.27, rawScore: 0.52, spikeBypass: false, cpuMs: 3.4, event: 'APP_OPEN' },
    { time: '09:41:05', score: 0.33, rawScore: 0.52, spikeBypass: false, cpuMs: 3.4, event: 'IDLE_SETTLE' },
    { time: '09:41:07', score: 0.38, rawScore: 0.52, spikeBypass: false, cpuMs: 3.4, event: 'IDLE_0T' },
  ]);
  const [smoothedEnergyScore, setSmoothedEnergyScore] = useState<number>(0.38);
  const [energyTimelineCount, setEnergyTimelineCount] = useState<number>(5);
  const [exportedBatteryReport, setExportedBatteryReport] = useState<string>('');
  const [batteryReportCopied, setBatteryReportCopied] = useState<boolean>(false);
  const [energySurgeAlert, setEnergySurgeAlert] = useState<{
    delta: number;
    prevScore: number;
    curScore: number;
    timeMs: string;
    sessionTag: string;
    cycleReason: string;
  } | null>(null);
  const [highUsageTrendAlert, setHighUsageTrendAlert] = useState<{
    consecutiveIncreases: number;
    startScore: number;
    curScore: number;
    delta: number;
    windowSec: number;
    timeMs: string;
    sessionTag: string;
    events: string[];
    scores: TrendSpikePoint[];
    triggeredAtMs: number;
  } | null>(null);
  const [highUsageTrendOccurrences, setHighUsageTrendOccurrences] = useState<
    HighUsageTrendOccurrence[]
  >(loadPersistedTrendOccurrences);
  const highUsageTrendOccurrencesRef = useRef<HighUsageTrendOccurrence[]>(
    highUsageTrendOccurrences
  );
  highUsageTrendOccurrencesRef.current = highUsageTrendOccurrences;
  const explicitTrendResetAtMsRef = useRef<number>(0);
  const lastIdbBackupSignatureRef = useRef<string>(
    computeTrendOccurrencesSignature(highUsageTrendOccurrences)
  );
  const [trendOccurrencesExpanded, setTrendOccurrencesExpanded] = useState<boolean>(true);
  const [trendOccurrenceTimeRange, setTrendOccurrenceTimeRange] = useState<
    '15M' | '1H' | '6H' | '24H' | 'ALL'
  >('ALL');
  const [trendRangeTick, setTrendRangeTick] = useState<number>(0);
  const [trendHistoryCopied, setTrendHistoryCopied] = useState<boolean>(false);
  const [trendCsvExported, setTrendCsvExported] = useState<boolean>(false);
  const [trendConfigCopied, setTrendConfigCopied] = useState<boolean>(false);
  const trendConfigCopiedTimerRef = useRef<number | null>(null);
  const [trendAnalysisDateRange, setTrendAnalysisDateRange] = useState<
    '1H' | '6H' | '24H' | 'ALL'
  >('ALL');
  const [trendAnalysisRangeTick, setTrendAnalysisRangeTick] = useState<number>(0);
  const [trendAnalysisEventFilter, setTrendAnalysisEventFilter] = useState<string>('ALL');
  const [trendAnalysisShowStreak, setTrendAnalysisShowStreak] = useState<boolean>(true);
  const [trendAnalysisShowRaw, setTrendAnalysisShowRaw] = useState<boolean>(true);
  const [trendAnalysisShowCorridors, setTrendAnalysisShowCorridors] = useState<boolean>(true);
  const [trendAnalysisShowFreqMa, setTrendAnalysisShowFreqMa] = useState<boolean>(true);
  const [selectedTrendTriggerId, setSelectedTrendTriggerId] = useState<string | null>(null);
  const [selectedHeatmapHour, setSelectedHeatmapHour] = useState<number | null>(null);
  const [hoveredHeatmapHour, setHoveredHeatmapHour] = useState<number | null>(null);
  const [selectedCorrelationCell, setSelectedCorrelationCell] = useState<string | null>(null);
  const [hoveredCorrelationCell, setHoveredCorrelationCell] = useState<string | null>(null);
  const [trendEventTrailQuery, setTrendEventTrailQuery] = useState<string>('');
  const [editingTrendNoteId, setEditingTrendNoteId] = useState<string | null>(null);
  const [trendNoteDraft, setTrendNoteDraft] = useState<string>('');
  const [trendCsvPreviewOpen, setTrendCsvPreviewOpen] = useState<boolean>(false);
  const [trendCsvPreviewViewMode, setTrendCsvPreviewViewMode] = useState<'table' | 'raw'>('table');
  const [trendCsvPreviewCopied, setTrendCsvPreviewCopied] = useState<boolean>(false);
  const [trendCompareIds, setTrendCompareIds] = useState<[string | null, string | null]>([
    null,
    null,
  ]);
  const [trendCompareModalOpen, setTrendCompareModalOpen] = useState<boolean>(false);
  const [trendCompareChartAxis, setTrendCompareChartAxis] = useState<'steps' | 'progress'>(
    'steps'
  );
  const [trendConfidenceFilter, setTrendConfidenceFilter] = useState<{
    high: boolean;
    medium: boolean;
    low: boolean;
  }>({
    high: true,
    medium: true,
    low: true,
  });
  const [trendStreakDurationFilter, setTrendStreakDurationFilter] = useState<{
    short: boolean;
    medium: boolean;
    long: boolean;
  }>({
    short: true,
    medium: true,
    long: true,
  });
  const [trendAuditStatusFilter, setTrendAuditStatusFilter] = useState<
    'ALL' | TrendOccurrenceStatus
  >('ALL');
  const [trendAutoRefreshEnabled, setTrendAutoRefreshEnabled] = useState<boolean>(
    loadPersistedTrendAutoRefreshEnabled
  );
  const [trendLastAutoRefreshAtMs, setTrendLastAutoRefreshAtMs] = useState<number | null>(null);
  const [consoleFilter, setConsoleFilter] = useState<'ALL' | 'ZERO_GUARD' | 'LINK_ANOMALY' | 'BATTERY_IMPACT'>('ALL');
  const bgWakeupCountRef = useRef<number>(0);
  const fgDispatchCountRef = useRef<number>(1);
  const activePoolThreadsRef = useRef<number>(0);
  const appOpenSettleTimerRef = useRef<number | null>(null);
  const lastEnergyEventTagRef = useRef<string>('APP_OPEN');
  const energyHistoryMountedRef = useRef<boolean>(false);
  const skipNextEnergyHistoryPushRef = useRef<boolean>(false);
  const heartbeatBaselineScoreRef = useRef<number>(0.52);
  const surgeAlertedInCycleRef = useRef<boolean>(false);
  const latestEnergyScoreRef = useRef<number>(0.52);
  const energyMaWindowRef = useRef<number[]>([0.08, 0.21, 0.52, 0.52]);
  const energyTrendWindowRef = useRef<Array<{ ts: number; score: number; event: string }>>([
    { ts: Date.now() - 6_000, score: 0.52, event: 'APP_OPEN' },
    { ts: Date.now() - 1_000, score: 0.52, event: 'INIT_BASELINE' },
  ]);
  const [trendChartWindowMinutes, setTrendChartWindowMinutes] = useState<5 | 15>(5);
  const trendChartWindowMinutesRef = useRef<5 | 15>(trendChartWindowMinutes);
  trendChartWindowMinutesRef.current = trendChartWindowMinutes;
  const [highUsageTrendChartHistory, setHighUsageTrendChartHistory] = useState<TrendWindowChartPoint[]>(() =>
    buildTrendWindowChartSeries(
      energyTrendWindowRef.current,
      loadPersistedTrendConsecutiveThreshold(),
      loadPersistedTrendMinDelta()
    )
  );
  const highBatteryImpactThresholdRef = useRef<number>(highBatteryImpactThreshold);
  highBatteryImpactThresholdRef.current = highBatteryImpactThreshold;
  const highUsageTrendEnabledRef = useRef<boolean>(highUsageTrendEnabled);
  highUsageTrendEnabledRef.current = highUsageTrendEnabled;
  const trendConsecutiveThresholdRef = useRef<number>(trendConsecutiveThreshold);
  trendConsecutiveThresholdRef.current = trendConsecutiveThreshold;
  const trendMinDeltaRef = useRef<number>(trendMinDelta);
  trendMinDeltaRef.current = trendMinDelta;
  const trendSoundEnabledRef = useRef<boolean>(trendSoundEnabled);
  trendSoundEnabledRef.current = trendSoundEnabled;
  const trendSoundToneRef = useRef<TrendSoundTone>(trendSoundTone);
  trendSoundToneRef.current = trendSoundTone;
  const trendEmailEnabledRef = useRef<boolean>(trendEmailEnabled);
  trendEmailEnabledRef.current = trendEmailEnabled;
  const trendEmailRecipientRef = useRef<string>(trendEmailRecipient);
  trendEmailRecipientRef.current = trendEmailRecipient;
  const trendNotificationDelaySecRef = useRef<number>(trendNotificationDelaySec);
  trendNotificationDelaySecRef.current = trendNotificationDelaySec;
  const audioContextRef = useRef<AudioContext | null>(null);
  const highUsageTrendAlertedStreakRef = useRef<number>(0);
  const lastTrendAlertTriggeredAtMsRef = useRef<number>(0);
  const lastTrendAlertStreakStartTsRef = useRef<number | null>(null);
  const fullEnergyTimelineRef = useRef<EnergyTimelineEntry[]>([
    {
      index: 1,
      timestampIso: new Date(Date.now() - 25_000).toISOString(),
      timeHms: '09:41:00',
      sessionTag: 'sess_8f3a91c04b12',
      event: 'INIT',
      maWindowSize: 4,
      filteredScore: 0.08,
      rawScore: 0.08,
      scoreDelta: 0,
      spikeBypass: false,
      aboveHighThreshold: false,
      cpuMs: 0.6,
      wallMs: 3.1,
      fgDispatches: 0,
      netReqs: 0,
      estimatedMah: 0.0001,
    },
    {
      index: 2,
      timestampIso: new Date(Date.now() - 24_000).toISOString(),
      timeHms: '09:41:01',
      sessionTag: 'sess_8f3a91c04b12',
      event: 'HOOK_BIND',
      maWindowSize: 4,
      filteredScore: 0.15,
      rawScore: 0.21,
      scoreDelta: 0.13,
      spikeBypass: false,
      aboveHighThreshold: false,
      cpuMs: 1.4,
      wallMs: 7.5,
      fgDispatches: 1,
      netReqs: 0,
      estimatedMah: 0.0003,
    },
    {
      index: 3,
      timestampIso: new Date(Date.now() - 23_000).toISOString(),
      timeHms: '09:41:02',
      sessionTag: 'sess_8f3a91c04b12',
      event: 'APP_OPEN',
      maWindowSize: 4,
      filteredScore: 0.27,
      rawScore: 0.52,
      scoreDelta: 0.31,
      spikeBypass: false,
      aboveHighThreshold: false,
      cpuMs: 3.4,
      wallMs: 18.2,
      fgDispatches: 1,
      netReqs: 1,
      estimatedMah: 0.0127,
    },
    {
      index: 4,
      timestampIso: new Date(Date.now() - 20_000).toISOString(),
      timeHms: '09:41:05',
      sessionTag: 'sess_8f3a91c04b12',
      event: 'IDLE_SETTLE',
      maWindowSize: 4,
      filteredScore: 0.33,
      rawScore: 0.52,
      scoreDelta: 0,
      spikeBypass: false,
      aboveHighThreshold: false,
      cpuMs: 3.4,
      wallMs: 18.2,
      fgDispatches: 1,
      netReqs: 1,
      estimatedMah: 0.0127,
    },
    {
      index: 5,
      timestampIso: new Date(Date.now() - 18_000).toISOString(),
      timeHms: '09:41:07',
      sessionTag: 'sess_8f3a91c04b12',
      event: 'IDLE_0T',
      maWindowSize: 4,
      filteredScore: 0.38,
      rawScore: 0.52,
      scoreDelta: 0,
      spikeBypass: false,
      aboveHighThreshold: false,
      cpuMs: 3.4,
      wallMs: 18.2,
      fgDispatches: 1,
      netReqs: 1,
      estimatedMah: 0.0127,
    },
  ]);
  bgWakeupCountRef.current = bgWakeupCount;
  fgDispatchCountRef.current = fgDispatchCount;
  const cachedSnapshotsRef = useRef<Record<string, CachedSnapshotEntry>>({
    sess_8f3a91c04b12: {
      cachedAtStr: formatFullTimestampMs(new Date(Date.now() - 18_500)),
      fiveHourQuota: '15%',
      fiveHourReset: '1h52m',
      weeklyLimit: '29%',
      weeklyReset: '23h52m',
      source: 'Cronet-PB',
    },
    sess_2d7e44b910ca: {
      cachedAtStr: formatFullTimestampMs(new Date(Date.now() - 42_000)),
      fiveHourQuota: '42%',
      fiveHourReset: '3h18m',
      weeklyLimit: '64%',
      weeklyReset: '4d12h',
      source: 'gRPC-PB',
    },
    sess_c91b05e781f4: {
      cachedAtStr: formatFullTimestampMs(new Date(Date.now() - 65_000)),
      fiveHourQuota: '84%',
      fiveHourReset: '28m',
      weeklyLimit: '92%',
      weeklyReset: '11h05m',
      source: 'StateFlow',
    },
  });

  const [devLogs, setDevLogs] = useState<Array<{
    id: string;
    timestamp: string;
    timeMs: string;
    eventType: DevEventType;
    sessionTag: string;
    detailZh: string;
    detailEn: string;
    level: 'info' | 'success' | 'warn' | 'event';
  }>>([
    {
      id: 'init-1',
      timestamp: '09:41:02',
      timeMs: '09:41:02.104',
      eventType: 'APP_OPEN',
      sessionTag: 'sess_8f3a91c04b12',
      detailZh: 'Gemini Activity.onCreate / onResume 前台激活。isForegroundActive=true，挂载 QuotaHudView(translationZ=12dp)，初始化轻量级事件刷新',
      detailEn: 'Gemini Activity.onCreate / onResume foreground wake. isForegroundActive=true, attached QuotaHudView(translationZ=12dp), triggered initial refresh',
      level: 'success',
    },
    {
      id: 'init-2',
      timestamp: '09:41:02',
      timeMs: '09:41:02.350',
      eventType: 'PROTO_SCAN',
      sessionTag: 'sess_8f3a91c04b12',
      detailZh: 'Cronet UrlRequest.onReadCompleted 出站头捕获: [__Secure-1PSID, X-Goog-AuthUser:0]。Protobuf 扫描命中双窗口: 5h=15% (1h52m), 每周=29% (0天23h)',
      detailEn: 'Cronet UrlRequest.onReadCompleted header captured: [__Secure-1PSID, X-Goog-AuthUser:0]. Protobuf scanned dual windows: 5h=15% (1h52m), Weekly=29% (0day23h)',
      level: 'info',
    },
    {
      id: 'init-3',
      timestamp: '09:41:07',
      timeMs: '09:41:07.355',
      eventType: 'BATTERY_IMPACT',
      sessionTag: 'sess_8f3a91c04b12',
      detailZh: '[零后台功耗基线] 累计后台线程唤醒=0 | 前台按需派发=1 | 线程池状态: FG_ON_DEMAND_ACTIVE(1) -> allowCoreThreadTimeOut(5s) -> IDLE_ZERO_THREADS(0 活跃线程)',
      detailEn: '[Zero-Background Baseline] Cumulative BG Thread Wakeups=0 | FG On-Demand Dispatches=1 | Pool State: FG_ON_DEMAND_ACTIVE(1) -> allowCoreThreadTimeOut(5s) -> IDLE_ZERO_THREADS(0 active threads)',
      level: 'info',
    },
  ]);

  const FOREGROUND_HEARTBEAT_INTERVAL_MS = 30_000;
  const lastQuotaUpdateAtRef = useRef<number>(Date.now());
  const heartbeatTimerRef = useRef<number | null>(null);
  const heartbeatReplayTimerRef = useRef<number | null>(null);
  const isGeminiForegroundRef = useRef<boolean>(isGeminiForeground);
  const isZhRef = useRef<boolean>(uiLang === 'zh');

  const logDevEvent = (
    eventType: DevEventType,
    sessionTag: string,
    detailZh: string,
    detailEn: string,
    level: 'info' | 'success' | 'warn' | 'event' = 'event'
  ) => {
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const padMs = (n: number) => String(n).padStart(3, '0');
    const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const timeMsStr = `${timeStr}.${padMs(d.getMilliseconds())}`;
    setDevLogs((prev) => [
      {
        id: `log-${Date.now()}-${Math.random().toString(36).substring(2, 6)}`,
        timestamp: timeStr,
        timeMs: timeMsStr,
        eventType,
        sessionTag,
        detailZh,
        detailEn,
        level,
      },
      ...prev.slice(0, 49),
    ]);
  };

  const hudCapsuleRef = useRef<HTMLDivElement | null>(null);
  const hudRippleRef = useRef<HTMLSpanElement | null>(null);
  const hudRippleTimerRef = useRef<number | null>(null);
  const [hudTapRipple, setHudTapRipple] = useState<{
    id: number;
    x: number;
    y: number;
    size: number;
  } | null>(null);
  const bar5hRef = useRef<HTMLDivElement | null>(null);
  const barWeeklyRef = useRef<HTMLDivElement | null>(null);
  const settingsBar5hRef = useRef<HTMLDivElement | null>(null);
  const settingsBarWeeklyRef = useRef<HTMLDivElement | null>(null);

  const HUD_FRAME_SMOOTH_OFFSET_MS = 8;
  const HUD_TOUCH_JITTER_DEADBAND_PX = 1.1;
  const HUD_TOUCH_SAMPLE_WINDOW_MS = 8;
  const HUD_MAGNET_EDGE_THRESHOLD_PX = 48;

  const [hudDockedEdge, setHudDockedEdge] = useState<HudDockEdge>('NONE');
  const [hudDragEdgePreview, setHudDragEdgePreview] = useState<HudDockEdge>('NONE');
  const hudDockedEdgeRef = useRef<HudDockEdge>('NONE');
  hudDockedEdgeRef.current = hudDockedEdge;
  const prevHudDockEdgeRef = useRef<HudDockEdge>('NONE');
  const hudPosInitializedRef = useRef<boolean>(false);

  const hudPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const hudAnimRafRef = useRef<number | null>(null);
  const dragRef = useRef<{
    startX: number;
    startY: number;
    origX: number;
    origY: number;
    rawX: number;
    pointerLocalX: number;
    intendedDock: HudDockEdge;
    filteredX: number;
    filteredY: number;
    targetX: number;
    targetY: number;
    lastClientX: number;
    lastClientY: number;
    lastTimeMs: number;
    lastSampleTimeMs: number;
    vx: number;
    vy: number;
    moved: boolean;
    pointerDown: boolean;
  }>({
    startX: 0,
    startY: 0,
    origX: 0,
    origY: 0,
    rawX: 0,
    pointerLocalX: 0,
    intendedDock: 'NONE',
    filteredX: 0,
    filteredY: 0,
    targetX: 0,
    targetY: 0,
    lastClientX: 0,
    lastClientY: 0,
    lastTimeMs: 0,
    lastSampleTimeMs: 0,
    vx: 0,
    vy: 0,
    moved: false,
    pointerDown: false,
  });

  const isZh = uiLang === 'zh';

  const filteredFiles = useMemo(() => {
    const q = fileQuery.trim().toLowerCase();
    if (!q) return PROJECT_FILES;
    return PROJECT_FILES.filter(
      (f) => f.path.toLowerCase().includes(q) || f.label.toLowerCase().includes(q)
    );
  }, [fileQuery]);

  const currentFile = useMemo(
    () => PROJECT_FILES.find((f) => f.path === selectedPath) ?? PROJECT_FILES[0],
    [selectedPath]
  );

  const activeSession = useMemo(
    () => ACCOUNT_SESSIONS.find((s) => s.id === selectedAccountId) ?? ACCOUNT_SESSIONS[0],
    [selectedAccountId]
  );
  const activeSessionRef = useRef<SimulatedAccountSession>(activeSession);
  isGeminiForegroundRef.current = isGeminiForeground;
  isZhRef.current = isZh;
  activeSessionRef.current = activeSession;

  const visibleDevLogs = useMemo(() => {
    if (consoleFilter === 'ZERO_GUARD') {
      return devLogs.filter((l) => l.eventType === 'ZERO_GUARD');
    }
    if (consoleFilter === 'LINK_ANOMALY') {
      return devLogs.filter((l) => l.eventType === 'LINK_ANOMALY');
    }
    if (consoleFilter === 'BATTERY_IMPACT') {
      return devLogs.filter((l) => l.eventType === 'BATTERY_IMPACT');
    }
    return devLogs;
  }, [devLogs, consoleFilter]);

  const recordBatteryImpactEvent = (
    sessionTag: string,
    phase: 'FG_DISPATCH' | 'FG_SETTLE_IDLE' | 'BG_SLEEP_PURGE' | 'HEARTBEAT_REPLAY',
    reasonTag: string
  ) => {
    lastEnergyEventTagRef.current = reasonTag;
    if (phase === 'FG_DISPATCH' || phase === 'HEARTBEAT_REPLAY') {
      const nextFg = fgDispatchCountRef.current + 1;
      fgDispatchCountRef.current = nextFg;
      setFgDispatchCount(nextFg);
      setEnergyCpuMs((v) => Math.round((v + (phase === 'HEARTBEAT_REPLAY' ? 2.1 : 1.6)) * 10) / 10);
      setEnergyWallMs((v) => Math.round((v + (phase === 'HEARTBEAT_REPLAY' ? 14.5 : 9.8)) * 10) / 10);
      setEnergyHookEvents((v) => v + 6);
      setEnergyNetReqs((v) => v + 1);
      setEnergyNetBytes((v) => v + (phase === 'HEARTBEAT_REPLAY' ? 890 : 1240));
      const prevThreads = activePoolThreadsRef.current;
      const nextThreads = prevThreads + 1;
      activePoolThreadsRef.current = nextThreads;
      setActivePoolThreads(nextThreads);
      setPoolStateLabel('FG_ON_DEMAND_ACTIVE');
      setBatteryImpactCount((c) => c + 1);
      logDevEvent(
        'BATTERY_IMPACT',
        sessionTag,
        `[线程池按需唤醒 · ${reasonTag}] 累计后台线程唤醒=${bgWakeupCountRef.current} | 前台按需派发=${nextFg} | 活跃线程 ${prevThreads} -> ${nextThreads} (${
          nextThreads > 1 ? '并发突发 MULTI_THREAD_BURST' : 'FG_ON_DEMAND_ACTIVE, keepAlive=5s'
        })`,
        `[On-Demand Pool Wake · ${reasonTag}] Cumulative BG Wakeups=${bgWakeupCountRef.current} | FG Dispatches=${nextFg} | Active Threads ${prevThreads} -> ${nextThreads} (${
          nextThreads > 1 ? 'MULTI_THREAD_BURST' : 'FG_ON_DEMAND_ACTIVE daemon, keepAlive=5s'
        })`,
        nextThreads > 1 ? 'warn' : 'info'
      );
    } else if (phase === 'FG_SETTLE_IDLE') {
      setEnergyCpuMs((v) => Math.round((v + 0.7) * 10) / 10);
      setEnergyWallMs((v) => Math.round((v + 4.2) * 10) / 10);
      setEnergyHookEvents((v) => v + 3);
      const prevThreads = activePoolThreadsRef.current;
      const nextThreads = Math.max(0, prevThreads - 1);
      activePoolThreadsRef.current = nextThreads;
      setActivePoolThreads(nextThreads);
      if (nextThreads === 0) {
        setPoolStateLabel('IDLE_ZERO_THREADS');
      }
      setBatteryImpactCount((c) => c + 1);
      logDevEvent(
        'BATTERY_IMPACT',
        sessionTag,
        `[按需任务完成 · ${reasonTag}] 累计后台线程唤醒=${bgWakeupCountRef.current} | 前台按需派发=${fgDispatchCountRef.current} | 活跃线程 ${prevThreads} -> ${nextThreads} (${
          nextThreads === 0 ? 'allowCoreThreadTimeOut(5s) -> IDLE_ZERO_THREADS' : '仍有并发任务运行中'
        })`,
        `[On-Demand Task Settled · ${reasonTag}] Cumulative BG Wakeups=${bgWakeupCountRef.current} | FG Dispatches=${fgDispatchCountRef.current} | Active Threads ${prevThreads} -> ${nextThreads} (${
          nextThreads === 0 ? 'allowCoreThreadTimeOut(5s) -> IDLE_ZERO_THREADS' : 'concurrent tasks still draining'
        })`,
        nextThreads === 0 ? 'success' : 'info'
      );
    } else {
      activePoolThreadsRef.current = 0;
      setActivePoolThreads(0);
      setPoolStateLabel('SLEEP_PURGED');
      setEnergyBgSuppressed((v) => v + 1);
      setBatteryImpactCount((c) => c + 1);
      logDevEvent(
        'BATTERY_IMPACT',
        sessionTag,
        `[零后台休眠清零 · ${reasonTag}] 累计后台线程唤醒=${bgWakeupCountRef.current} (拦截非UI守护进程 :interactor/:gms) | 队列已清空并调用 purge() -> SLEEP_PURGED(0 活跃线程, 0 后台定时器)`,
        `[Zero-Background Sleep Purge · ${reasonTag}] Cumulative BG Thread Wakeups=${bgWakeupCountRef.current} (:interactor/:gms daemons skipped) | Queue drained & purge() -> SLEEP_PURGED(0 active threads, 0 bg timers)`,
        'success'
      );
    }
  };

  const estimatedEnergyMah = useMemo(() => {
    const val = energyCpuMs * 0.00018 + energyNetReqs * 0.012 + (energyNetBytes / 1_048_576) * 0.05;
    return Math.round(val * 10000) / 10000;
  }, [energyCpuMs, energyNetReqs, energyNetBytes]);

  const energyImpactScore = useMemo(() => {
    return Math.min(
      100,
      Math.round((energyCpuMs / 50 + energyNetReqs * 0.4 + fgDispatchCount * 0.05) * 100) / 100
    );
  }, [energyCpuMs, energyNetReqs, fgDispatchCount]);

  const HEARTBEAT_ENERGY_SURGE_DELTA = 15;
  const ENERGY_TREND_WINDOW_MS = 5 * 60 * 1000;
  const ENERGY_TREND_HISTORY_MAX_MS = 15 * 60 * 1000;
  const ENERGY_MA_WINDOW_SIZE = 4;
  const ENERGY_SPIKE_SENSITIVITY_DELTA = 5.0;
  latestEnergyScoreRef.current = energyImpactScore;
  const highThresholdMountedRef = useRef<boolean>(false);
  const wasHighBatteryImpactRef = useRef<boolean>(false);
  const suppressNextThresholdCrossLogRef = useRef<boolean>(false);

  const computeSpikeAwareMovingAverage = (rawScore: number) => {
    const prevWindow = energyMaWindowRef.current;
    const prevFiltered =
      prevWindow.length > 0
        ? prevWindow.reduce((sum, val) => sum + val, 0) / prevWindow.length
        : rawScore;
    const jumpDelta = Math.abs(rawScore - prevFiltered);
    const spikeBypass =
      jumpDelta >= ENERGY_SPIKE_SENSITIVITY_DELTA ||
      (rawScore >= highBatteryImpactThreshold && prevFiltered < highBatteryImpactThreshold);

    const nextWindow = spikeBypass
      ? [rawScore]
      : [...prevWindow.slice(-(ENERGY_MA_WINDOW_SIZE - 1)), rawScore];
    energyMaWindowRef.current = nextWindow;

    const avg = nextWindow.reduce((sum, val) => sum + val, 0) / nextWindow.length;
    return {
      filteredScore: Math.round(avg * 100) / 100,
      spikeBypass,
    };
  };

  const energyImpactRating = useMemo(() => {
    const minimalCutoff = Math.min(5, Math.max(1, Math.round(highBatteryImpactThreshold * 0.25)));
    if (energyImpactScore < minimalCutoff) return 'Minimal';
    if (energyImpactScore < highBatteryImpactThreshold) return 'Low';
    return 'High';
  }, [energyImpactScore, highBatteryImpactThreshold]);

  const isHighBatteryImpact = energyImpactScore >= highBatteryImpactThreshold;

  useEffect(() => {
    if (!highThresholdMountedRef.current) {
      highThresholdMountedRef.current = true;
      wasHighBatteryImpactRef.current = isHighBatteryImpact;
      return;
    }
    const prev = wasHighBatteryImpactRef.current;
    wasHighBatteryImpactRef.current = isHighBatteryImpact;
    if (isHighBatteryImpact && !prev) {
      if (suppressNextThresholdCrossLogRef.current) {
        suppressNextThresholdCrossLogRef.current = false;
        return;
      }
      const sess = activeSessionRef.current.sessionTag;
      setBatteryImpactCount((c) => c + 1);
      logDevEvent(
        'BATTERY_IMPACT',
        sess,
        `[高能耗阈值告警 · >=${highBatteryImpactThreshold}] 当前 Energy Impact Score (${energyImpactScore}) 已超越用户设定阈值 (>=${highBatteryImpactThreshold})`,
        `[High Battery Impact Alert · >=${highBatteryImpactThreshold}] Current Energy Impact Score (${energyImpactScore}) crossed user threshold (>=${highBatteryImpactThreshold})`,
        'warn'
      );
    } else if (!isHighBatteryImpact) {
      suppressNextThresholdCrossLogRef.current = false;
    }
  }, [isHighBatteryImpact, highBatteryImpactThreshold, energyImpactScore]);

  useEffect(() => {
    const normalized = clampHighBatteryThreshold(highBatteryImpactThreshold);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(HIGH_BATTERY_THRESHOLD_STORAGE_KEY, String(normalized));
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [highBatteryImpactThreshold]);

  useEffect(() => {
    const normalized = clampTrendConsecutiveThreshold(trendConsecutiveThreshold);
    const normalizedDelta = clampTrendMinDelta(trendMinDelta);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(TREND_CONSECUTIVE_STORAGE_KEY, String(normalized));
        window.localStorage.setItem(TREND_MIN_DELTA_STORAGE_KEY, String(normalizedDelta));
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
    const nowTs = Date.now();
    const prunedHistory = energyTrendWindowRef.current.filter(
      (sample) => nowTs - sample.ts <= ENERGY_TREND_HISTORY_MAX_MS
    );
    energyTrendWindowRef.current = prunedHistory;
    const chartWindowMs = trendChartWindowMinutesRef.current * 60 * 1000;
    const visibleChartSamples = prunedHistory.filter(
      (sample) => nowTs - sample.ts <= chartWindowMs
    );
    setHighUsageTrendChartHistory(
      buildTrendWindowChartSeries(visibleChartSamples, normalized, normalizedDelta)
    );

    const pruned = prunedHistory.filter(
      (sample) => nowTs - sample.ts <= ENERGY_TREND_WINDOW_MS
    );

    let streak = 0;
    let startIdx = Math.max(0, pruned.length - 1);
    for (let i = pruned.length - 1; i > 0; i--) {
      const stepDelta = Math.round((pruned[i].score - pruned[i - 1].score) * 100) / 100;
      if (stepDelta >= normalizedDelta) {
        streak += 1;
        startIdx = i - 1;
      } else {
        break;
      }
    }
    if (!highUsageTrendEnabled) {
      highUsageTrendAlertedStreakRef.current = 0;
      setHighUsageTrendAlert(null);
      setTrendAlertRemainingSec(null);
      return;
    }
    if (streak < normalized) {
      highUsageTrendAlertedStreakRef.current = 0;
      setHighUsageTrendAlert((prev) => (prev && prev.consecutiveIncreases < normalized ? null : prev));
    } else if (pruned.length > 0) {
      const startSample = pruned[startIdx];
      const latestSample = pruned[pruned.length - 1];
      const cooldownMs = clampTrendNotificationDelaySec(trendNotificationDelaySecRef.current) * 1000;
      const isSameStreakInCooldown =
        cooldownMs > 0 &&
        lastTrendAlertStreakStartTsRef.current === startSample.ts &&
        nowTs - lastTrendAlertTriggeredAtMsRef.current < cooldownMs;

      if (streak > highUsageTrendAlertedStreakRef.current) {
        highUsageTrendAlertedStreakRef.current = streak;
        if (isSameStreakInCooldown) {
          return;
        }
        lastTrendAlertTriggeredAtMsRef.current = nowTs;
        lastTrendAlertStreakStartTsRef.current = startSample.ts;

        const delta = Math.round((latestSample.score - startSample.score) * 100) / 100;
        const windowSec = Math.max(1, Math.round((nowTs - startSample.ts) / 1000));
        const timeMs = formatFullTimestampMs(new Date(nowTs));
        const sess = activeSessionRef.current.sessionTag;
        const trailEvents = pruned.slice(startIdx).map((s) => s.event);
        const spikeSlice = pruned.slice(Math.max(0, startIdx - 1));
        const spikeScores = buildTrendSpikePoints(spikeSlice);
        setHighUsageTrendAlert((prev) => ({
          consecutiveIncreases: streak,
          startScore: startSample.score,
          curScore: latestSample.score,
          delta,
          windowSec,
          timeMs,
          sessionTag: sess,
          events: trailEvents,
          scores: spikeScores,
          triggeredAtMs: prev ? prev.triggeredAtMs : nowTs,
        }));
        const highThresholdAtTrigger = highBatteryImpactThresholdRef.current;
        const wasHighBatteryImpact = latestSample.score >= highThresholdAtTrigger;
        const confidence = computeTriggerConfidenceFromWindow(pruned, nowTs);
        const streakDurationMs = Math.max(0, nowTs - startSample.ts);
        const streakStartTimeMs = formatFullTimestampMs(new Date(startSample.ts));
        setHighUsageTrendOccurrences((prev) => [
          {
            id: `trend-${nowTs}-${Math.random().toString(36).slice(2, 7)}`,
            consecutiveIncreases: streak,
            thresholdAtTrigger: normalized,
            startScore: startSample.score,
            curScore: latestSample.score,
            delta,
            windowSec,
            timeMs,
            sessionTag: sess,
            events: trailEvents,
            scores: spikeScores,
            triggeredAtMs: nowTs,
            wasHighBatteryImpact,
            highBatteryThresholdAtTrigger: highThresholdAtTrigger,
            triggerConfidencePct: confidence.confidencePct,
            preceding30sEvents: confidence.eventCount30s,
            preceding30sDensityPerSec: confidence.densityPerSec,
            streakDurationMs,
            streakStartTimeMs,
            status: 'active' as const,
          },
          ...prev,
        ].slice(0, 20));
        playHighUsageTrendChime();
        if (trendEmailEnabledRef.current) {
          dispatchTrendEmailSummary({
            consecutiveIncreases: streak,
            thresholdAtTrigger: normalized,
            minDelta: normalizedDelta,
            startScore: startSample.score,
            curScore: latestSample.score,
            delta,
            windowSec,
            timeMs,
            sessionTag: sess,
            events: trailEvents,
            nowTs,
            isTest: false,
          });
        }
      }
    }
  }, [trendConsecutiveThreshold, trendMinDelta, highUsageTrendEnabled]);

  useEffect(() => {
    const syncChartWindow = () => {
      const nowTs = Date.now();
      const prunedHistory = energyTrendWindowRef.current.filter(
        (sample) => nowTs - sample.ts <= ENERGY_TREND_HISTORY_MAX_MS
      );
      energyTrendWindowRef.current = prunedHistory;
      const chartWindowMs = trendChartWindowMinutes * 60 * 1000;
      const visibleSamples = prunedHistory.filter(
        (sample) => nowTs - sample.ts <= chartWindowMs
      );
      setHighUsageTrendChartHistory(
        buildTrendWindowChartSeries(
          visibleSamples,
          clampTrendConsecutiveThreshold(trendConsecutiveThresholdRef.current),
          clampTrendMinDelta(trendMinDeltaRef.current)
        )
      );
    };

    syncChartWindow();
    const timer = window.setInterval(syncChartWindow, 15000);
    return () => window.clearInterval(timer);
  }, [trendChartWindowMinutes]);

  useEffect(() => {
    const normalizedSec = clampTrendAutoDismissSec(trendAutoDismissSec);
    const normalizedDelaySec = clampTrendNotificationDelaySec(trendNotificationDelaySec);
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          TREND_AUTO_DISMISS_ENABLED_STORAGE_KEY,
          String(trendAutoDismissEnabled)
        );
        window.localStorage.setItem(TREND_AUTO_DISMISS_SEC_STORAGE_KEY, String(normalizedSec));
        window.localStorage.setItem(
          TREND_NOTIFICATION_DELAY_STORAGE_KEY,
          String(normalizedDelaySec)
        );
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [trendAutoDismissEnabled, trendAutoDismissSec, trendNotificationDelaySec]);

  useEffect(() => {
    if (!highUsageTrendAlert || !trendAutoDismissEnabled) {
      setTrendAlertRemainingSec(null);
      return;
    }
    const durationMs = clampTrendAutoDismissSec(trendAutoDismissSec) * 1000;
    const deadlineMs = highUsageTrendAlert.triggeredAtMs + durationMs;

    const tick = () => {
      const remainingMs = deadlineMs - Date.now();
      if (remainingMs <= 0) {
        setTrendAlertRemainingSec(null);
        setHighUsageTrendAlert(null);
        return false;
      }
      setTrendAlertRemainingSec(Math.ceil(remainingMs / 1000));
      return true;
    };

    if (!tick()) return;
    const intervalId = window.setInterval(() => {
      if (!tick()) {
        window.clearInterval(intervalId);
      }
    }, 250);
    return () => window.clearInterval(intervalId);
  }, [highUsageTrendAlert, trendAutoDismissEnabled, trendAutoDismissSec]);

  useEffect(() => {
    if (trendOccurrenceTimeRange === 'ALL' || highUsageTrendOccurrences.length === 0) return;
    const id = window.setInterval(() => {
      setTrendRangeTick((t) => t + 1);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [trendOccurrenceTimeRange, highUsageTrendOccurrences.length]);

  const filteredTrendOccurrences = useMemo(() => {
    if (trendOccurrenceTimeRange === 'ALL') return highUsageTrendOccurrences;
    const windowMs =
      trendOccurrenceTimeRange === '15M'
        ? 15 * 60 * 1000
        : trendOccurrenceTimeRange === '1H'
          ? 60 * 60 * 1000
          : trendOccurrenceTimeRange === '6H'
            ? 6 * 60 * 60 * 1000
            : 24 * 60 * 60 * 1000;
    const cutoff = Date.now() - windowMs;
    return highUsageTrendOccurrences.filter((occ) => occ.triggeredAtMs >= cutoff);
  }, [highUsageTrendOccurrences, trendOccurrenceTimeRange, trendRangeTick]);

  useEffect(() => {
    if (activeView !== 'trend_analysis' || trendAnalysisDateRange === 'ALL') return;
    const id = window.setInterval(() => {
      setTrendAnalysisRangeTick((t) => t + 1);
    }, 15_000);
    return () => window.clearInterval(id);
  }, [activeView, trendAnalysisDateRange]);

  const trendAnalysisModel = useMemo(() => {
    const timeline = fullEnergyTimelineRef.current;
    const minDelta = clampTrendMinDelta(trendMinDelta);
    const streakTarget = clampTrendConsecutiveThreshold(trendConsecutiveThreshold);

    const parsedTimestamps = timeline.map((entry) => {
      const parsed = Date.parse(entry.timestampIso);
      return Number.isFinite(parsed) ? parsed : 0;
    });

    const cutoffMs =
      trendAnalysisDateRange === 'ALL'
        ? null
        : Date.now() -
          (trendAnalysisDateRange === '1H'
            ? 60 * 60 * 1000
            : trendAnalysisDateRange === '6H'
              ? 6 * 60 * 60 * 1000
              : 24 * 60 * 60 * 1000);

    const dateRangeOccurrences =
      cutoffMs === null
        ? highUsageTrendOccurrences
        : highUsageTrendOccurrences.filter((occ) => occ.triggeredAtMs >= cutoffMs);

    const archiveAuditCounts = dateRangeOccurrences.reduce(
      (acc, occ) => {
        if (occ.status === 'archived') {
          acc.archived += 1;
        } else {
          acc.active += 1;
        }
        acc.total += 1;
        return acc;
      },
      { active: 0, archived: 0, total: 0 }
    );

    const matchesStatusFilter = (occ: HighUsageTrendOccurrence): boolean =>
      trendAuditStatusFilter === 'ALL'
        ? true
        : trendAuditStatusFilter === 'archived'
          ? occ.status === 'archived'
          : occ.status !== 'archived';

    const statusFilteredOccurrences =
      trendAuditStatusFilter === 'ALL'
        ? dateRangeOccurrences
        : dateRangeOccurrences.filter(matchesStatusFilter);

    const confidenceCounts = {
      high: 0,
      medium: 0,
      low: 0,
    };
    const streakDurationCounts = {
      short: 0,
      medium: 0,
      long: 0,
    };
    const matchesConfidenceFilter = (pct: number): boolean =>
      pct >= 80
        ? trendConfidenceFilter.high
        : pct >= 55
          ? trendConfidenceFilter.medium
          : trendConfidenceFilter.low;
    const matchesStreakDurationFilter = (durationMs: number): boolean => {
      const tier = classifyStreakDurationTier(durationMs);
      return tier === 'short'
        ? trendStreakDurationFilter.short
        : tier === 'medium'
          ? trendStreakDurationFilter.medium
          : trendStreakDurationFilter.long;
    };
    const matchesOccurrenceFilters = (occ: HighUsageTrendOccurrence): boolean =>
      matchesStatusFilter(occ) &&
      matchesConfidenceFilter(occ.triggerConfidencePct) &&
      matchesStreakDurationFilter(occ.streakDurationMs);

    for (const occ of statusFilteredOccurrences) {
      if (occ.triggerConfidencePct >= 80) {
        confidenceCounts.high += 1;
      } else if (occ.triggerConfidencePct >= 55) {
        confidenceCounts.medium += 1;
      } else {
        confidenceCounts.low += 1;
      }
    }

    const allStatusEnabled = trendAuditStatusFilter === 'ALL';
    const allConfidenceEnabled =
      trendConfidenceFilter.high && trendConfidenceFilter.medium && trendConfidenceFilter.low;
    const allDurationEnabled =
      trendStreakDurationFilter.short &&
      trendStreakDurationFilter.medium &&
      trendStreakDurationFilter.long;
    const confidenceFilteredOccurrences = allConfidenceEnabled
      ? statusFilteredOccurrences
      : statusFilteredOccurrences.filter((occ) => matchesConfidenceFilter(occ.triggerConfidencePct));
    for (const occ of confidenceFilteredOccurrences) {
      const durationTier = classifyStreakDurationTier(occ.streakDurationMs);
      streakDurationCounts[durationTier] += 1;
    }
    const rangeOccurrences = allDurationEnabled
      ? confidenceFilteredOccurrences
      : confidenceFilteredOccurrences.filter((occ) =>
          matchesStreakDurationFilter(occ.streakDurationMs)
        );

    type TrendOccurrenceItem = (typeof highUsageTrendOccurrences)[number];
    const matchedOccByTimelinePos = new Map<number, TrendOccurrenceItem>();
    const filteredOutTriggerPositions = new Set<number>();
    const assignedTimelinePositions = new Set<number>();

    for (const occ of dateRangeOccurrences) {
      let bestPos = -1;
      let bestDist = Infinity;
      const lastEvent = occ.events[occ.events.length - 1];
      for (let i = 0; i < timeline.length; i++) {
        if (assignedTimelinePositions.has(i)) continue;
        if (cutoffMs !== null && parsedTimestamps[i] < cutoffMs) continue;
        const entry = timeline[i];
        const tsDist = Math.abs(parsedTimestamps[i] - occ.triggeredAtMs);
        if (tsDist > ENERGY_TREND_WINDOW_MS) continue;
        const scoreMatch = Math.abs(entry.rawScore - occ.curScore) < 0.015;
        const eventMatch = !lastEvent || entry.event === lastEvent;
        const penalty = (scoreMatch ? 0 : 100_000) + (eventMatch ? 0 : 25_000) + tsDist;
        if (penalty < bestDist) {
          bestDist = penalty;
          bestPos = i;
        }
      }
      if (bestPos >= 0) {
        assignedTimelinePositions.add(bestPos);
        if (matchesOccurrenceFilters(occ)) {
          matchedOccByTimelinePos.set(bestPos, occ);
        } else {
          filteredOutTriggerPositions.add(bestPos);
        }
      }
    }

    let runningStreak = 0;
    const timeLabelByIndex = new Map<number, string>();
    const eventStatsMap = new Map<
      string,
      {
        event: string;
        totalCount: number;
        streakStepCount: number;
        triggerInvolvementCount: number;
        triggerDurationSumMs: number;
        triggerDurationCount: number;
        deltaSum: number;
        maxDelta: number;
      }
    >();

    const allComputedPoints = timeline.map((entry, idx) => {
      const prev = idx > 0 ? timeline[idx - 1] : null;
      const stepDelta = prev
        ? Math.round((entry.rawScore - prev.rawScore) * 100) / 100
        : 0;
      const isResetEvent = entry.event === 'RESET' || entry.event === 'STREAK_RESET';
      if (isResetEvent) {
        runningStreak = 0;
      } else if (prev && stepDelta >= minDelta) {
        runningStreak += 1;
      } else if (prev && entry.rawScore !== prev.rawScore) {
        runningStreak = 0;
      }

      const matchedOcc = matchedOccByTimelinePos.get(idx) ?? null;
      const isRuleTrigger =
        highUsageTrendEnabled && runningStreak >= streakTarget && !isResetEvent;
      const isTriggerPoint =
        Boolean(matchedOcc) ||
        (!filteredOutTriggerPositions.has(idx) &&
          allStatusEnabled &&
          allConfidenceEnabled &&
          allDurationEnabled &&
          highUsageTrendEnabled &&
          runningStreak === streakTarget &&
          !isResetEvent);

      return {
        pos: idx,
        tsMs: parsedTimestamps[idx],
        hasPrev: Boolean(prev),
        isResetEvent,
        index: entry.index,
        timeHms: entry.timeHms,
        timestampIso: entry.timestampIso,
        sessionTag: entry.sessionTag,
        event: entry.event,
        filteredScore: entry.filteredScore,
        rawScore: entry.rawScore,
        stepDelta,
        spikeBypass: entry.spikeBypass,
        aboveHighThreshold:
          entry.rawScore >= highBatteryImpactThreshold ||
          entry.filteredScore >= highBatteryImpactThreshold,
        cpuMs: entry.cpuMs,
        netReqs: entry.netReqs,
        streak: runningStreak,
        matchedOccurrence: matchedOcc,
        isTriggerPoint,
        isRuleTrigger,
        isStreakStep: !isResetEvent && Boolean(prev) && stepDelta >= minDelta,
        matchesEventFilter:
          trendAnalysisEventFilter === 'ALL' || entry.event === trendAnalysisEventFilter,
      };
    });

    const TRIGGER_FREQ_MA_WINDOW = 5;
    const TRIGGER_FREQ_SMOOTH_WINDOW = 3;
    const rawWindowFreqPcts = allComputedPoints.map((_, idx) => {
      const startIdx = Math.max(0, idx - (TRIGGER_FREQ_MA_WINDOW - 1));
      let trigCount = 0;
      for (let j = startIdx; j <= idx; j++) {
        if (allComputedPoints[j].isTriggerPoint) {
          trigCount += 1;
        }
      }
      return {
        trigCount,
        rawPct: (trigCount / TRIGGER_FREQ_MA_WINDOW) * 100,
      };
    });

    const enrichedComputedPoints = allComputedPoints.map((pt, idx) => {
      let smoothSum = 0;
      for (let k = 0; k < TRIGGER_FREQ_SMOOTH_WINDOW; k++) {
        const lookbackIdx = idx - k;
        if (lookbackIdx >= 0) {
          smoothSum += rawWindowFreqPcts[lookbackIdx].rawPct;
        }
      }
      const triggerFreqMaPct = Math.min(
        100,
        Math.round((smoothSum / TRIGGER_FREQ_SMOOTH_WINDOW) * 10) / 10
      );
      let triggerClusterCount5m = 0;
      for (let j = idx; j >= 0; j--) {
        if (pt.tsMs - allComputedPoints[j].tsMs > ENERGY_TREND_WINDOW_MS) {
          break;
        }
        if (allComputedPoints[j].isTriggerPoint) {
          triggerClusterCount5m += 1;
        }
      }
      const triggerClusterPerMin = Math.round((triggerClusterCount5m / 5) * 100) / 100;
      return {
        ...pt,
        triggerWindowCount: rawWindowFreqPcts[idx].trigCount,
        triggerFreqMaPct,
        triggerClusterCount5m,
        triggerClusterPerMin,
      };
    });

    const points =
      cutoffMs === null
        ? enrichedComputedPoints
        : enrichedComputedPoints.filter((pt) => pt.tsMs >= cutoffMs);

    const peakTriggerFreqMaPct = points.reduce(
      (max, pt) => (pt.triggerFreqMaPct > max ? pt.triggerFreqMaPct : max),
      0
    );

    for (const pt of points) {
      timeLabelByIndex.set(pt.index, pt.timeHms);
      const stat = eventStatsMap.get(pt.event) ?? {
        event: pt.event,
        totalCount: 0,
        streakStepCount: 0,
        triggerInvolvementCount: 0,
        triggerDurationSumMs: 0,
        triggerDurationCount: 0,
        deltaSum: 0,
        maxDelta: 0,
      };
      stat.totalCount += 1;
      if (pt.isStreakStep) {
        stat.streakStepCount += 1;
      }
      stat.deltaSum += pt.stepDelta;
      if (pt.stepDelta > stat.maxDelta) {
        stat.maxDelta = pt.stepDelta;
      }
      eventStatsMap.set(pt.event, stat);
    }

    for (const occ of rangeOccurrences) {
      const uniqueEvents = Array.from(new Set(occ.events));
      const safeDurMs = Math.max(0, Number(occ.streakDurationMs) || 0);
      for (const ev of uniqueEvents) {
        const stat = eventStatsMap.get(ev);
        if (stat) {
          stat.triggerInvolvementCount += 1;
          stat.triggerDurationSumMs += safeDurMs;
          stat.triggerDurationCount += 1;
        }
      }
    }

    const corridors: Array<{
      id: string;
      x1: number;
      x2: number;
      occ: TrendOccurrenceItem;
    }> = [];

    const firstVisibleIndex = points[0]?.index;
    matchedOccByTimelinePos.forEach((occ, pos) => {
      const startPos = Math.max(0, pos - Math.max(1, occ.consecutiveIncreases));
      const rawX1 = timeline[startPos]?.index;
      const x2 = timeline[pos]?.index;
      if (rawX1 !== undefined && x2 !== undefined && firstVisibleIndex !== undefined) {
        const x1 = Math.max(firstVisibleIndex, rawX1);
        corridors.push({ id: occ.id, x1, x2, occ });
      }
    });

    const eventStats = Array.from(eventStatsMap.values())
      .map((s) => ({
        ...s,
        avgDelta: s.totalCount > 0 ? Math.round((s.deltaSum / s.totalCount) * 100) / 100 : 0,
        avgStreakDurationMs:
          s.triggerDurationCount > 0
            ? Math.round(s.triggerDurationSumMs / s.triggerDurationCount)
            : 0,
      }))
      .sort(
        (a, b) =>
          b.triggerInvolvementCount - a.triggerInvolvementCount ||
          b.streakStepCount - a.streakStepCount ||
          b.maxDelta - a.maxDelta ||
          b.totalCount - a.totalCount
      );

    const distinctEvents = Array.from(new Set(points.map((p) => p.event)));
    const topCorrelatedEvent =
      eventStats.find((s) => s.triggerInvolvementCount > 0 || s.streakStepCount > 0) ?? null;

    const triggerSeriesIndices = new Set<number>();
    for (const corridor of corridors) {
      for (const pt of points) {
        if (
          pt.index === corridor.x2 ||
          (pt.index > corridor.x1 && pt.index <= corridor.x2 && pt.isStreakStep)
        ) {
          triggerSeriesIndices.add(pt.index);
        }
      }
    }
    for (const pt of points) {
      if (pt.isTriggerPoint) {
        triggerSeriesIndices.add(pt.index);
      }
    }

    const totalSampleCount = points.length;
    const totalTriggerSampleCount = points.reduce(
      (sum, pt) => sum + (triggerSeriesIndices.has(pt.index) ? 1 : 0),
      0
    );

    const eventCorrelationAccum = new Map<
      string,
      {
        event: string;
        sampleCount: number;
        coTriggerCount: number;
        triggerDeltaSum: number;
        deltaSum: number;
        maxDelta: number;
      }
    >();

    for (const pt of points) {
      const isTrigSample = triggerSeriesIndices.has(pt.index);
      const bucket = eventCorrelationAccum.get(pt.event) ?? {
        event: pt.event,
        sampleCount: 0,
        coTriggerCount: 0,
        triggerDeltaSum: 0,
        deltaSum: 0,
        maxDelta: 0,
      };
      bucket.sampleCount += 1;
      bucket.deltaSum += pt.stepDelta;
      if (pt.stepDelta > bucket.maxDelta) {
        bucket.maxDelta = pt.stepDelta;
      }
      if (isTrigSample) {
        bucket.coTriggerCount += 1;
        bucket.triggerDeltaSum += pt.stepDelta;
      }
      eventCorrelationAccum.set(pt.event, bucket);
    }

    const eventTriggerCorrelations = Array.from(eventCorrelationAccum.values())
      .map((item) => {
        const n = totalSampleCount;
        const nx = item.sampleCount;
        const ny = totalTriggerSampleCount;
        const nxy = item.coTriggerCount;
        const denomSq = nx * (n - nx) * ny * (n - ny);
        const hasValidR = n >= 3 && denomSq > 0;
        const rawR = hasValidR ? (n * nxy - nx * ny) / Math.sqrt(denomSq) : 0;
        const pearsonR = Math.max(-1, Math.min(1, rawR));
        const avgDelta = nx > 0 ? Math.round((item.deltaSum / nx) * 100) / 100 : 0;
        const avgTriggerSpikeDelta =
          nxy > 0 ? Math.round((item.triggerDeltaSum / nxy) * 100) / 100 : avgDelta;
        const strength: 'strong' | 'moderate' | 'weak' | 'inverse' | 'none' = !hasValidR
          ? 'none'
          : pearsonR >= 0.5
            ? 'strong'
            : pearsonR >= 0.25
              ? 'moderate'
              : pearsonR > 0.05
                ? 'weak'
                : pearsonR <= -0.05
                  ? 'inverse'
                  : 'none';
        return {
          event: item.event,
          sampleCount: nx,
          coTriggerCount: nxy,
          pearsonR,
          hasValidR,
          avgDelta,
          avgTriggerSpikeDelta,
          maxDelta: item.maxDelta,
          strength,
        };
      })
      .sort((a, b) => {
        const scoreA = a.hasValidR ? a.pearsonR : -2;
        const scoreB = b.hasValidR ? b.pearsonR : -2;
        if (Math.abs(scoreB - scoreA) > 1e-6) return scoreB - scoreA;
        if (b.maxDelta !== a.maxDelta) return b.maxDelta - a.maxDelta;
        if (b.coTriggerCount !== a.coTriggerCount) return b.coTriggerCount - a.coTriggerCount;
        return b.sampleCount - a.sampleCount;
      });

    const primarySpikeCorrelation =
      eventTriggerCorrelations.find((c) => c.hasValidR) ?? eventTriggerCorrelations[0] ?? null;

    const hourlyDensity = Array.from({ length: 24 }, (_, hour) => ({
      hour,
      label: `${String(hour).padStart(2, '0')}:00`,
      rangeLabel: `${String(hour).padStart(2, '0')}:00–${String(hour).padStart(2, '0')}:59`,
      shortLabel: String(hour).padStart(2, '0'),
      count: 0,
      highImpactCount: 0,
      confidenceSum: 0,
      avgConfidencePct: 0,
      latestOccId: null as string | null,
      latestTimeMs: null as string | null,
      intensityLevel: 0 as 0 | 1 | 2 | 3 | 4,
    }));

    for (const occ of rangeOccurrences) {
      const hour = new Date(occ.triggeredAtMs).getHours();
      const bucket = hourlyDensity[hour];
      if (!bucket) continue;
      bucket.count += 1;
      if (occ.wasHighBatteryImpact ?? occ.curScore >= highBatteryImpactThreshold) {
        bucket.highImpactCount += 1;
      }
      bucket.confidenceSum += occ.triggerConfidencePct;
      if (!bucket.latestOccId) {
        bucket.latestOccId = occ.id;
        bucket.latestTimeMs = occ.timeMs;
      }
    }

    let maxHourlyCount = 0;
    let activeHourCount = 0;
    let peakHourBucket: (typeof hourlyDensity)[number] | null = null;
    for (const bucket of hourlyDensity) {
      if (bucket.count > 0) {
        activeHourCount += 1;
        bucket.avgConfidencePct = Math.round(bucket.confidenceSum / bucket.count);
      }
      if (bucket.count > maxHourlyCount) {
        maxHourlyCount = bucket.count;
        peakHourBucket = bucket;
      }
    }

    if (maxHourlyCount > 0) {
      for (const bucket of hourlyDensity) {
        if (bucket.count === 0) {
          bucket.intensityLevel = 0;
        } else {
          const ratio = bucket.count / maxHourlyCount;
          bucket.intensityLevel =
            ratio <= 0.25 ? 1 : ratio <= 0.5 ? 2 : ratio <= 0.75 ? 3 : 4;
        }
      }
    }

    const tierAccum: Record<
      'short' | 'medium' | 'long',
      {
        count: number;
        durationSumMs: number;
        maxDurationMs: number;
        deltaSum: number;
        confidenceSum: number;
      }
    > = {
      short: { count: 0, durationSumMs: 0, maxDurationMs: 0, deltaSum: 0, confidenceSum: 0 },
      medium: { count: 0, durationSumMs: 0, maxDurationMs: 0, deltaSum: 0, confidenceSum: 0 },
      long: { count: 0, durationSumMs: 0, maxDurationMs: 0, deltaSum: 0, confidenceSum: 0 },
    };

    for (const occ of confidenceFilteredOccurrences) {
      const tier = classifyStreakDurationTier(occ.streakDurationMs);
      const safeDur = Math.max(0, Number(occ.streakDurationMs) || 0);
      const bucket = tierAccum[tier];
      bucket.count += 1;
      bucket.durationSumMs += safeDur;
      if (safeDur > bucket.maxDurationMs) {
        bucket.maxDurationMs = safeDur;
      }
      bucket.deltaSum += Number(occ.delta) || 0;
      bucket.confidenceSum += Number(occ.triggerConfidencePct) || 0;
    }

    const totalConfidenceFilteredOcc = confidenceFilteredOccurrences.length;
    const streakDurationBreakdown = (['short', 'medium', 'long'] as const).map((tier) => {
      const b = tierAccum[tier];
      return {
        tier,
        count: b.count,
        sharePct:
          totalConfidenceFilteredOcc > 0
            ? Math.round((b.count / totalConfidenceFilteredOcc) * 100)
            : 0,
        avgDurationMs: b.count > 0 ? Math.round(b.durationSumMs / b.count) : 0,
        maxDurationMs: b.maxDurationMs,
        avgDelta: b.count > 0 ? b.deltaSum / b.count : 0,
        avgConfidencePct: b.count > 0 ? Math.round(b.confidenceSum / b.count) : 0,
      };
    });

    const totalDurationSumMs =
      tierAccum.short.durationSumMs +
      tierAccum.medium.durationSumMs +
      tierAccum.long.durationSumMs;
    const totalDeltaSum =
      tierAccum.short.deltaSum + tierAccum.medium.deltaSum + tierAccum.long.deltaSum;
    const totalConfidenceSum =
      tierAccum.short.confidenceSum +
      tierAccum.medium.confidenceSum +
      tierAccum.long.confidenceSum;
    const streakDurationOverall = {
      count: totalConfidenceFilteredOcc,
      avgDurationMs:
        totalConfidenceFilteredOcc > 0
          ? Math.round(totalDurationSumMs / totalConfidenceFilteredOcc)
          : 0,
      maxDurationMs: Math.max(
        tierAccum.short.maxDurationMs,
        tierAccum.medium.maxDurationMs,
        tierAccum.long.maxDurationMs
      ),
      avgDelta:
        totalConfidenceFilteredOcc > 0 ? totalDeltaSum / totalConfidenceFilteredOcc : 0,
      avgConfidencePct:
        totalConfidenceFilteredOcc > 0
          ? Math.round(totalConfidenceSum / totalConfidenceFilteredOcc)
          : 0,
    };

    type CorrelationMatrixCell = {
      key: string;
      streakKey: StreakCountHeatmapKey;
      streakLabel: string;
      deltaKey: ScoreDeltaHeatmapKey;
      deltaLabel: string;
      deltaShortLabel: string;
      totalCount: number;
      highLoadCount: number;
      highLoadRatePct: number;
      confidenceSum: number;
      avgConfidencePct: number;
      deltaSum: number;
      avgDelta: number;
      latestOccId: string | null;
      intensityLevel: 0 | 1 | 2 | 3 | 4;
    };

    const correlationCellMap = new Map<string, CorrelationMatrixCell>();
    for (const sBucket of STREAK_COUNT_HEATMAP_BUCKETS) {
      for (const dBucket of SCORE_DELTA_HEATMAP_BUCKETS) {
        const key = `${sBucket.key}:${dBucket.key}`;
        correlationCellMap.set(key, {
          key,
          streakKey: sBucket.key,
          streakLabel: sBucket.label,
          deltaKey: dBucket.key,
          deltaLabel: dBucket.label,
          deltaShortLabel: dBucket.shortLabel,
          totalCount: 0,
          highLoadCount: 0,
          highLoadRatePct: 0,
          confidenceSum: 0,
          avgConfidencePct: 0,
          deltaSum: 0,
          avgDelta: 0,
          latestOccId: null,
          intensityLevel: 0,
        });
      }
    }

    const streakMarginalMap = new Map<
      StreakCountHeatmapKey,
      { key: StreakCountHeatmapKey; label: string; totalCount: number; highLoadCount: number; highLoadRatePct: number }
    >(
      STREAK_COUNT_HEATMAP_BUCKETS.map((b) => [
        b.key,
        { key: b.key, label: b.label, totalCount: 0, highLoadCount: 0, highLoadRatePct: 0 },
      ])
    );

    const deltaMarginalMap = new Map<
      ScoreDeltaHeatmapKey,
      {
        key: ScoreDeltaHeatmapKey;
        label: string;
        shortLabel: string;
        totalCount: number;
        highLoadCount: number;
        highLoadRatePct: number;
      }
    >(
      SCORE_DELTA_HEATMAP_BUCKETS.map((b) => [
        b.key,
        {
          key: b.key,
          label: b.label,
          shortLabel: b.shortLabel,
          totalCount: 0,
          highLoadCount: 0,
          highLoadRatePct: 0,
        },
      ])
    );

    let totalCorrHighLoadCount = 0;
    for (const occ of rangeOccurrences) {
      const sKey = classifyStreakCountBucket(occ.consecutiveIncreases);
      const dKey = classifyScoreDeltaBucket(occ.delta);
      const cellKey = `${sKey}:${dKey}`;
      const cell = correlationCellMap.get(cellKey);
      const isHighLoad =
        occ.wasHighBatteryImpact ?? occ.curScore >= highBatteryImpactThreshold;
      if (isHighLoad) {
        totalCorrHighLoadCount += 1;
      }
      if (cell) {
        cell.totalCount += 1;
        if (isHighLoad) cell.highLoadCount += 1;
        cell.confidenceSum += Number(occ.triggerConfidencePct) || 0;
        cell.deltaSum += Number(occ.delta) || 0;
        if (!cell.latestOccId) {
          cell.latestOccId = occ.id;
        }
      }
      const sMarg = streakMarginalMap.get(sKey);
      if (sMarg) {
        sMarg.totalCount += 1;
        if (isHighLoad) sMarg.highLoadCount += 1;
      }
      const dMarg = deltaMarginalMap.get(dKey);
      if (dMarg) {
        dMarg.totalCount += 1;
        if (isHighLoad) dMarg.highLoadCount += 1;
      }
    }

    let maxCellHighLoadCount = 0;
    let hotspotCorrelationCell: CorrelationMatrixCell | null = null;
    for (const cell of correlationCellMap.values()) {
      if (cell.totalCount > 0) {
        cell.highLoadRatePct = Math.round((cell.highLoadCount / cell.totalCount) * 100);
        cell.avgConfidencePct = Math.round(cell.confidenceSum / cell.totalCount);
        cell.avgDelta = cell.deltaSum / cell.totalCount;
      }
      if (cell.highLoadCount > maxCellHighLoadCount) {
        maxCellHighLoadCount = cell.highLoadCount;
      }
      if (
        cell.highLoadCount > 0 &&
        (!hotspotCorrelationCell ||
          cell.highLoadCount > hotspotCorrelationCell.highLoadCount ||
          (cell.highLoadCount === hotspotCorrelationCell.highLoadCount &&
            cell.highLoadRatePct > hotspotCorrelationCell.highLoadRatePct) ||
          (cell.highLoadCount === hotspotCorrelationCell.highLoadCount &&
            cell.highLoadRatePct === hotspotCorrelationCell.highLoadRatePct &&
            cell.totalCount > hotspotCorrelationCell.totalCount))
      ) {
        hotspotCorrelationCell = cell;
      }
    }

    for (const cell of correlationCellMap.values()) {
      if (cell.highLoadCount === 0) {
        cell.intensityLevel = 0;
      } else {
        const rateRatio = cell.highLoadRatePct / 100;
        const volumeRatio =
          maxCellHighLoadCount > 0 ? cell.highLoadCount / maxCellHighLoadCount : 0;
        const composite = rateRatio * 0.65 + volumeRatio * 0.35;
        cell.intensityLevel =
          composite >= 0.8 || (cell.highLoadRatePct === 100 && cell.highLoadCount >= 2)
            ? 4
            : composite >= 0.55
              ? 3
              : composite >= 0.3
                ? 2
                : 1;
      }
    }

    const streakMarginals = STREAK_COUNT_HEATMAP_BUCKETS.map((b) => {
      const m = streakMarginalMap.get(b.key)!;
      return {
        ...m,
        highLoadRatePct: m.totalCount > 0 ? Math.round((m.highLoadCount / m.totalCount) * 100) : 0,
      };
    });
    const deltaMarginals = SCORE_DELTA_HEATMAP_BUCKETS.map((b) => {
      const m = deltaMarginalMap.get(b.key)!;
      return {
        ...m,
        highLoadRatePct: m.totalCount > 0 ? Math.round((m.highLoadCount / m.totalCount) * 100) : 0,
      };
    });

    const peakStreakMarginal =
      streakMarginals
        .filter((m) => m.highLoadCount > 0)
        .sort((a, b) => b.highLoadRatePct - a.highLoadRatePct || b.highLoadCount - a.highLoadCount)[0] ??
      null;
    const peakDeltaMarginal =
      deltaMarginals
        .filter((m) => m.highLoadCount > 0)
        .sort((a, b) => b.highLoadRatePct - a.highLoadRatePct || b.highLoadCount - a.highLoadCount)[0] ??
      null;

    const streakDeltaCorrelation = {
      cellMap: correlationCellMap,
      rows: STREAK_COUNT_HEATMAP_BUCKETS.map((sBucket) => ({
        ...sBucket,
        marginal: streakMarginals.find((m) => m.key === sBucket.key)!,
        cells: SCORE_DELTA_HEATMAP_BUCKETS.map(
          (dBucket) => correlationCellMap.get(`${sBucket.key}:${dBucket.key}`)!
        ),
      })),
      deltaMarginals,
      hotspotCell: hotspotCorrelationCell,
      peakStreakMarginal,
      peakDeltaMarginal,
      totalTriggers: rangeOccurrences.length,
      totalHighLoadCount: totalCorrHighLoadCount,
      overallHighLoadRatePct:
        rangeOccurrences.length > 0
          ? Math.round((totalCorrHighLoadCount / rangeOccurrences.length) * 100)
          : 0,
    };

    const filteredDurationSumMs = rangeOccurrences.reduce(
      (sum, occ) => sum + Math.max(0, Number(occ.streakDurationMs) || 0),
      0
    );
    const eventStatsSummary = {
      totalSamples: eventStats.reduce((sum, s) => sum + s.totalCount, 0),
      totalStreakSteps: eventStats.reduce((sum, s) => sum + s.streakStepCount, 0),
      totalTriggers: rangeOccurrences.length,
      overallAvgDurationMs:
        rangeOccurrences.length > 0
          ? Math.round(filteredDurationSumMs / rangeOccurrences.length)
          : 0,
      peakDelta: eventStats.reduce((max, s) => Math.max(max, s.maxDelta), 0),
    };

    const coordSeenCounts = new Map<string, number>();
    const rawMaxScatterDelta = rangeOccurrences.reduce(
      (max, occ) => Math.max(max, Number(occ.delta) || 0),
      0
    );
    const highStressDeltaBoundary = rawMaxScatterDelta >= 8 ? 5 : 2;
    const scatterPoints = rangeOccurrences.map((occ) => {
      const streak = Math.max(1, Math.round(Number(occ.consecutiveIncreases) || 0));
      const delta = Math.round((Number(occ.delta) || 0) * 100) / 100;
      const coordKey = `${streak}:${delta.toFixed(2)}`;
      const dupCount = coordSeenCounts.get(coordKey) ?? 0;
      coordSeenCounts.set(coordKey, dupCount + 1);
      const jitterOffset =
        dupCount === 0
          ? 0
          : (dupCount % 2 === 1 ? 1 : -1) * Math.min(0.22, 0.06 * Math.ceil(dupCount / 2));
      const isHighBatteryStress = Boolean(
        occ.wasHighBatteryImpact ?? occ.curScore >= highBatteryImpactThreshold
      );
      const isHighStressCluster =
        isHighBatteryStress ||
        (streak >= streakTarget && delta >= highStressDeltaBoundary);
      return {
        id: occ.id,
        streak,
        plotStreak: Math.round((streak + jitterOffset) * 1000) / 1000,
        delta,
        confidencePct: Math.round(Number(occ.triggerConfidencePct) || 0),
        thresholdAtTrigger: occ.thresholdAtTrigger,
        startScore: occ.startScore,
        curScore: occ.curScore,
        windowSec: occ.windowSec,
        streakDurationMs: occ.streakDurationMs,
        timeMs: occ.timeMs,
        sessionTag: occ.sessionTag,
        topEvent: occ.events[occ.events.length - 1] ?? occ.events[0] ?? 'UNKNOWN',
        events: occ.events,
        status: occ.status ?? 'active',
        isHighBatteryStress,
        isHighStressCluster,
        corrCellKey: `${classifyStreakCountBucket(streak)}:${classifyScoreDeltaBucket(delta)}`,
      };
    });

    const highStressScatterPoints = scatterPoints.filter((p) => p.isHighStressCluster);
    const standardScatterPoints = scatterPoints.filter((p) => !p.isHighStressCluster);
    const maxScatterStreak = scatterPoints.reduce((max, p) => Math.max(max, p.streak), streakTarget);
    const avgScatterStreak =
      scatterPoints.length > 0
        ? Math.round(
            (scatterPoints.reduce((sum, p) => sum + p.streak, 0) / scatterPoints.length) * 10
          ) / 10
        : 0;
    const avgScatterDelta =
      scatterPoints.length > 0
        ? Math.round(
            (scatterPoints.reduce((sum, p) => sum + p.delta, 0) / scatterPoints.length) * 100
          ) / 100
        : 0;

    let streakDeltaPearsonR: number | null = null;
    if (scatterPoints.length >= 3) {
      const meanX = scatterPoints.reduce((s, p) => s + p.streak, 0) / scatterPoints.length;
      const meanY = scatterPoints.reduce((s, p) => s + p.delta, 0) / scatterPoints.length;
      let cov = 0;
      let varX = 0;
      let varY = 0;
      for (const p of scatterPoints) {
        const dx = p.streak - meanX;
        const dy = p.delta - meanY;
        cov += dx * dy;
        varX += dx * dx;
        varY += dy * dy;
      }
      if (varX > 0 && varY > 0) {
        streakDeltaPearsonR = Math.max(-1, Math.min(1, cov / Math.sqrt(varX * varY)));
      }
    }

    const streakDeltaScatter = {
      allPoints: scatterPoints,
      highStressPoints: highStressScatterPoints,
      standardPoints: standardScatterPoints,
      maxDelta: rawMaxScatterDelta,
      maxStreak: maxScatterStreak,
      highStressDeltaBoundary,
      avgStreak: avgScatterStreak,
      avgDelta: avgScatterDelta,
      highStressClusterCount: highStressScatterPoints.length,
      pearsonR: streakDeltaPearsonR,
    };

    return {
      points,
      totalTimelineCount: timeline.length,
      rangeOccurrences,
      dateRangeOccurrenceCount: dateRangeOccurrences.length,
      statusFilteredCount: statusFilteredOccurrences.length,
      archiveAuditCounts,
      confidenceFilteredCount: confidenceFilteredOccurrences.length,
      confidenceCounts,
      streakDurationCounts,
      streakDurationBreakdown,
      streakDurationOverall,
      streakDeltaCorrelation,
      streakDeltaScatter,
      timeLabelByIndex,
      corridors,
      eventStats,
      eventStatsSummary,
      distinctEvents,
      topCorrelatedEvent,
      eventTriggerCorrelations,
      primarySpikeCorrelation,
      triggerSampleCount: totalTriggerSampleCount,
      peakTriggerFreqMaPct,
      triggerPointCount: points.filter((p) => p.isTriggerPoint).length,
      hourlyDensity,
      maxHourlyCount,
      activeHourCount,
      peakHourBucket,
    };
  }, [
    energyTimelineCount,
    highUsageTrendOccurrences,
    trendConsecutiveThreshold,
    trendMinDelta,
    highUsageTrendEnabled,
    trendAnalysisEventFilter,
    trendAnalysisDateRange,
    trendAnalysisRangeTick,
    highBatteryImpactThreshold,
    trendAuditStatusFilter,
    trendConfidenceFilter,
    trendStreakDurationFilter,
  ]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          HIGH_USAGE_TREND_ENABLED_STORAGE_KEY,
          String(highUsageTrendEnabled)
        );
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [highUsageTrendEnabled]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(TREND_SOUND_ENABLED_STORAGE_KEY, String(trendSoundEnabled));
        window.localStorage.setItem(TREND_SOUND_TONE_STORAGE_KEY, trendSoundTone);
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [trendSoundEnabled, trendSoundTone]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(TREND_EMAIL_ENABLED_STORAGE_KEY, String(trendEmailEnabled));
        window.localStorage.setItem(TREND_EMAIL_RECIPIENT_STORAGE_KEY, trendEmailRecipient.trim());
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [trendEmailEnabled, trendEmailRecipient]);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          TREND_OCCURRENCES_STORAGE_KEY,
          JSON.stringify(highUsageTrendOccurrences.slice(0, TREND_OCCURRENCE_MAX_ITEMS))
        );
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [highUsageTrendOccurrences]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const recovered = await readLatestTrendOccurrencesIdbBackup();
      if (cancelled || explicitTrendResetAtMsRef.current > 0) return;

      if (!recovered || recovered.explicitReset || recovered.occurrences.length === 0) {
        if (!recovered && highUsageTrendOccurrencesRef.current.length > 0) {
          const seeded = await writeTrendOccurrencesIdbBackup(
            highUsageTrendOccurrencesRef.current,
            { isCheckpoint: true }
          );
          if (seeded) {
            lastIdbBackupSignatureRef.current = computeTrendOccurrencesSignature(
              highUsageTrendOccurrencesRef.current
            );
          }
        }
        return;
      }

      setHighUsageTrendOccurrences((prev) => {
        if (explicitTrendResetAtMsRef.current > 0) return prev;
        const merged = mergeRecoveredTrendOccurrences(prev, recovered.occurrences);
        const reconciled = reconcileTrendOccurrencesArchiveStatus(merged).items;
        const prevSig = computeTrendOccurrencesSignature(prev);
        const mergedSig = computeTrendOccurrencesSignature(reconciled);
        if (prevSig === mergedSig) return prev;
        lastIdbBackupSignatureRef.current = mergedSig;
        return reconciled;
      });
    })();

    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (highUsageTrendOccurrences.length === 0) return;
    const signature = computeTrendOccurrencesSignature(highUsageTrendOccurrences);
    if (signature === lastIdbBackupSignatureRef.current) return;

    const timer = window.setTimeout(() => {
      const current = highUsageTrendOccurrencesRef.current;
      if (current.length === 0) return;
      void writeTrendOccurrencesIdbBackup(current).then((ok) => {
        if (ok) {
          lastIdbBackupSignatureRef.current = computeTrendOccurrencesSignature(current);
        }
      });
    }, 1200);

    return () => window.clearTimeout(timer);
  }, [highUsageTrendOccurrences]);

  useEffect(() => {
    const PERIODIC_BACKUP_INTERVAL_MS = 30000;

    const flushBackup = (isCheckpoint: boolean) => {
      const current = highUsageTrendOccurrencesRef.current;
      if (current.length === 0) return;
      const sig = computeTrendOccurrencesSignature(current);
      if (!isCheckpoint && sig === lastIdbBackupSignatureRef.current) return;
      void writeTrendOccurrencesIdbBackup(current, { isCheckpoint }).then((ok) => {
        if (ok) {
          lastIdbBackupSignatureRef.current = sig;
        }
      });
    };

    const intervalId = window.setInterval(() => {
      flushBackup(true);
    }, PERIODIC_BACKUP_INTERVAL_MS);

    const handleVisibilityChange = () => {
      if (typeof document !== 'undefined' && document.visibilityState === 'hidden') {
        flushBackup(false);
      }
    };

    const handlePageHide = () => {
      flushBackup(false);
    };

    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', handleVisibilityChange);
    }
    window.addEventListener('pagehide', handlePageHide);

    return () => {
      window.clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', handleVisibilityChange);
      }
      window.removeEventListener('pagehide', handlePageHide);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleStorageSync = (e: StorageEvent) => {
      if (e.key === HIGH_BATTERY_THRESHOLD_STORAGE_KEY && e.newValue !== null) {
        setHighBatteryImpactThreshold(clampHighBatteryThreshold(Number(e.newValue)));
      } else if (e.key === HIGH_USAGE_TREND_ENABLED_STORAGE_KEY && e.newValue !== null) {
        setHighUsageTrendEnabled(e.newValue !== 'false');
      } else if (e.key === TREND_CONSECUTIVE_STORAGE_KEY && e.newValue !== null) {
        setTrendConsecutiveThreshold(clampTrendConsecutiveThreshold(Number(e.newValue)));
      } else if (e.key === TREND_MIN_DELTA_STORAGE_KEY && e.newValue !== null) {
        setTrendMinDelta(clampTrendMinDelta(Number(e.newValue)));
      } else if (e.key === TREND_AUTO_DISMISS_SEC_STORAGE_KEY && e.newValue !== null) {
        setTrendAutoDismissSec(clampTrendAutoDismissSec(Number(e.newValue)));
      } else if (e.key === TREND_AUTO_DISMISS_ENABLED_STORAGE_KEY && e.newValue !== null) {
        setTrendAutoDismissEnabled(e.newValue !== 'false');
      } else if (e.key === TREND_NOTIFICATION_DELAY_STORAGE_KEY && e.newValue !== null) {
        setTrendNotificationDelaySec(clampTrendNotificationDelaySec(Number(e.newValue)));
      } else if (e.key === TREND_SOUND_ENABLED_STORAGE_KEY && e.newValue !== null) {
        setTrendSoundEnabled(e.newValue !== 'false');
      } else if (
        e.key === TREND_SOUND_TONE_STORAGE_KEY &&
        e.newValue !== null &&
        isTrendSoundTone(e.newValue)
      ) {
        setTrendSoundTone(e.newValue);
      } else if (e.key === TREND_EMAIL_ENABLED_STORAGE_KEY && e.newValue !== null) {
        setTrendEmailEnabled(e.newValue === 'true');
      } else if (e.key === TREND_EMAIL_RECIPIENT_STORAGE_KEY && e.newValue !== null) {
        setTrendEmailRecipient(e.newValue);
      } else if (e.key === TREND_OCCURRENCES_STORAGE_KEY) {
        setHighUsageTrendOccurrences(parsePersistedTrendOccurrences(e.newValue));
      } else if (e.key === TREND_AUTO_REFRESH_ENABLED_STORAGE_KEY && e.newValue !== null) {
        setTrendAutoRefreshEnabled(e.newValue !== 'false');
      }
    };
    window.addEventListener('storage', handleStorageSync);
    return () => window.removeEventListener('storage', handleStorageSync);
  }, []);

  useEffect(() => {
    try {
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(
          TREND_AUTO_REFRESH_ENABLED_STORAGE_KEY,
          String(trendAutoRefreshEnabled)
        );
      }
    } catch {
      // Ignore storage quota or sandbox restrictions
    }
  }, [trendAutoRefreshEnabled]);

  useEffect(() => {
    if (!trendCsvPreviewOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrendCsvPreviewOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [trendCsvPreviewOpen]);

  useEffect(() => {
    if (!trendCompareModalOpen || typeof window === 'undefined') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setTrendCompareModalOpen(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [trendCompareModalOpen]);

  useEffect(() => {
    const validIds = new Set(highUsageTrendOccurrences.map((o) => o.id));
    setTrendCompareIds((prev) => {
      const nextA = prev[0] && validIds.has(prev[0]) ? prev[0] : null;
      const nextB = prev[1] && validIds.has(prev[1]) && prev[1] !== nextA ? prev[1] : null;
      if (nextA === prev[0] && nextB === prev[1]) return prev;
      return [nextA, nextB];
    });
  }, [highUsageTrendOccurrences]);

  const handleToggleCompareOccurrence = (occId: string) => {
    setTrendCompareIds(([slotA, slotB]) => {
      if (slotA === occId) return [null, slotB];
      if (slotB === occId) return [slotA, null];
      if (!slotA) return [occId, slotB];
      if (!slotB) return [slotA, occId];
      return [slotA, occId];
    });
  };

  const handleSwapCompareOccurrences = () => {
    setTrendCompareIds(([slotA, slotB]) => [slotB, slotA]);
  };

  const handleClearCompareOccurrences = () => {
    setTrendCompareIds([null, null]);
    setTrendCompareModalOpen(false);
  };

  const handleOpenCompareModal = (preferredPool: HighUsageTrendOccurrence[]) => {
    const pool =
      preferredPool.length >= 2 ? preferredPool : highUsageTrendOccurrences;
    if (highUsageTrendOccurrences.length < 2) return;
    const validMap = new Map(highUsageTrendOccurrences.map((o) => [o.id, o]));
    let nextA = trendCompareIds[0] && validMap.has(trendCompareIds[0]) ? trendCompareIds[0] : null;
    let nextB =
      trendCompareIds[1] && validMap.has(trendCompareIds[1]) && trendCompareIds[1] !== nextA
        ? trendCompareIds[1]
        : null;
    if (!nextA) {
      const candidateA = pool.find((o) => o.id !== nextB) ?? highUsageTrendOccurrences.find((o) => o.id !== nextB);
      nextA = candidateA ? candidateA.id : null;
    }
    if (!nextB) {
      const candidateB = pool.find((o) => o.id !== nextA) ?? highUsageTrendOccurrences.find((o) => o.id !== nextA);
      nextB = candidateB ? candidateB.id : null;
    }
    if (nextA && nextB && nextA !== nextB) {
      setTrendCompareIds([nextA, nextB]);
      setTrendCompareModalOpen(true);
    }
  };

  const playHighUsageTrendChime = (forcePlay = false, overrideTone?: TrendSoundTone) => {
    if (!forcePlay && (!highUsageTrendEnabledRef.current || !trendSoundEnabledRef.current)) return;
    if (typeof window === 'undefined') return;
    try {
      const AudioCtxCtor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtxCtor) return;
      if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
        audioContextRef.current = new AudioCtxCtor();
      }
      const ctx = audioContextRef.current;
      if (ctx.state === 'suspended') {
        void ctx.resume().catch(() => {});
      }

      const now = ctx.currentTime;
      const playSoftNote = (freq: number, startOffsetSec: number, durationSec: number, peakGain: number, wave: OscillatorType) => {
        const osc = ctx.createOscillator();
        const gain = ctx.createGain();
        osc.type = wave;
        osc.frequency.setValueAtTime(freq, now + startOffsetSec);

        gain.gain.setValueAtTime(0.0001, now + startOffsetSec);
        gain.gain.linearRampToValueAtTime(peakGain, now + startOffsetSec + 0.018);
        gain.gain.exponentialRampToValueAtTime(0.0001, now + startOffsetSec + durationSec);

        osc.connect(gain);
        gain.connect(ctx.destination);
        osc.start(now + startOffsetSec);
        osc.stop(now + startOffsetSec + durationSec + 0.02);
      };

      const selectedTone = overrideTone ?? trendSoundToneRef.current;
      if (selectedTone === 'triple_arp') {
        playSoftNote(523.25, 0, 0.13, 0.048, 'sine');
        playSoftNote(659.25, 0.08, 0.14, 0.045, 'sine');
        playSoftNote(880.0, 0.16, 0.24, 0.044, 'triangle');
      } else if (selectedTone === 'amber_pulse') {
        playSoftNote(440.0, 0, 0.14, 0.052, 'triangle');
        playSoftNote(587.33, 0.11, 0.15, 0.05, 'sine');
        playSoftNote(440.0, 0.23, 0.22, 0.042, 'triangle');
      } else if (selectedTone === 'telemetry_ping') {
        playSoftNote(1318.51, 0, 0.1, 0.036, 'sine');
        playSoftNote(987.77, 0.09, 0.2, 0.038, 'sine');
      } else {
        // Subtle two-tone awareness chime (D5 -> G5), low gain to stay non-intrusive
        playSoftNote(587.33, 0, 0.14, 0.055, 'sine');
        playSoftNote(783.99, 0.09, 0.22, 0.048, 'triangle');
      }
    } catch {
      // Ignore Web Audio API restrictions in sandboxed/headless environments
    }
  };

  const handleToggleTrendSound = () => {
    const nextEnabled = !trendSoundEnabledRef.current;
    setTrendSoundEnabled(nextEnabled);
    if (nextEnabled && typeof window !== 'undefined') {
      try {
        const AudioCtxCtor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
        if (AudioCtxCtor) {
          if (!audioContextRef.current || audioContextRef.current.state === 'closed') {
            audioContextRef.current = new AudioCtxCtor();
          }
          if (audioContextRef.current.state === 'suspended') {
            void audioContextRef.current.resume().catch(() => {});
          }
        }
      } catch {
        // Ignore audio context initialization restrictions
      }
    }
  };

  const dispatchTrendEmailSummary = (params: {
    consecutiveIncreases: number;
    thresholdAtTrigger: number;
    minDelta: number;
    startScore: number;
    curScore: number;
    delta: number;
    windowSec: number;
    timeMs: string;
    sessionTag: string;
    events: string[];
    nowTs: number;
    isTest: boolean;
  }) => {
    const recipient = trendEmailRecipientRef.current.trim() || 'alerts@example.com';
    const testPrefix = params.isTest ? '[TEST] ' : '';
    const subject = `${testPrefix}[Gemini-Eye] High Usage Trend Summary (${params.consecutiveIncreases}x >= ${params.thresholdAtTrigger}x · +${params.delta.toFixed(2)} pts)`;
    const eventChain = params.events.length > 0 ? params.events.join(' -> ') : 'N/A';

    const bodyLines = [
      '=== Gemini-Eye · High Usage Trend Summary Report ===',
      `Recipient: ${recipient}`,
      `Timestamp: ${params.timeMs}`,
      `Session: ${params.sessionTag}`,
      `Streak Status: ${params.consecutiveIncreases} consecutive increases (Threshold: >=${params.thresholdAtTrigger}x in 5m rolling window)`,
      `Sensitivity Filter: Min step delta >= +${params.minDelta.toFixed(2)} pts`,
      `Energy Score Climb: ${params.startScore} -> ${params.curScore} (+${params.delta.toFixed(2)} pts over ${params.windowSec}s)`,
      `Correlated App Events: [${eventChain}]`,
      params.isTest
        ? 'Note: Manual test summary dispatched from HUD Settings.'
        : 'Note: Automated summary triggered when streak exceeded configured threshold.',
    ];

    const entry: TrendEmailReportEntry = {
      id: `email-${params.nowTs}-${Math.random().toString(36).slice(2, 7)}`,
      recipient,
      subject,
      bodyText: bodyLines.join('\n'),
      sentAtMs: params.nowTs,
      timeMs: params.timeMs,
      consecutiveIncreases: params.consecutiveIncreases,
      thresholdAtTrigger: params.thresholdAtTrigger,
      startScore: params.startScore,
      curScore: params.curScore,
      delta: params.delta,
      windowSec: params.windowSec,
      sessionTag: params.sessionTag,
      events: params.events,
      isTest: params.isTest,
    };

    setTrendEmailReports((prev) => [entry, ...prev].slice(0, 15));
    setExpandedEmailReportId(entry.id);

    const msgEn = `[Email Summary Report${params.isTest ? ' · TEST' : ''}] Prepared High Usage Trend summary for ${recipient} (${params.consecutiveIncreases}x >= ${params.thresholdAtTrigger}x, +${params.delta.toFixed(2)} pts).`;
    const msgZh = `[邮件摘要通知${params.isTest ? ' · 测试' : ''}] 已为 ${recipient} 生成 High Usage Trend 摘要报告（连续 ${params.consecutiveIncreases}x >= ${params.thresholdAtTrigger}x，+${params.delta.toFixed(2)} 分）。`;
    logDevEvent('BATTERY_IMPACT', params.sessionTag, msgZh, msgEn, params.isTest ? 'info' : 'warn');
  };

  const handleSendTestTrendEmailSummary = () => {
    const nowTs = Date.now();
    const minStreak = clampTrendConsecutiveThreshold(trendConsecutiveThresholdRef.current);
    const minDelta = clampTrendMinDelta(trendMinDeltaRef.current);
    const base = highUsageTrendAlert;
    const curScore = base ? base.curScore : Math.round(latestEnergyScoreRef.current * 100) / 100;
    const startScore = base
      ? base.startScore
      : Math.max(0, Math.round((curScore - minDelta * minStreak) * 100) / 100);
    const delta = base ? base.delta : Math.round((curScore - startScore) * 100) / 100;

    dispatchTrendEmailSummary({
      consecutiveIncreases: base ? base.consecutiveIncreases : minStreak,
      thresholdAtTrigger: minStreak,
      minDelta,
      startScore,
      curScore,
      delta,
      windowSec: base ? base.windowSec : 12,
      timeMs: formatFullTimestampMs(new Date(nowTs)),
      sessionTag: activeSessionRef.current.sessionTag,
      events: base ? base.events : ['QUERY_SENT', 'HEARTBEAT_REPLAY', 'TEST_SUMMARY'],
      nowTs,
      isTest: true,
    });
    setDevConsoleOpen(true);
  };

  const handleCopyTrendEmailReport = async (report: TrendEmailReportEntry) => {
    const payload = `To: ${report.recipient}\nSubject: ${report.subject}\n\n${report.bodyText}`;
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = payload;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed -left-[9999px] top-0 opacity-0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        // Ignore clipboard fallback errors in restricted environments
      }
    }
    setCopiedEmailReportId(report.id);
    window.setTimeout(() => {
      setCopiedEmailReportId((curr) => (curr === report.id ? null : curr));
    }, 1800);
  };

  const handleResetTrendAlertHistory = () => {
    const nowTs = Date.now();
    const baselineScore = Math.round(latestEnergyScoreRef.current * 100) / 100;
    const minStreak = clampTrendConsecutiveThreshold(trendConsecutiveThresholdRef.current);
    const minDelta = clampTrendMinDelta(trendMinDeltaRef.current);
    const resetBaseline = [{ ts: nowTs, score: baselineScore, event: 'STREAK_RESET' }];

    energyTrendWindowRef.current = resetBaseline;
    highUsageTrendAlertedStreakRef.current = 0;
    lastTrendAlertTriggeredAtMsRef.current = 0;
    lastTrendAlertStreakStartTsRef.current = null;
    setHighUsageTrendChartHistory(buildTrendWindowChartSeries(resetBaseline, minStreak, minDelta));
    setTrendAlertRemainingSec(null);
    setHighUsageTrendAlert(null);
    explicitTrendResetAtMsRef.current = Date.now();
    highUsageTrendOccurrencesRef.current = [];
    lastIdbBackupSignatureRef.current = 'empty';
    setHighUsageTrendOccurrences([]);
    void clearTrendOccurrencesIdbBackups();
    setEditingTrendNoteId(null);
    setTrendNoteDraft('');

    const sess = activeSessionRef.current.sessionTag;
    const msgEn = `[Trend Alert History Reset] Cleared 5-min rolling streak counter at baseline ${baselineScore} without changing global thresholds (>=${minStreak}x, Min Δ>=+${minDelta.toFixed(2)} / High >=${highBatteryImpactThreshold}).`;
    const msgZh = `[趋势告警历史已重置] 已清空 5 分钟滑动窗口连升计数（当前基准 ${baselineScore}），全局阈值 (>=${minStreak}x, 最小增量>=+${minDelta.toFixed(2)} / 高能耗 >=${highBatteryImpactThreshold}) 保持不变。`;
    logDevEvent('BATTERY_IMPACT', sess, msgZh, msgEn, 'info');
    setLastSyncNote(isZhRef.current ? msgZh : msgEn);
  };

  const handleStartEditTrendNote = (occId: string, existingNote?: string) => {
    setEditingTrendNoteId(occId);
    setTrendNoteDraft(existingNote ?? '');
  };

  const handleCancelTrendNoteEdit = () => {
    setEditingTrendNoteId(null);
    setTrendNoteDraft('');
  };

  const handleSaveTrendOccurrenceNote = (occId: string) => {
    const cleaned = trendNoteDraft.trim();
    const updatedAt = Date.now();
    setHighUsageTrendOccurrences((prev) =>
      prev.map((occ) => {
        if (occ.id !== occId) return occ;
        if (!cleaned) {
          const rest = { ...occ };
          delete rest.note;
          delete rest.noteUpdatedAtMs;
          return rest;
        }
        return {
          ...occ,
          note: cleaned,
          noteUpdatedAtMs: updatedAt,
        };
      })
    );
    setEditingTrendNoteId(null);
    setTrendNoteDraft('');
    setLastSyncNote(
      cleaned
        ? isZhRef.current
          ? '已保存触发记录调查备注并持久化到本地状态。'
          : 'Saved investigation note for trend occurrence.'
        : isZhRef.current
          ? '已清空该触发记录的备注。'
          : 'Cleared investigation note from trend occurrence.'
    );
  };

  const handleDeleteTrendOccurrenceNote = (occId: string) => {
    setHighUsageTrendOccurrences((prev) =>
      prev.map((occ) => {
        if (occ.id !== occId) return occ;
        const rest = { ...occ };
        delete rest.note;
        delete rest.noteUpdatedAtMs;
        return rest;
      })
    );
    if (editingTrendNoteId === occId) {
      setEditingTrendNoteId(null);
      setTrendNoteDraft('');
    }
    setLastSyncNote(
      isZhRef.current ? '已删除触发记录备注。' : 'Removed investigation note.'
    );
  };

  const handleCopyTrendOccurrenceHistory = async () => {
    if (highUsageTrendOccurrences.length === 0) return;
    const zh = isZhRef.current;
    const targetList =
      filteredTrendOccurrences.length > 0 ? filteredTrendOccurrences : highUsageTrendOccurrences;
    const rangeLabel =
      trendOccurrenceTimeRange === 'ALL' ? 'All Time' : `Last ${trendOccurrenceTimeRange.toLowerCase()}`;

    const lines: string[] = [
      '=== Gemini-Eye · High Usage Trend Occurrence Snapshot ===',
      `Exported: ${formatFullTimestampMs(new Date())}`,
      `Filter: ${rangeLabel} (${filteredTrendOccurrences.length}/${highUsageTrendOccurrences.length} occurrences shown)`,
      `Thresholds: Trend Alerts ${highUsageTrendEnabled ? 'ENABLED' : 'DISABLED'} | >=${trendConsecutiveThreshold}x in 5m (Min Delta >=+${trendMinDelta.toFixed(2)} pts · Cooldown ${formatTrendCooldownLabel(trendNotificationDelaySec)}) | High Battery Impact >=${highBatteryImpactThreshold} pts`,
      `Active Banner: ${
        !highUsageTrendEnabled
          ? 'DISABLED (Global Switch Off)'
          : highUsageTrendAlert
            ? `ACTIVE (${highUsageTrendAlert.consecutiveIncreases}x · ${highUsageTrendAlert.startScore} -> ${highUsageTrendAlert.curScore} +${highUsageTrendAlert.delta.toFixed(2)} pts · ${highUsageTrendAlert.sessionTag})`
            : 'DISMISSED / NONE'
      }`,
      '',
      '--- Alert Occurrences ---',
      ...targetList.map((occ, idx) => {
        const spikePath =
          occ.scores.length > 0
            ? occ.scores.map((p) => `${p.score.toFixed(2)}@${p.time}`).join(' -> ')
            : `${occ.startScore} -> ${occ.curScore}`;
        const eventsSummary = occ.events.length > 0 ? occ.events.join(' -> ') : 'N/A';
        const noteLine = occ.note ? `\n   Note: ${occ.note}` : '';
        return `${idx + 1}. [${occ.timeMs}] ${occ.consecutiveIncreases}x >= ${occ.thresholdAtTrigger}x | Conf ${occ.triggerConfidencePct}% (${occ.preceding30sEvents} ev/30s) | ${occ.startScore} -> ${occ.curScore} (+${occ.delta.toFixed(2)} pts) | ${occ.windowSec}s | ${occ.sessionTag}\n   Spike: ${spikePath}\n   Events: [${eventsSummary}]${noteLine}`;
      }),
    ];

    const relevantLogs = devLogs
      .filter(
        (entry) =>
          entry.eventType === 'BATTERY_IMPACT' ||
          entry.detailEn.includes('High Usage Trend') ||
          entry.detailEn.includes('Trend Alert')
      )
      .slice(0, 15);
    const logsToInclude = relevantLogs.length > 0 ? relevantLogs : devLogs.slice(0, 10);

    if (logsToInclude.length > 0) {
      lines.push('', `--- Associated Logs (${logsToInclude.length}) ---`);
      for (const entry of logsToInclude) {
        const detail = zh ? entry.detailZh : entry.detailEn;
        lines.push(`[${entry.timeMs}] [${entry.eventType}] [${entry.sessionTag}] ${detail}`);
      }
    }

    const payload = lines.join('\n');
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = payload;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed -left-[9999px] top-0 opacity-0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        // Ignore clipboard fallback errors in restricted environments
      }
    }

    setTrendHistoryCopied(true);
    window.setTimeout(() => setTrendHistoryCopied(false), 1800);
  };

  const buildTrendOccurrencesCsvPayload = (targetList: HighUsageTrendOccurrence[]) => {
    const escapeCsvCell = (value: string | number): string => {
      const str = String(value);
      if (/[",\n\r]/.test(str)) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    };

    const headers = [
      'occurrence_id',
      'triggered_at_iso',
      'triggered_time_ms',
      'sessionTag',
      'session_tag',
      'account_label',
      'streak_count',
      'streak_threshold_at_trigger',
      'min_delta_threshold',
      'start_score',
      'end_score',
      'delta_score',
      'window_sec',
      'streak_duration_ms',
      'streak_duration',
      'was_high_battery_impact',
      'high_battery_threshold_at_trigger',
      'Trigger Confidence',
      'trigger_confidence_pct',
      'preceding_30s_events',
      'preceding_30s_density_per_sec',
      'event_trail',
      'score_spike_path',
      'status',
      'archived_at_iso',
      'investigation_note',
    ];

    const rows = targetList.map((occ) => {
      const triggeredAtIso = new Date(occ.triggeredAtMs).toISOString();
      const resolvedStatus: TrendOccurrenceStatus =
        occ.status === 'archived' ? 'archived' : 'active';
      const archivedAtIso =
        resolvedStatus === 'archived' && occ.archivedAtMs
          ? new Date(occ.archivedAtMs).toISOString()
          : '';
      const resolvedSessionTag =
        typeof occ.sessionTag === 'string' && occ.sessionTag.trim().length > 0
          ? occ.sessionTag.trim()
          : 'default';
      const matchedAccount = ACCOUNT_SESSIONS.find(
        (acc) => acc.sessionTag === resolvedSessionTag
      );
      const accountLabel = matchedAccount
        ? isZh
          ? matchedAccount.accountLabelZh
          : matchedAccount.accountLabelEn
        : resolvedSessionTag;
      const eventTrail = occ.events.length > 0 ? occ.events.join(' -> ') : 'N/A';
      const spikePath =
        occ.scores.length > 0
          ? occ.scores.map((p) => `${p.score.toFixed(2)}@${p.time}`).join(' -> ')
          : `${occ.startScore.toFixed(2)} -> ${occ.curScore.toFixed(2)}`;
      return [
        occ.id,
        triggeredAtIso,
        occ.timeMs,
        resolvedSessionTag,
        resolvedSessionTag,
        accountLabel,
        String(occ.consecutiveIncreases),
        String(occ.thresholdAtTrigger),
        trendMinDelta.toFixed(2),
        occ.startScore.toFixed(2),
        occ.curScore.toFixed(2),
        occ.delta.toFixed(2),
        String(occ.windowSec),
        String(occ.streakDurationMs),
        formatStreakDuration(occ.streakDurationMs),
        occ.wasHighBatteryImpact ? 'true' : 'false',
        String(occ.highBatteryThresholdAtTrigger),
        `${occ.triggerConfidencePct}%`,
        String(occ.triggerConfidencePct),
        String(occ.preceding30sEvents),
        occ.preceding30sDensityPerSec.toFixed(2),
        eventTrail,
        spikePath,
        resolvedStatus,
        archivedAtIso,
        occ.note ?? '',
      ];
    });

    const csvRawText = [
      headers.map(escapeCsvCell).join(','),
      ...rows.map((row) => row.map(escapeCsvCell).join(',')),
    ].join('\n');
    const csvContent = `\uFEFF${csvRawText}`;
    const now = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const fileStamp = `${now.getFullYear()}${pad(now.getMonth() + 1)}${pad(now.getDate())}_${pad(
      now.getHours()
    )}${pad(now.getMinutes())}${pad(now.getSeconds())}`;

    return {
      headers,
      rows,
      csvRawText,
      csvContent,
      filename: `high_usage_trend_occurrences_${fileStamp}.csv`,
    };
  };

  const handleExportTrendOccurrencesCsv = (
    overrideList?: typeof highUsageTrendOccurrences
  ) => {
    const targetList =
      overrideList && overrideList.length > 0
        ? overrideList
        : filteredTrendOccurrences.length > 0
          ? filteredTrendOccurrences
          : highUsageTrendOccurrences;
    if (targetList.length === 0) return;

    const { csvContent, filename } = buildTrendOccurrencesCsvPayload(targetList);
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', filename);
    document.body.appendChild(link);
    link.click();
    link.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);

    setTrendCsvExported(true);
    window.setTimeout(() => setTrendCsvExported(false), 1800);
  };

  /**
   * Batch status synchronization: iterates through `highUsageTrendOccurrences` and automatically
   * moves any items older than 24 hours (`TREND_ARCHIVE_AGE_MS`) to the `'archived'` status while
   * retaining every entry in state for audit purposes.
   */
  const syncTrendOccurrenceArchiveStatuses = (
    source: 'auto' | 'manual' | 'mount' = 'manual'
  ): { newlyArchivedCount: number; archivedTotalCount: number } => {
    const nowMs = Date.now();
    const currentList = highUsageTrendOccurrencesRef.current;
    const reconciliation = reconcileTrendOccurrencesArchiveStatus(
      currentList,
      nowMs,
      TREND_ARCHIVE_AGE_MS
    );

    if (reconciliation.newlyArchivedCount > 0 || reconciliation.normalizedCount > 0) {
      setHighUsageTrendOccurrences((prev) => {
        const latestNowMs = Date.now();
        const latestReconciled = reconcileTrendOccurrencesArchiveStatus(
          prev,
          latestNowMs,
          TREND_ARCHIVE_AGE_MS
        );
        if (latestReconciled.newlyArchivedCount === 0 && latestReconciled.normalizedCount === 0) {
          return prev;
        }
        return latestReconciled.items;
      });
    }

    if (reconciliation.newlyArchivedCount > 0) {
      const msgZh = `[状态批量同步] 已自动将 ${reconciliation.newlyArchivedCount} 条超过 24h 的趋势触发记录归档为 'archived'（共 ${reconciliation.archivedTotalCount} 条保留用于审计）。`;
      const msgEn = `[Batch Status Sync] Automatically moved ${reconciliation.newlyArchivedCount} occurrence${reconciliation.newlyArchivedCount === 1 ? '' : 's'} older than 24h to 'archived' (${reconciliation.archivedTotalCount} retained for audit).`;
      logDevEvent('BATTERY_IMPACT', activeSessionRef.current.sessionTag, msgZh, msgEn, 'info');
      setLastSyncNote(isZhRef.current ? msgZh : msgEn);
    } else if (source === 'manual') {
      setLastSyncNote(
        isZhRef.current
          ? `批量状态同步完成：无新增超过 24h 的记录（当前 ${reconciliation.archivedTotalCount} 条 archived 审计记录保留中）。`
          : `Batch status sync complete: 0 items newly expired >24h (${reconciliation.archivedTotalCount} archived audit record${reconciliation.archivedTotalCount === 1 ? '' : 's'} retained).`
      );
    }

    return {
      newlyArchivedCount: reconciliation.newlyArchivedCount,
      archivedTotalCount: reconciliation.archivedTotalCount,
    };
  };

  const syncTrendArchiveStatusesRef = useRef(syncTrendOccurrenceArchiveStatuses);
  syncTrendArchiveStatusesRef.current = syncTrendOccurrenceArchiveStatuses;

  useEffect(() => {
    syncTrendArchiveStatusesRef.current('mount');
    const ARCHIVE_SYNC_INTERVAL_MS = 60_000;
    const timer = window.setInterval(() => {
      syncTrendArchiveStatusesRef.current('auto');
    }, ARCHIVE_SYNC_INTERVAL_MS);
    const handleVisibilityOrFocus = () => {
      if (typeof document === 'undefined' || document.visibilityState === 'visible') {
        syncTrendArchiveStatusesRef.current('auto');
      }
    };
    window.addEventListener('focus', handleVisibilityOrFocus);
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', handleVisibilityOrFocus);
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
    };
  }, []);

  useEffect(() => {
    if (activeView === 'trend_analysis') {
      syncTrendArchiveStatusesRef.current('auto');
    }
  }, [activeView]);

  useEffect(() => {
    if (highUsageTrendOccurrences.length === 0) return;
    const nowMs = Date.now();
    const hasStaleOrUnnormalized = highUsageTrendOccurrences.some(
      (occ) =>
        (occ.status !== 'archived' &&
          Number.isFinite(occ.triggeredAtMs) &&
          nowMs - occ.triggeredAtMs > TREND_ARCHIVE_AGE_MS) ||
        (occ.status !== 'active' && occ.status !== 'archived') ||
        (occ.status === 'archived' && occ.archivedAtMs === undefined)
    );
    if (hasStaleOrUnnormalized) {
      syncTrendArchiveStatusesRef.current('auto');
    }
  }, [highUsageTrendOccurrences]);

  const syncTrendOccurrencesFromTimeline = (source: 'auto' | 'manual' = 'auto') => {
    const timeline = fullEnergyTimelineRef.current;
    const nowTs = Date.now();
    setTrendAnalysisRangeTick((t) => t + 1);
    setTrendLastAutoRefreshAtMs(nowTs);
    syncTrendOccurrenceArchiveStatuses('auto');

    if (!highUsageTrendEnabledRef.current || timeline.length < 2) {
      return;
    }

    const minDelta = clampTrendMinDelta(trendMinDeltaRef.current);
    const minStreak = clampTrendConsecutiveThreshold(trendConsecutiveThresholdRef.current);
    const highThresholdAtSync = highBatteryImpactThresholdRef.current;

    const samples = timeline.map((entry, idx) => {
      const parsedTs = Date.parse(entry.timestampIso);
      return {
        ts: Number.isFinite(parsedTs) ? parsedTs : nowTs - (timeline.length - idx) * 1000,
        score: Math.round(entry.rawScore * 100) / 100,
        event: entry.event,
        sessionTag: entry.sessionTag,
      };
    });

    const detectedStreaks: Array<{
      startIdx: number;
      peakIdx: number;
      consecutiveIncreases: number;
    }> = [];

    let runningStreak = 0;
    let streakStartIdx = 0;
    let activePeak: { startIdx: number; peakIdx: number; consecutiveIncreases: number } | null =
      null;

    for (let i = 1; i < samples.length; i++) {
      const prev = samples[i - 1];
      const cur = samples[i];
      const isResetEvent = cur.event === 'RESET' || cur.event === 'STREAK_RESET';
      const stepDelta = Math.round((cur.score - prev.score) * 100) / 100;

      if (isResetEvent) {
        if (activePeak) {
          detectedStreaks.push(activePeak);
          activePeak = null;
        }
        runningStreak = 0;
        streakStartIdx = i;
      } else if (stepDelta >= minDelta) {
        if (runningStreak === 0) {
          streakStartIdx = i - 1;
        }
        runningStreak += 1;
        if (runningStreak >= minStreak) {
          activePeak = {
            startIdx: streakStartIdx,
            peakIdx: i,
            consecutiveIncreases: runningStreak,
          };
        }
      } else if (cur.score !== prev.score) {
        if (activePeak) {
          detectedStreaks.push(activePeak);
          activePeak = null;
        }
        runningStreak = 0;
        streakStartIdx = i;
      }
    }

    if (activePeak) {
      detectedStreaks.push(activePeak);
    }

    if (detectedStreaks.length === 0) {
      if (source === 'manual') {
        setLastSyncNote(
          isZhRef.current
            ? '已从底层能耗时间线同步：当前无新增 High Usage Trend 触发。'
            : 'Synced from timeline data: no new High Usage Trend occurrences detected.'
        );
      }
      return;
    }

    let addedCount = 0;
    let updatedCount = 0;

    setHighUsageTrendOccurrences((prev) => {
      const nextList = [...prev];

      for (const candidate of detectedStreaks) {
        const startSample = samples[candidate.startIdx];
        const peakSample = samples[candidate.peakIdx];
        const startTimeMs = formatFullTimestampMs(new Date(startSample.ts));
        const peakTimeMs = formatFullTimestampMs(new Date(peakSample.ts));
        const delta = Math.round((peakSample.score - startSample.score) * 100) / 100;
        const windowSec = Math.max(1, Math.round((peakSample.ts - startSample.ts) / 1000));
        const trailEvents = samples
          .slice(candidate.startIdx, candidate.peakIdx + 1)
          .map((s) => s.event);
        const spikeScores = buildTrendSpikePoints(
          samples.slice(Math.max(0, candidate.startIdx - 1), candidate.peakIdx + 1)
        );
        const confidence = computeTriggerConfidenceFromWindow(samples, peakSample.ts);
        const streakDurationMs = Math.max(0, peakSample.ts - startSample.ts);
        const wasHighBatteryImpact = peakSample.score >= highThresholdAtSync;

        const matchIdx = nextList.findIndex(
          (occ) =>
            Math.abs(occ.triggeredAtMs - peakSample.ts) <= 2_500 ||
            (occ.streakStartTimeMs && occ.streakStartTimeMs === startTimeMs)
        );

        if (matchIdx >= 0) {
          const existing = nextList[matchIdx];
          if (candidate.consecutiveIncreases > existing.consecutiveIncreases) {
            nextList[matchIdx] = {
              ...existing,
              consecutiveIncreases: candidate.consecutiveIncreases,
              curScore: peakSample.score,
              delta,
              windowSec,
              timeMs: peakTimeMs,
              events: trailEvents,
              scores: spikeScores,
              triggeredAtMs: peakSample.ts,
              wasHighBatteryImpact: existing.wasHighBatteryImpact || wasHighBatteryImpact,
              triggerConfidencePct: confidence.confidencePct,
              preceding30sEvents: confidence.eventCount30s,
              preceding30sDensityPerSec: confidence.densityPerSec,
              streakDurationMs,
            };
            updatedCount += 1;
          }
        } else {
          const isExpiredArchive = nowTs - peakSample.ts > TREND_ARCHIVE_AGE_MS;
          nextList.push({
            id: `trend-sync-${peakSample.ts}-${candidate.peakIdx}`,
            consecutiveIncreases: candidate.consecutiveIncreases,
            thresholdAtTrigger: minStreak,
            startScore: startSample.score,
            curScore: peakSample.score,
            delta,
            windowSec,
            timeMs: peakTimeMs,
            sessionTag: peakSample.sessionTag,
            events: trailEvents,
            scores: spikeScores,
            triggeredAtMs: peakSample.ts,
            wasHighBatteryImpact,
            highBatteryThresholdAtTrigger: highThresholdAtSync,
            triggerConfidencePct: confidence.confidencePct,
            preceding30sEvents: confidence.eventCount30s,
            preceding30sDensityPerSec: confidence.densityPerSec,
            streakDurationMs,
            streakStartTimeMs: startTimeMs,
            status: isExpiredArchive ? 'archived' : 'active',
            ...(isExpiredArchive ? { archivedAtMs: nowTs } : {}),
          });
          addedCount += 1;
        }
      }

      const reconciled = reconcileTrendOccurrencesArchiveStatus(
        nextList,
        nowTs,
        TREND_ARCHIVE_AGE_MS
      );
      if (addedCount === 0 && updatedCount === 0 && reconciled.newlyArchivedCount === 0) {
        return prev;
      }

      return reconciled.items.sort((a, b) => b.triggeredAtMs - a.triggeredAtMs).slice(0, 20);
    });

    if (source === 'manual') {
      setLastSyncNote(
        isZhRef.current
          ? `已同步底层时间线数据 (${timeline.length} 采样点)。`
          : `Synced occurrence list from timeline (${timeline.length} samples).`
      );
    }
  };

  const syncTrendOccurrencesRef = useRef(syncTrendOccurrencesFromTimeline);
  syncTrendOccurrencesRef.current = syncTrendOccurrencesFromTimeline;

  useEffect(() => {
    if (activeView !== 'trend_analysis' || !trendAutoRefreshEnabled) return;
    const id = window.setInterval(() => {
      syncTrendOccurrencesRef.current('auto');
    }, 60_000);
    return () => window.clearInterval(id);
  }, [activeView, trendAutoRefreshEnabled]);

  const handleCopyRawTrendCsv = async (csvRawText: string) => {
    try {
      await navigator.clipboard.writeText(csvRawText);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = csvRawText;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed -left-[9999px] top-0 opacity-0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        // Ignore clipboard fallback errors in restricted environments
      }
    }
    setTrendCsvPreviewCopied(true);
    window.setTimeout(() => setTrendCsvPreviewCopied(false), 1800);
  };

  const activeTrendPresetId: TrendThresholdPresetId | null =
    TREND_THRESHOLD_PRESETS.find(
      (preset) =>
        preset.streakThreshold === trendConsecutiveThreshold &&
        Math.abs(preset.minDelta - trendMinDelta) < 0.001
    )?.id ?? null;

  const handleApplyTrendPreset = (preset: TrendThresholdPreset) => {
    const nextStreak = clampTrendConsecutiveThreshold(preset.streakThreshold);
    const nextDelta = clampTrendMinDelta(preset.minDelta);
    setTrendConsecutiveThreshold(nextStreak);
    setTrendMinDelta(nextDelta);
    setSelectedTrendTriggerId(null);
    setLastSyncNote(
      isZhRef.current
        ? `已应用「${preset.labelZh}」阈值预设：连升次数 >=${nextStreak}x，最小增量 >=+${nextDelta.toFixed(2)} pts`
        : `Applied ${preset.labelEn} preset: Streak >=${nextStreak}x, Min Δ >=+${nextDelta.toFixed(2)} pts`
    );
  };

  const handleCopyTrendConfiguration = async () => {
    const configSnapshot = {
      highUsageTrend: {
        enabled: highUsageTrendEnabled,
        streakCountThreshold: clampTrendConsecutiveThreshold(trendConsecutiveThreshold),
        rollingWindowMinutes: 5,
        sensitivityThresholdMinDelta: clampTrendMinDelta(trendMinDelta),
        autoDismiss: {
          enabled: trendAutoDismissEnabled,
          timeoutSeconds: clampTrendAutoDismissSec(trendAutoDismissSec),
        },
        notificationDelaySeconds: clampTrendNotificationDelaySec(trendNotificationDelaySec),
        soundEnabled: trendSoundEnabled,
        soundTone: trendSoundTone,
        emailNotifications: {
          enabled: trendEmailEnabled,
          recipient: trendEmailRecipient.trim() || null,
        },
      },
    };

    const payload = JSON.stringify(configSnapshot, null, 2);
    try {
      await navigator.clipboard.writeText(payload);
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = payload;
        ta.setAttribute('readonly', '');
        ta.className = 'fixed -left-[9999px] top-0 opacity-0';
        document.body.appendChild(ta);
        ta.select();
        document.execCommand('copy');
        ta.remove();
      } catch {
        // Ignore clipboard fallback errors in restricted environments
      }
    }

    setTrendConfigCopied(true);
    if (trendConfigCopiedTimerRef.current !== null) {
      window.clearTimeout(trendConfigCopiedTimerRef.current);
    }
    trendConfigCopiedTimerRef.current = window.setTimeout(() => {
      setTrendConfigCopied(false);
      trendConfigCopiedTimerRef.current = null;
    }, 1800);
  };

  const evaluateBatteryUsageTrendWindow = (curScore: number, eventName: string) => {
    const minStreak = trendConsecutiveThresholdRef.current;
    const minDelta = clampTrendMinDelta(trendMinDeltaRef.current);
    const nowTs = Date.now();
    const prunedHistory = energyTrendWindowRef.current.filter(
      (sample) => nowTs - sample.ts <= ENERGY_TREND_HISTORY_MAX_MS
    );
    const lastSample = prunedHistory[prunedHistory.length - 1];
    const chartWindowMs = trendChartWindowMinutesRef.current * 60 * 1000;

    if (lastSample && curScore === lastSample.score) {
      energyTrendWindowRef.current = prunedHistory;
      const visibleSamples = prunedHistory.filter(
        (sample) => nowTs - sample.ts <= chartWindowMs
      );
      setHighUsageTrendChartHistory(
        buildTrendWindowChartSeries(visibleSamples, minStreak, minDelta)
      );
      return;
    }

    const stepDeltaFromLast = lastSample
      ? Math.round((curScore - lastSample.score) * 100) / 100
      : 0;
    if (lastSample && stepDeltaFromLast < minDelta) {
      highUsageTrendAlertedStreakRef.current = 0;
    }

    const updated = [...prunedHistory, { ts: nowTs, score: curScore, event: eventName }];
    energyTrendWindowRef.current = updated;
    const visibleSamples = updated.filter((sample) => nowTs - sample.ts <= chartWindowMs);
    setHighUsageTrendChartHistory(
      buildTrendWindowChartSeries(visibleSamples, minStreak, minDelta)
    );

    if (!highUsageTrendEnabledRef.current) {
      highUsageTrendAlertedStreakRef.current = 0;
      setHighUsageTrendAlert(null);
      setTrendAlertRemainingSec(null);
      return;
    }

    const detectionWindow = updated.filter(
      (sample) => nowTs - sample.ts <= ENERGY_TREND_WINDOW_MS
    );

    let consecutiveIncreases = 0;
    let streakStartIdx = detectionWindow.length - 1;
    for (let i = detectionWindow.length - 1; i > 0; i--) {
      const stepDelta =
        Math.round((detectionWindow[i].score - detectionWindow[i - 1].score) * 100) / 100;
      if (stepDelta >= minDelta) {
        consecutiveIncreases += 1;
        streakStartIdx = i - 1;
      } else {
        break;
      }
    }

    if (consecutiveIncreases < minStreak || detectionWindow.length === 0) {
      return;
    }

    const startSample = detectionWindow[streakStartIdx];
    const cooldownMs = clampTrendNotificationDelaySec(trendNotificationDelaySecRef.current) * 1000;
    const isSameStreakInCooldown =
      cooldownMs > 0 &&
      lastTrendAlertStreakStartTsRef.current === startSample.ts &&
      nowTs - lastTrendAlertTriggeredAtMsRef.current < cooldownMs;

    if (consecutiveIncreases > highUsageTrendAlertedStreakRef.current) {
      highUsageTrendAlertedStreakRef.current = consecutiveIncreases;

      if (isSameStreakInCooldown) {
        const remainingCooldownSec = Math.max(
          1,
          Math.ceil((cooldownMs - (nowTs - lastTrendAlertTriggeredAtMsRef.current)) / 1000)
        );
        const sess = activeSessionRef.current.sessionTag;
        const suppressedEn = `[Notification Delay Cooldown] Suppressed duplicate High Usage Trend alert for ongoing streak (${consecutiveIncreases}x, ${remainingCooldownSec}s cooldown remaining).`;
        const suppressedZh = `[通知冷却延迟] 同一连升趋势已处于冷却期，抑制重复告警 (${consecutiveIncreases}x · 剩余 ${remainingCooldownSec}s)。`;
        logDevEvent('BATTERY_IMPACT', sess, suppressedZh, suppressedEn, 'info');
        setLastSyncNote(isZhRef.current ? suppressedZh : suppressedEn);
        return;
      }

      lastTrendAlertTriggeredAtMsRef.current = nowTs;
      lastTrendAlertStreakStartTsRef.current = startSample.ts;

      const delta = Math.round((curScore - startSample.score) * 100) / 100;
      const windowSec = Math.max(1, Math.round((nowTs - startSample.ts) / 1000));
      const timeMs = formatFullTimestampMs(new Date(nowTs));
      const sess = activeSessionRef.current.sessionTag;
      const trailEvents = detectionWindow.slice(streakStartIdx).map((s) => s.event);
      const spikeSlice = detectionWindow.slice(Math.max(0, streakStartIdx - 1));
      const spikeScores = buildTrendSpikePoints(spikeSlice);

      setHighUsageTrendAlert({
        consecutiveIncreases,
        startScore: startSample.score,
        curScore,
        delta,
        windowSec,
        timeMs,
        sessionTag: sess,
        events: trailEvents,
        scores: spikeScores,
        triggeredAtMs: nowTs,
      });

      const highThresholdAtTrigger = highBatteryImpactThresholdRef.current;
      const wasHighBatteryImpact = curScore >= highThresholdAtTrigger;
      const confidence = computeTriggerConfidenceFromWindow(detectionWindow, nowTs);
      const streakDurationMs = Math.max(0, nowTs - startSample.ts);
      const streakStartTimeMs = formatFullTimestampMs(new Date(startSample.ts));
      setHighUsageTrendOccurrences((prev) => [
        {
          id: `trend-${nowTs}-${Math.random().toString(36).slice(2, 7)}`,
          consecutiveIncreases,
          thresholdAtTrigger: minStreak,
          startScore: startSample.score,
          curScore,
          delta,
          windowSec,
          timeMs,
          sessionTag: sess,
          events: trailEvents,
          scores: spikeScores,
          triggeredAtMs: nowTs,
          wasHighBatteryImpact,
          highBatteryThresholdAtTrigger: highThresholdAtTrigger,
          triggerConfidencePct: confidence.confidencePct,
          preceding30sEvents: confidence.eventCount30s,
          preceding30sDensityPerSec: confidence.densityPerSec,
          streakDurationMs,
          streakStartTimeMs,
          status: 'active' as const,
        },
        ...prev,
      ].slice(0, 20));
      setBatteryImpactCount((c) => c + 1);
      setDevConsoleOpen(true);
      playHighUsageTrendChime();
      if (trendEmailEnabledRef.current) {
        dispatchTrendEmailSummary({
          consecutiveIncreases,
          thresholdAtTrigger: minStreak,
          minDelta,
          startScore: startSample.score,
          curScore,
          delta,
          windowSec,
          timeMs,
          sessionTag: sess,
          events: trailEvents,
          nowTs,
          isTest: false,
        });
      }

      const trendMsgEn = `[High Usage Trend] Detected ${consecutiveIncreases} consecutive Battery Impact Score increases within 5-min rolling window (${windowSec}s span): ${startSample.score} -> ${curScore} (+${delta.toFixed(2)} pts, session=${sess})`;
      const trendMsgZh = `[High Usage Trend · 持续高功耗趋势] 5 分钟滑动窗口内检测到连续 ${consecutiveIncreases} 次 Battery Impact Score 上升（耗时 ${windowSec}s）：${startSample.score} -> ${curScore} (+${delta.toFixed(2)} 分，会话=${sess})`;

      console.warn(trendMsgEn);
      logDevEvent('BATTERY_IMPACT', sess, trendMsgZh, trendMsgEn, 'warn');
      setLastSyncNote(isZhRef.current ? trendMsgZh : trendMsgEn);
    }
  };

  const pushHeartbeatEnergySurgeWarn = (curScore: number, cycleReason: string) => {
    const prevScore = Math.round(heartbeatBaselineScoreRef.current * 100) / 100;
    const delta = Math.round((curScore - prevScore) * 100) / 100;
    if (delta <= HEARTBEAT_ENERGY_SURGE_DELTA || surgeAlertedInCycleRef.current) return false;

    surgeAlertedInCycleRef.current = true;
    const nowMs = formatFullTimestampMs(new Date());
    const sess = activeSessionRef.current.sessionTag;

    setEnergySurgeAlert({
      delta,
      prevScore,
      curScore,
      timeMs: nowMs,
      sessionTag: sess,
      cycleReason,
    });
    setBatteryImpactCount((c) => c + 1);
    setDevConsoleOpen(true);

    const warnMsgEn = `[Energy Impact Surge WARN · +${delta.toFixed(2)} pts in 1 Heartbeat Cycle] Score jumped from ${prevScore} to ${curScore} (> +${HEARTBEAT_ENERGY_SURGE_DELTA} threshold, reason=${cycleReason}, session=${sess})`;
    const warnMsgZh = `[能耗突增告警 WARN · 单心跳周期飙升 +${delta.toFixed(2)} 分] Energy Impact Score 由 ${prevScore} 升至 ${curScore}（超过单周期 +${HEARTBEAT_ENERGY_SURGE_DELTA} 阈值，来源=${cycleReason}，会话=${sess}）`;

    console.warn(warnMsgEn);
    logDevEvent('BATTERY_IMPACT', sess, warnMsgZh, warnMsgEn, 'warn');
    setLastSyncNote(isZhRef.current ? warnMsgZh : warnMsgEn);
    return true;
  };

  useEffect(() => {
    if (!energyHistoryMountedRef.current) {
      energyHistoryMountedRef.current = true;
      return;
    }
    if (skipNextEnergyHistoryPushRef.current) {
      skipNextEnergyHistoryPushRef.current = false;
      return;
    }
    const d = new Date();
    const pad = (n: number) => String(n).padStart(2, '0');
    const timeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
    const eventName = lastEnergyEventTagRef.current || 'SAMPLE';
    const { filteredScore, spikeBypass } = computeSpikeAwareMovingAverage(energyImpactScore);
    setSmoothedEnergyScore(filteredScore);
    const prevTimeline = fullEnergyTimelineRef.current;
    const prevRaw = prevTimeline.length > 0 ? prevTimeline[prevTimeline.length - 1].rawScore : energyImpactScore;
    const scoreDelta = Math.round((energyImpactScore - prevRaw) * 100) / 100;
    const nextEntry: EnergyTimelineEntry = {
      index: prevTimeline.length + 1,
      timestampIso: d.toISOString(),
      timeHms: timeStr,
      sessionTag: activeSessionRef.current.sessionTag,
      event: eventName,
      maWindowSize: ENERGY_MA_WINDOW_SIZE,
      filteredScore,
      rawScore: energyImpactScore,
      scoreDelta,
      spikeBypass,
      aboveHighThreshold: energyImpactScore >= highBatteryImpactThreshold || filteredScore >= highBatteryImpactThreshold,
      cpuMs: energyCpuMs,
      wallMs: energyWallMs,
      fgDispatches: fgDispatchCount,
      netReqs: energyNetReqs,
      estimatedMah: estimatedEnergyMah,
    };
    fullEnergyTimelineRef.current = [...prevTimeline, nextEntry];
    setEnergyTimelineCount(fullEnergyTimelineRef.current.length);
    setEnergyScoreHistory((prev) => [
      ...prev.slice(-23),
      {
        time: timeStr,
        score: filteredScore,
        rawScore: energyImpactScore,
        spikeBypass,
        cpuMs: energyCpuMs,
        event: eventName,
      },
    ]);
    pushHeartbeatEnergySurgeWarn(energyImpactScore, eventName);
    evaluateBatteryUsageTrendWindow(energyImpactScore, eventName);
  }, [energyImpactScore, energyCpuMs]);

  const handleSimulateEnergyJitterTest = () => {
    const sess = activeSessionRef.current.sessionTag;
    const deltas = [3.6, -3.2, 3.8, -3.4];
    deltas.forEach((reqDelta, idx) => {
      window.setTimeout(() => {
        lastEnergyEventTagRef.current = `JITTER_PROBE_${idx + 1}`;
        setEnergyCpuMs((v) => Math.max(0.5, Math.round((v + reqDelta * 12) * 10) / 10));
        setEnergyNetReqs((v) => Math.max(1, v + (reqDelta > 0 ? 4 : -4)));
        setBatteryImpactCount((c) => c + 1);
      }, idx * 140);
    });
    logDevEvent(
      'BATTERY_IMPACT',
      sess,
      `[MA(${ENERGY_MA_WINDOW_SIZE}) 抖动滤波测试] 注入 ±3.5 分瞬时抖动样本，验证均值滤波器抑制图表毛刺的同时保持 >=${ENERGY_SPIKE_SENSITIVITY_DELTA} 分真实尖峰秒级穿透`,
      `[MA(${ENERGY_MA_WINDOW_SIZE}) Jitter Filter Test] Injected +/-3.5pt transient jitter probes to verify chart smoothing while keeping >=${ENERGY_SPIKE_SENSITIVITY_DELTA}pt legitimate spikes unattenuated`,
      'info'
    );
  };

  const handleSimulateHighUsageTrend = () => {
    const sess = activeSessionRef.current.sessionTag;
    const stepCount = clampTrendConsecutiveThreshold(trendConsecutiveThresholdRef.current);
    const stepTags = Array.from({ length: stepCount }, (_, idx) => `TREND_STEP_${idx + 1}`);
    stepTags.forEach((stepTag, idx) => {
      window.setTimeout(() => {
        lastEnergyEventTagRef.current = stepTag;
        setFgDispatchCount((c) => c + 1);
        setEnergyCpuMs((v) => Math.round((v + 4.8 * (idx + 1)) * 10) / 10);
        setEnergyWallMs((v) => Math.round((v + 18.0 * (idx + 1)) * 10) / 10);
        setEnergyNetReqs((v) => v + 2);
        setEnergyNetBytes((v) => v + 2800);
        setEnergyHookEvents((v) => v + 8);
        setBatteryImpactCount((c) => c + 1);
        logDevEvent(
          'BATTERY_IMPACT',
          sess,
          `[5m 趋势采样 #${idx + 1}/${stepCount} · ${stepTag}] 前台高频交互触发能耗递进样本采集`,
          `[5m Trend Sample #${idx + 1}/${stepCount} · ${stepTag}] Foreground burst triggered progressive energy score sample`,
          'info'
        );
      }, idx * 180);
    });
  };

  const handleSimulateHighBatteryImpact = () => {
    lastEnergyEventTagRef.current = 'HIGH_LOAD_SPIKE';
    suppressNextThresholdCrossLogRef.current = true;
    const targetScore = Math.max(highBatteryImpactThreshold + 3, 24);
    const extraCpu = Math.max(380, Math.round((targetScore - energyImpactScore + 2) * 50));
    setEnergyCpuMs((v) => Math.round((Math.max(v + extraCpu, 420.0)) * 10) / 10);
    setEnergyWallMs((v) => Math.max(v + 620, 840.0));
    setEnergyNetReqs((v) => Math.max(v + 28, 32));
    setEnergyNetBytes((v) => v + 64_500);
    setEnergyHookEvents((v) => v + 45);
    setFgDispatchCount((c) => c + 12);
    setBatteryImpactCount((c) => c + 1);
    logDevEvent(
      'BATTERY_IMPACT',
      activeSession.sessionTag,
      `[高能耗阈值触发 · >=${highBatteryImpactThreshold}] 突发全量协议重放与 ProtoBuf 流解码导致 Energy Score 越过高阈值；${
        hudTheme === 'MIUIX'
          ? 'MIUIX 主题已自动激活柔和背景模糊呼吸动画 (backdrop-blur breathe)'
          : hudTheme === 'LIQUID_GLASS'
          ? 'Liquid Glass 液态玻璃主题已自动激活高饱和折射呼吸光效 (refract breathe)'
          : '当前为 MD3 主题（切换至 MIUIX 或 Liquid Glass 可预览模糊呼吸动画）'
      }`,
      `[High Energy Threshold Crossed · >=${highBatteryImpactThreshold}] Burst full-protocol replay & ProtoBuf decoding pushed Energy Score above threshold; ${
        hudTheme === 'MIUIX'
          ? 'MIUIX HUD subtle backdrop-blur animation activated'
          : hudTheme === 'LIQUID_GLASS'
          ? 'Liquid Glass specular refraction animation activated'
          : 'switch HUD theme to MIUIX or Liquid Glass to preview backdrop-blur animation'
      }`,
      'warn'
    );
  };

  const handleExportBatteryReport = () => {
    const batteryLogs = devLogs.filter((l) => l.eventType === 'BATTERY_IMPACT');
    const timeline = fullEnergyTimelineRef.current;
    const spikeBypassCount = timeline.filter((e) => e.spikeBypass).length;
    const nowStr = formatFullTimestampMs(new Date());
    const headerLines = isZh
      ? [
          '=== Gemini-Eye 电池消耗影响报告 (Battery Impact Report · 模拟) ===',
          `生成时间: ${nowStr}`,
          `当前会话: ${activeSession.sessionTag} | 前台状态: ${isGeminiForeground}`,
          `Energy Impact 评级: ${energyImpactRating} (Filtered MA(${ENERGY_MA_WINDOW_SIZE})=${smoothedEnergyScore} | Raw=${energyImpactScore} | 高能耗阈值 >=${highBatteryImpactThreshold})`,
          `时间线采样全集: ${timeline.length} 条记录 (Spike Bypass 尖峰直通事件: ${spikeBypassCount} 次 · 可导出 Historical Impact CSV)`,
          `后台唤醒: ${bgWakeupCount} 次 (1ns 门控拦截: ${energyBgSuppressed} 次) | 当前线程池: ${poolStateLabel} (${activePoolThreads} 线程)`,
          `前台按需派发: ${fgDispatchCount} 次 | Hook 捕获事件: ${energyHookEvents} 次`,
          `累计 CPU / 墙钟耗时: ${energyCpuMs.toFixed(1)} ms / ${energyWallMs.toFixed(1)} ms`,
          `网络重放与拦截传输: ${energyNetReqs} 次请求 / ${energyNetBytes} Bytes`,
          `估算电池消耗: ~${estimatedEnergyMah.toFixed(4)} mAh`,
          !highUsageTrendEnabled
            ? `趋势告警: 已全局关闭 (设置开关 OFF · 保留阈值 >=${trendConsecutiveThreshold}x, 最小增量 >=+${trendMinDelta.toFixed(2)})`
            : highUsageTrendAlert
              ? `趋势告警: High Usage Trend (${highUsageTrendAlert.consecutiveIncreases}/${trendConsecutiveThreshold} 次连续上升 / 5m 窗口: ${highUsageTrendAlert.startScore} -> ${highUsageTrendAlert.curScore})`
              : `趋势告警: 正常 (5 分钟窗口阈值 >=${trendConsecutiveThreshold}x 且增量 >=+${trendMinDelta.toFixed(2)} 未触发)`,
          '',
          `--- 当前能耗事件日志 (${batteryLogs.length} 条) ---`,
        ]
      : [
          '=== Gemini-Eye Battery Impact Statistics Report (Simulated) ===',
          `Generated: ${nowStr}`,
          `Session: ${activeSession.sessionTag} | ForegroundActive: ${isGeminiForeground}`,
          `Energy Rating: ${energyImpactRating} (Filtered MA(${ENERGY_MA_WINDOW_SIZE})=${smoothedEnergyScore} | Raw=${energyImpactScore} | High Threshold >=${highBatteryImpactThreshold})`,
          `Full Timeline History: ${timeline.length} samples (Spike Bypass Events: ${spikeBypassCount} · Historical Impact CSV Ready)`,
          `BG Wakeups: ${bgWakeupCount} (1ns Gate Suppressed: ${energyBgSuppressed}) | Pool State: ${poolStateLabel} (${activePoolThreads} threads)`,
          `FG On-Demand Dispatches: ${fgDispatchCount} | Hook Events: ${energyHookEvents}`,
          `Cumulative CPU / Wall Time: ${energyCpuMs.toFixed(1)} ms / ${energyWallMs.toFixed(1)} ms`,
          `Network Replays / Transferred: ${energyNetReqs} reqs / ${energyNetBytes} Bytes`,
          `Estimated Battery Draw: ~${estimatedEnergyMah.toFixed(4)} mAh`,
          !highUsageTrendEnabled
            ? `Trend Alert: Globally Disabled (Master switch OFF · saved >=${trendConsecutiveThreshold}x, min delta >=+${trendMinDelta.toFixed(2)})`
            : highUsageTrendAlert
              ? `Trend Alert: High Usage Trend (${highUsageTrendAlert.consecutiveIncreases}/${trendConsecutiveThreshold} consecutive increases in 5m window: ${highUsageTrendAlert.startScore} -> ${highUsageTrendAlert.curScore})`
              : `Trend Alert: Normal (5m window threshold >=${trendConsecutiveThreshold}x with min delta >=+${trendMinDelta.toFixed(2)} not triggered)`,
          '',
          `--- Current Energy Usage Log (${batteryLogs.length} entries) ---`,
        ];

    const bodyLines =
      batteryLogs.length === 0
        ? [
            isZh
              ? '  (当前暂无已记录的 BATTERY_IMPACT 日志；上方的实时统计指标已汇总当前会话)'
              : '  (No BATTERY_IMPACT entries recorded yet; live counters above reflect the active session)',
          ]
        : batteryLogs.map(
            (l) => `  ${l.timeMs} [${l.sessionTag}] ${isZh ? l.detailZh : l.detailEn}`
          );

    const reportText = [...headerLines, ...bodyLines].join('\n');
    setExportedBatteryReport(reportText);
    setDevConsoleOpen(true);
  };

  const buildHistoricalImpactCsv = (): string => {
    const header = [
      'index',
      'timestamp_iso',
      'time_hms',
      'session_id',
      'event',
      'ma_window_size',
      'filtered_ma_score',
      'raw_score',
      'score_delta',
      'spike_bypass',
      'above_high_threshold',
      'cpu_ms',
      'wall_ms',
      'fg_dispatches',
      'net_reqs',
      'estimated_mah',
    ].join(',');
    const rows = fullEnergyTimelineRef.current.map((entry) =>
      [
        entry.index,
        entry.timestampIso,
        entry.timeHms,
        entry.sessionTag,
        entry.event,
        entry.maWindowSize,
        entry.filteredScore,
        entry.rawScore,
        entry.scoreDelta,
        entry.spikeBypass,
        entry.aboveHighThreshold,
        entry.cpuMs.toFixed(1),
        entry.wallMs.toFixed(1),
        entry.fgDispatches,
        entry.netReqs,
        entry.estimatedMah.toFixed(4),
      ]
        .map(csvEscape)
        .join(',')
    );
    return [header, ...rows].join('\n');
  };

  const handleDownloadHistoricalImpactCsv = () => {
    const csv = buildHistoricalImpactCsv();
    const totalSamples = fullEnergyTimelineRef.current.length;
    const spikeBypassCount = fullEnergyTimelineRef.current.filter((e) => e.spikeBypass).length;
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gemini-eye-historical-impact-${activeSession.sessionTag}.csv`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    const sess = activeSessionRef.current.sessionTag;
    logDevEvent(
      'BATTERY_IMPACT',
      sess,
      `[Historical Impact CSV 已导出] 导出完整历史时间线共 ${totalSamples} 条样本 (含 Raw Score 原始值与 ${spikeBypassCount} 次 Spike Bypass 尖峰直通标记)`,
      `[Historical Impact CSV Exported] Downloaded full timeline (${totalSamples} samples including raw scores and ${spikeBypassCount} spike bypass events)`,
      'info'
    );
  };

  const handleCopyBatteryReport = async () => {
    if (!exportedBatteryReport) return;
    await navigator.clipboard.writeText(exportedBatteryReport);
    setBatteryReportCopied(true);
    window.setTimeout(() => setBatteryReportCopied(false), 1800);
  };

  const handleDownloadBatteryReportTxt = () => {
    if (!exportedBatteryReport) return;
    const blob = new Blob([exportedBatteryReport], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `gemini-eye-battery-impact-${activeSession.sessionTag}.txt`;
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
  };

  const handleSimulateThreadBurst = () => {
    const tag = activeSessionRef.current.sessionTag;
    recordBatteryImpactEvent(tag, 'FG_DISPATCH', 'BURST_SCAN_W1');
    window.setTimeout(() => {
      if (!isGeminiForegroundRef.current) return;
      recordBatteryImpactEvent(activeSessionRef.current.sessionTag, 'FG_DISPATCH', 'BURST_GRPC_W2');
    }, 140);
    window.setTimeout(() => {
      if (!isGeminiForegroundRef.current) return;
      recordBatteryImpactEvent(activeSessionRef.current.sessionTag, 'FG_SETTLE_IDLE', 'BURST_SCAN_W1');
    }, 1050);
    window.setTimeout(() => {
      if (!isGeminiForegroundRef.current) return;
      recordBatteryImpactEvent(activeSessionRef.current.sessionTag, 'FG_SETTLE_IDLE', 'BURST_GRPC_W2');
    }, 1550);
  };

  const miuixBlurPx = useMemo(
    () => Math.round(4 + ((Math.max(20, Math.min(100, hudOpacity)) - 20) / 80) * 28),
    [hudOpacity]
  );

  // Update mini progress bar fill widths & live HUD opacity / MIUIX blur intensity via DOM refs (no inline style props)
  useEffect(() => {
    const w5 = isSessionDeepCleaned ? '0%' : `${Math.max(8, Math.min(100, activeSession.parsed.fiveHourPct))}%`;
    const wWk = isSessionDeepCleaned ? '0%' : `${Math.max(8, Math.min(100, activeSession.parsed.weeklyPct))}%`;
    if (bar5hRef.current) bar5hRef.current.style.width = w5;
    if (barWeeklyRef.current) barWeeklyRef.current.style.width = wWk;
    if (settingsBar5hRef.current) settingsBar5hRef.current.style.width = w5;
    if (settingsBarWeeklyRef.current) settingsBarWeeklyRef.current.style.width = wWk;
  }, [activeSession, activeView, isGeminiForeground, isStaleOffline, isSessionDeepCleaned]);

  useEffect(() => {
    const capsule = hudCapsuleRef.current;
    if (!capsule) return;

    const clampedOpacity = Math.max(20, Math.min(100, hudOpacity));
    const alpha = clampedOpacity / 100;
    const norm = (clampedOpacity - 20) / 80;
    const blurPx = Math.round(4 + norm * 28);
    const satVal = (1.05 + norm * 0.45).toFixed(2);

    if (hudTheme === 'LIQUID_GLASS') {
      const lgBlurPx = Math.round(8 + norm * 28);
      const lgSatVal = (1.45 + norm * 0.45).toFixed(2);
      const lgTopAlpha = Math.min(0.72, Math.max(0.18, alpha * (simDarkTheme ? 0.46 : 0.62)));
      const lgMidAlpha = Math.min(0.60, Math.max(0.12, alpha * (simDarkTheme ? 0.30 : 0.42)));
      const lgBotAlpha = Math.min(0.68, Math.max(0.16, alpha * (simDarkTheme ? 0.42 : 0.56)));
      capsule.style.backgroundColor = 'transparent';
      capsule.style.backgroundImage = simDarkTheme
        ? `linear-gradient(155deg, rgba(148, 210, 255, ${lgTopAlpha.toFixed(2)}) 0%, rgba(15, 23, 42, ${lgMidAlpha.toFixed(2)}) 52%, rgba(56, 189, 248, ${lgBotAlpha.toFixed(2)}) 100%)`
        : `linear-gradient(155deg, rgba(255, 255, 255, ${lgTopAlpha.toFixed(2)}) 0%, rgba(224, 242, 254, ${lgMidAlpha.toFixed(2)}) 55%, rgba(255, 255, 255, ${lgBotAlpha.toFixed(2)}) 100%)`;
      capsule.style.boxShadow = simDarkTheme
        ? '0 10px 28px -4px rgba(2, 6, 23, 0.55), inset 0 1px 1.5px rgba(255, 255, 255, 0.45), inset 0 -1px 1.5px rgba(103, 232, 249, 0.25)'
        : '0 10px 26px -4px rgba(15, 23, 42, 0.16), inset 0 1.5px 1.5px rgba(255, 255, 255, 0.92), inset 0 -1px 1.5px rgba(56, 189, 248, 0.24)';
      const filterVal = `blur(${lgBlurPx}px) saturate(${lgSatVal}) brightness(${simDarkTheme ? '1.08' : '1.04'})`;
      capsule.style.backdropFilter = filterVal;
      (capsule.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = filterVal;
      capsule.style.setProperty('--lg-blur-min', `${Math.max(6, lgBlurPx - 6)}px`);
      capsule.style.setProperty('--lg-blur-max', `${lgBlurPx + 8}px`);
      capsule.style.setProperty('--lg-sat-min', (1.40 + norm * 0.30).toFixed(2));
      capsule.style.setProperty('--lg-sat-max', (1.72 + norm * 0.48).toFixed(2));
    } else if (hudTheme === 'MIUIX') {
      capsule.style.backgroundImage = '';
      capsule.style.boxShadow = '';
      capsule.style.backgroundColor = simDarkTheme
        ? `rgba(24, 24, 27, ${alpha.toFixed(2)})`
        : `rgba(255, 255, 255, ${alpha.toFixed(2)})`;
      const filterVal = `blur(${blurPx}px) saturate(${satVal})`;
      capsule.style.backdropFilter = filterVal;
      (capsule.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = filterVal;
      capsule.style.setProperty('--miuix-blur-min', `${Math.max(2, blurPx - 6)}px`);
      capsule.style.setProperty('--miuix-blur-max', `${blurPx + 8}px`);
      capsule.style.setProperty('--miuix-sat-min', (1.0 + norm * 0.25).toFixed(2));
      capsule.style.setProperty('--miuix-sat-max', (1.18 + norm * 0.42).toFixed(2));
    } else {
      capsule.style.backgroundImage = '';
      capsule.style.boxShadow = '';
      capsule.style.backgroundColor = simDarkTheme
        ? `rgba(41, 37, 51, ${alpha.toFixed(2)})`
        : `rgba(245, 239, 251, ${alpha.toFixed(2)})`;
      capsule.style.backdropFilter = 'none';
      (capsule.style as CSSStyleDeclaration & { webkitBackdropFilter?: string }).webkitBackdropFilter = 'none';
    }
  }, [
    hudOpacity,
    hudTheme,
    simDarkTheme,
    isGeminiForeground,
    hudDockedEdge,
    isStaleOffline,
    isHighBatteryImpact,
    isSessionDeepCleaned,
    activeView,
  ]);

  useLayoutEffect(() => {
    const capsule = hudCapsuleRef.current;
    const host = capsule?.parentElement;
    if (!isGeminiForeground || !capsule || !host) return;

    const hostW = host.clientWidth;
    const elW = capsule.offsetWidth;
    const prevEdge = prevHudDockEdgeRef.current;
    prevHudDockEdgeRef.current = hudDockedEdge;

    if (prevEdge !== hudDockedEdge && hudAnimRafRef.current !== null) {
      cancelAnimationFrame(hudAnimRafRef.current);
      hudAnimRafRef.current = null;
    }

    let nextX = hudPosRef.current.x;
    if (!hudPosInitializedRef.current) {
      nextX = Math.max(8, hostW - elW - 10);
      hudPosInitializedRef.current = true;
    } else if (hudDockedEdge === 'LEFT') {
      nextX = 0;
    } else if (hudDockedEdge === 'RIGHT') {
      nextX = Math.max(0, hostW - elW);
    } else if (prevEdge === 'LEFT') {
      nextX = 8;
    } else if (prevEdge === 'RIGHT') {
      nextX = Math.max(8, hostW - elW - 10);
    } else {
      nextX = Math.max(4, Math.min(Math.max(4, hostW - elW - 4), nextX));
    }

    hudPosRef.current = { x: nextX, y: hudPosRef.current.y };
    if (prevEdge !== hudDockedEdge) {
      dragRef.current.filteredX = nextX;
      dragRef.current.targetX = nextX;
      dragRef.current.vx = 0;
      dragRef.current.intendedDock = 'NONE';
    }
    capsule.style.transform = `translate3d(${nextX.toFixed(2)}px, ${hudPosRef.current.y.toFixed(2)}px, 0)`;
  }, [isGeminiForeground, hudDockedEdge, activeSession, hudLang, isStaleOffline, isSessionDeepCleaned, activeView]);

  useLayoutEffect(() => {
    const el = hudRippleRef.current;
    if (!el || !hudTapRipple) return;
    el.style.left = `${hudTapRipple.x}px`;
    el.style.top = `${hudTapRipple.y}px`;
    el.style.width = `${hudTapRipple.size}px`;
    el.style.height = `${hudTapRipple.size}px`;
  }, [hudTapRipple]);

  useEffect(() => {
    return () => {
      if (hudAnimRafRef.current !== null) {
        cancelAnimationFrame(hudAnimRafRef.current);
        hudAnimRafRef.current = null;
      }
      if (hudRippleTimerRef.current !== null) {
        window.clearTimeout(hudRippleTimerRef.current);
        hudRippleTimerRef.current = null;
      }
    };
  }, []);

  const handleDownloadZip = () => {
    const blob = buildZipBlob(
      PROJECT_FILES.map((f) => ({
        path: f.path,
        content: f.content,
      }))
    );
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = 'Gemini-Eye-v2.1.58-Android-Project.zip';
    document.body.appendChild(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setZipDownloaded(true);
    setTimeout(() => setZipDownloaded(false), 2600);
  };

  const handleCopy = async (text: string, key: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedPath(key);
    setTimeout(() => setCopiedPath(null), 1800);
  };

  const clearHeartbeatTimers = () => {
    if (heartbeatTimerRef.current !== null) {
      window.clearTimeout(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    if (heartbeatReplayTimerRef.current !== null) {
      window.clearTimeout(heartbeatReplayTimerRef.current);
      heartbeatReplayTimerRef.current = null;
    }
  };

  const triggerSilentHeartbeatGetUserQuotaReplay = () => {
    if (!isGeminiForegroundRef.current) return;
    const acct = activeSessionRef.current;
    const elapsedSec = Math.max(
      30,
      Math.round((Date.now() - lastQuotaUpdateAtRef.current) / 1000)
    );
    lastQuotaUpdateAtRef.current = Date.now();

    logDevEvent(
      'FULL_PROTOCOL_SCAN',
      acct.sessionTag,
      `[前台心跳检查 · ${elapsedSec}s 无更新] 前台持续活跃满 30 秒未收到新额度快照，强制静默重放 gRPC batchExecute 'GetUserQuota' (robinandroid-pa / BardChatUi · hOoQ4d) 以保证数据鲜活`,
      `[Foreground Heartbeat Check · ${elapsedSec}s Idle] No quota updates received after 30s of foreground activity; forcing silent gRPC batchExecute 'GetUserQuota' replay (robinandroid-pa / BardChatUi · hOoQ4d)`,
      'event'
    );
    recordBatteryImpactEvent(acct.sessionTag, 'HEARTBEAT_REPLAY', '30s_HEARTBEAT');

    if (heartbeatReplayTimerRef.current !== null) {
      window.clearTimeout(heartbeatReplayTimerRef.current);
    }
    heartbeatReplayTimerRef.current = window.setTimeout(() => {
      heartbeatReplayTimerRef.current = null;
      if (!isGeminiForegroundRef.current) return;
      const latestAcct = activeSessionRef.current;
      const cachedAtStr = formatFullTimestampMs(new Date());
      lastQuotaUpdateAtRef.current = Date.now();
      cachedSnapshotsRef.current[latestAcct.sessionTag] = {
        cachedAtStr,
        fiveHourQuota: latestAcct.parsed.fiveHourQuota,
        fiveHourReset: latestAcct.parsed.fiveHourReset,
        weeklyLimit: latestAcct.parsed.weeklyLimit,
        weeklyReset: latestAcct.parsed.weeklyReset,
        source: 'gRPC-GetUserQuota',
      };
      setLastCachedTimestamp(cachedAtStr);
      setIsStaleOffline(false);
      setIsSessionDeepCleaned(false);
      setLastSyncNote(
        isZhRef.current
          ? `前台 30s 心跳静默校验完成 (${latestAcct.sessionTag})：已通过 gRPC batchExecute 'GetUserQuota' 刷新最新额度快照`
          : `30s foreground heartbeat verified (${latestAcct.sessionTag}): silently replayed gRPC batchExecute 'GetUserQuota' for freshness`
      );
      logDevEvent(
        'PROTO_SCAN',
        latestAcct.sessionTag,
        `[静默 GetUserQuota 重放完成] 无感校验成功 [5h=${latestAcct.parsed.fiveHourQuota} (${latestAcct.parsed.fiveHourReset}), 每周=${latestAcct.parsed.weeklyLimit} (${formatWeeklyResetLabel(latestAcct.parsed.weeklyReset, 'zh')})]，已重置 30s 前台心跳计时器`,
        `[Silent GetUserQuota Replay Complete] Freshness verified without UI interruption [5h=${latestAcct.parsed.fiveHourQuota} (${latestAcct.parsed.fiveHourReset}), Weekly=${latestAcct.parsed.weeklyLimit} (${formatWeeklyResetLabel(latestAcct.parsed.weeklyReset, 'en')})]; 30s heartbeat reset`,
        'success'
      );
      recordBatteryImpactEvent(latestAcct.sessionTag, 'FG_SETTLE_IDLE', '30s_HEARTBEAT');
      pushHeartbeatEnergySurgeWarn(latestEnergyScoreRef.current, '30s_HEARTBEAT');
      heartbeatBaselineScoreRef.current = latestEnergyScoreRef.current;
      surgeAlertedInCycleRef.current = false;
      scheduleForegroundHeartbeat();
    }, 420);
  };

  const scheduleForegroundHeartbeat = () => {
    if (heartbeatTimerRef.current !== null) {
      window.clearTimeout(heartbeatTimerRef.current);
      heartbeatTimerRef.current = null;
    }
    if (!isGeminiForegroundRef.current) return;
    const elapsed = Date.now() - lastQuotaUpdateAtRef.current;
    const waitMs = Math.max(250, FOREGROUND_HEARTBEAT_INTERVAL_MS - elapsed);
    heartbeatTimerRef.current = window.setTimeout(() => {
      heartbeatTimerRef.current = null;
      if (!isGeminiForegroundRef.current) return;
      if (Date.now() - lastQuotaUpdateAtRef.current >= FOREGROUND_HEARTBEAT_INTERVAL_MS - 100) {
        triggerSilentHeartbeatGetUserQuotaReplay();
      } else {
        scheduleForegroundHeartbeat();
      }
    }, waitMs);
  };

  useEffect(() => {
    if (!isGeminiForeground) {
      clearHeartbeatTimers();
      return;
    }
    scheduleForegroundHeartbeat();
    return () => {
      clearHeartbeatTimers();
    };
  }, [isGeminiForeground, selectedAccountId]);

  const recordCachedNonZeroSnapshot = (acct: SimulatedAccountSession) => {
    const now = Date.now();
    lastQuotaUpdateAtRef.current = now;
    const cachedAtStr = formatFullTimestampMs(new Date(now));
    cachedSnapshotsRef.current[acct.sessionTag] = {
      cachedAtStr,
      fiveHourQuota: acct.parsed.fiveHourQuota,
      fiveHourReset: acct.parsed.fiveHourReset,
      weeklyLimit: acct.parsed.weeklyLimit,
      weeklyReset: acct.parsed.weeklyReset,
      source: acct.parsed.source,
    };
    setLastCachedTimestamp(cachedAtStr);
    scheduleForegroundHeartbeat();
  };

  const handleSimulateProtobufZeroGuard = () => {
    const cached = cachedSnapshotsRef.current[activeSession.sessionTag] ?? {
      cachedAtStr: formatFullTimestampMs(new Date(Date.now() - 12_000)),
      fiveHourQuota: activeSession.parsed.fiveHourQuota,
      fiveHourReset: activeSession.parsed.fiveHourReset,
      weeklyLimit: activeSession.parsed.weeklyLimit,
      weeklyReset: activeSession.parsed.weeklyReset,
      source: activeSession.parsed.source,
    };
    cachedSnapshotsRef.current[activeSession.sessionTag] = cached;
    setLastCachedTimestamp(cached.cachedAtStr);
    const nextHit = zeroGuardCount + 1;
    setZeroGuardCount(nextHit);
    setIsSessionDeepCleaned(false);
    setIsStaleOffline(true);

    const wkZh = formatWeeklyResetLabel(cached.weeklyReset, 'zh');
    const wkEn = formatWeeklyResetLabel(cached.weeklyReset, 'en');
    const restoredZh = `5h=${cached.fiveHourQuota} (${cached.fiveHourReset}), 每周=${cached.weeklyLimit} (${wkZh})`;
    const restoredEn = `5h=${cached.fiveHourQuota} (${cached.fiveHourReset}), Weekly=${cached.weeklyLimit} (${wkEn})`;

    setLastSyncNote(
      isZh
        ? `归零防护已触发 (第 ${nextHit} 次 · ${activeSession.sessionTag})：Protobuf 返回 0%，已从缓存 (${cached.cachedAtStr}) 恢复非零数值，HUD 切换为灰色「离线」提示`
        : `Zero-Guard Triggered (#${nextHit} · ${activeSession.sessionTag}): Protobuf returned 0%, restored cached non-zero snapshot from ${cached.cachedAtStr} in HUD Offline/Gray mode`
    );

    logDevEvent(
      'ZERO_GUARD',
      activeSession.sessionTag,
      `归零防护已触发 (第 ${nextHit} 次)：Cronet-PB 返回 0 [5h=0%, 每周=0%]，成功调用缓存补偿 | 缓存快照时间戳: ${cached.cachedAtStr} | 已恢复的数值: ${restoredZh}`,
      `Zero-Guard Triggered (#${nextHit}): Cronet-PB returned 0 [5h=0%, Weekly=0%], cache compensation applied | Cached Snapshot Timestamp: ${cached.cachedAtStr} | Restored Values: ${restoredEn}`,
      'warn'
    );
  };

  const handleSimulateHealthAnomaly = () => {
    const nextAnomaly = linkAnomalyCount + 1;
    setLinkAnomalyCount(nextAnomaly);
    setIsStaleOffline(false);
    setIsSessionDeepCleaned(true);
    delete cachedSnapshotsRef.current[activeSession.sessionTag];

    const reasonZh =
      nextAnomaly % 2 === 1
        ? 'Protobuf 解析失败 (WireType corruption in quota stream)'
        : '连续 3 次返回空数据 (Cronet-PB / Active-Fetch 3 consecutive nulls)';
    const reasonEn =
      nextAnomaly % 2 === 1
        ? 'Protobuf parse failure (WireType corruption in quota stream)'
        : '3 consecutive empty responses (Cronet-PB / Active-Fetch)';
    const cleanedSlotInfo = `Session槽位=${activeSession.sessionTag}(live=true, cache=true), 端点缓存=2, 流/WIZ令牌已重置`;

    setLastSyncNote(
      isZh
        ? `QuotaHealthMonitor 触发「链路异常」(第 ${nextAnomaly} 次)：${reasonZh}，已自动清除会话 ${activeSession.sessionTag} 缓存槽位`
        : `QuotaHealthMonitor LINK_ANOMALY (#${nextAnomaly}): ${reasonEn}, executed deep cleanup of session slot ${activeSession.sessionTag}`
    );

    logDevEvent(
      'LINK_ANOMALY',
      activeSession.sessionTag,
      `链路异常 (第 ${nextAnomaly} 次)：${reasonZh} [Cronet-PB]，已自动触发深层清理 -> ${cleanedSlotInfo}`,
      `Link Anomaly (#${nextAnomaly}): ${reasonEn} [Cronet-PB], triggered deep cleanup -> ${cleanedSlotInfo}`,
      'warn'
    );
  };

  const buildOutboundProtocolFrameTrace = (acct: SimulatedAccountSession) => {
    const authUserIdx =
      acct.id === 'account-workspace' ? '1' : acct.id === 'account-heavy' ? '2' : '0';
    const quotaHexLen = (24 + (acct.parsed.fiveHourPct % 15)).toString(16).toUpperCase().padStart(2, '0');
    const streamHexLen = (68 + (acct.parsed.weeklyPct % 24)).toString(16).toUpperCase().padStart(2, '0');

    const h2TrailersLines = [
      `H2 Outbound #1 -> :method=POST :authority=robinandroid-pa.googleapis.com :path=/$rpc/google.internal.robin.v1.RobinService/GetUserQuota | TE: trailers | content-type=application/grpc | grpc-encoding=identity | grpc-accept-encoding=gzip,identity | x-goog-authuser=${authUserIdx}`,
      `H2 Outbound #2 -> :method=POST :authority=gemini.google.com :path=/_/BardChatUi/data/batchexecute?rpcids=hOoQ4d,o4g7id | TE: trailers | x-same-domain=1 | x-goog-authuser=${authUserIdx}`,
    ];
    const grpc5bFrames = [
      `gRPC-RPC 5B Frame #1 -> Header[00 00 00 00 ${quotaHexLen}] (Flag=0x00 Identity, PayloadLen=${parseInt(quotaHexLen, 16)}B) -> GetUserQuota [${acct.sessionTag}]`,
      `gRPC-RPC 5B Frame #2 -> Header[01 00 00 00 ${streamHexLen}] (Flag=0x01 GZIP, PayloadLen=${parseInt(streamHexLen, 16)}B) -> StreamGenerate [${acct.sessionTag}]`,
      `gRPC-RPC 5B Frame #3 -> Header[00 00 00 00 0E] (Flag=0x00 Identity, PayloadLen=14B) -> BardChatUi/batchexecute(hOoQ4d)`,
    ];
    return { h2TrailersLines, grpc5bFrames };
  };

  const runForegroundFullProtocolDiagnostic = (
    trigger: 'ACCOUNT_SWITCH' | 'MANUAL_TAP' | 'FORCE_SETTINGS_SCAN' | 'PAGE_REFRESH',
    acct: SimulatedAccountSession,
    usageUiOpened: boolean
  ) => {
    const { h2TrailersLines, grpc5bFrames } = buildOutboundProtocolFrameTrace(acct);
    const compactTrace = `${h2TrailersLines[0]}\n${grpc5bFrames[0]}`;
    setLastDiagTraceSummary(compactTrace);

    if (trigger === 'FORCE_SETTINGS_SCAN' || trigger === 'PAGE_REFRESH') {
      logDevEvent(
        'FULL_PROTOCOL_SCAN',
        acct.sessionTag,
        trigger === 'PAGE_REFRESH'
          ? `[刷新页面并获取额度] 已调用 WebView.reload() + 同源 in-page fetch(/usage + batchexecute) + gRPC ClientCalls.blockingUnaryCall，正在采集出站 HTTP/2 TE: trailers 与 gRPC-RPC 5B 帧头...`
          : `[HUD 设置弹窗 · 强制全量协议扫描] 手动调用 runForegroundFullProtocolDiagnostic()，正在采集并打印出站 HTTP/2 TE: trailers 与 gRPC-RPC 5B 帧头...`,
        trigger === 'PAGE_REFRESH'
          ? `[Refresh Page & Quota] Invoked WebView.reload() + in-page fetch(/usage + batchexecute) + gRPC ClientCalls.blockingUnaryCall; dumping outbound HTTP/2 TE: trailers & gRPC-RPC 5B frame headers...`
          : `[HUD Settings Modal · Force Full-Protocol Scan] Manually invoked runForegroundFullProtocolDiagnostic(); dumping outbound HTTP/2 TE: trailers & gRPC-RPC 5B frame headers...`,
        'event'
      );
      h2TrailersLines.forEach((line) => {
        logDevEvent(
          'FULL_PROTOCOL_SCAN',
          acct.sessionTag,
          `[出站 HTTP/2 头] ${line}`,
          `[Outbound H2 Header] ${line}`,
          'info'
        );
      });
      grpc5bFrames.forEach((frameLine) => {
        logDevEvent(
          'FULL_PROTOCOL_SCAN',
          acct.sessionTag,
          `[出站帧头] ${frameLine}`,
          `[Outbound Frame] ${frameLine}`,
          'info'
        );
      });
      return;
    }

    if (!usageUiOpened) {
      logDevEvent(
        'LINK_ANOMALY',
        acct.sessionTag,
        `[被动拦截诊断 · 未打开额度页] ${trigger}: 首页仅发射 StreamGenerate/Clearcut 懒加载未触发 GetUserQuota；若无全量扫描易出现：①APP_OPEN 首轮冷却抢跑错过 Cookie(__Secure-1PSID)/Bearer 抵达窗口；②Telemetry/Play 作用域覆盖单一 Auth 槽位引发 401；③gRPC start(listenerId) 与 sendMessage(callId) 请求体脱节或 https://grpc/ 虚拟域名被正则拦截`,
        `[Passive Hook Diagnosis · Usage UI Closed] ${trigger}: Home screen emits StreamGenerate/Clearcut without calling GetUserQuota; passive capture misses due to (1) initial throttle outrunning delayed Cookie/Bearer headers, (2) cross-service Auth token overwrite, (3) gRPC listenerId/callId body mismatch & virtual host filter`,
        'warn'
      );
      setTimeout(() => {
        logDevEvent(
          'FULL_PROTOCOL_SCAN',
          acct.sessionTag,
          `[前台全量协议快照监听器激活] Activity.onWindowFocusChanged(hasFocus=true) 触发四栈强扫：①DataStore PB (${acct.sessionTag}) -> ②perHostAuthorizations 按域隔离鉴权 + CookieManager -> ③DI Repo/内嵌 WebView XHR 探针 -> ④Cronet H2(TE:trailers)/gRPC-RPC(5B帧头)/batchexecute(动态刷新 SNlM0e at=) 主动重放\n${h2TrailersLines[0]}\n${grpc5bFrames[0]}`,
          `[Foreground Full-Protocol Snapshot Listener] Activity.onWindowFocusChanged(hasFocus=true) forced 4-stack sweep: (1) DataStore PB -> (2) Scoped perHostAuthorizations + CookieManager -> (3) DI Repo/Attached WebView probe -> (4) Cronet H2(TE:trailers)/gRPC-RPC(5B frame)/batchexecute(SNlM0e refresh) replay\n${h2TrailersLines[0]}\n${grpc5bFrames[0]}`,
          'event'
        );
      }, 240);
    } else {
      logDevEvent(
        'FULL_PROTOCOL_SCAN',
        acct.sessionTag,
        `[前台全量协议快照监听器 · 额度页已打开] 捕获直连 ${acct.headerSummary}，已学习并持久化去凭据端点模板与 5B gRPC/XHR 请求体供后续冷启无感直连复用\n${h2TrailersLines[0]}\n${grpc5bFrames[0]}`,
        `[Foreground Full-Protocol Snapshot Listener · Usage UI Open] Direct hit via ${acct.headerSummary}; persisted credential-free endpoint & framed request payload for zero-touch cold-start replay\n${h2TrailersLines[0]}\n${grpc5bFrames[0]}`,
        'info'
      );
    }
  };

  const handleSwitchAccount = (acct: SimulatedAccountSession) => {
    setSelectedAccountId(acct.id);
    setIsStaleOffline(false);
    setIsSessionDeepCleaned(false);
    setIsRefreshingHud(true);
    setLastSyncNote(
      isZh
        ? `检测到出站动态请求头变更 (${acct.sessionTag})：已隔离旧账号凭证/端点，并触发前台全量协议快照扫描`
        : `Dynamic outgoing auth/cookie header changed (${acct.sessionTag}): isolated previous credentials & triggered foreground full-protocol snapshot scan`
    );
    logDevEvent(
      'ACCOUNT_SWITCH',
      acct.sessionTag,
      `动态出站头变更 [${acct.accountLabelZh}]。清空旧 perHostAuthorizations 作用域缓存并切换至独立数据槽 [5h=${acct.parsed.fiveHourQuota}, Weekly=${acct.parsed.weeklyLimit}]`,
      `Dynamic header change [${acct.accountLabelEn}]. Flushed scoped perHostAuthorizations & switched to isolated slot [5h=${acct.parsed.fiveHourQuota}, Weekly=${acct.parsed.weeklyLimit}]`,
      'warn'
    );
    runForegroundFullProtocolDiagnostic('ACCOUNT_SWITCH', acct, usageSheetOpen);
    recordBatteryImpactEvent(acct.sessionTag, 'FG_DISPATCH', 'ACCOUNT_SWITCH');
    setTimeout(() => {
      setIsRefreshingHud(false);
      recordCachedNonZeroSnapshot(acct);
      logDevEvent(
        'PROTO_SCAN',
        acct.sessionTag,
        `全量协议重放与出站流拦截完成 (${acct.headerSummary})。QuotaSyncProvider(replaceSession=true) 广播已同步`,
        `Full-protocol replay & outbound stream intercepted (${acct.headerSummary}). QuotaSyncProvider(replaceSession=true) broadcast synchronized`,
        'success'
      );
      recordBatteryImpactEvent(acct.sessionTag, 'FG_SETTLE_IDLE', 'ACCOUNT_SWITCH');
    }, 620);
  };

  const handleToggleForeground = (fg: boolean) => {
    setIsGeminiForeground(fg);
    setUsageSheetOpen(false);
    setLastSyncNote(
      fg
        ? isZh
          ? 'Gemini 进入前台 (APP_OPEN)：HUD 已挂载并激活前台全量协议快照监听器'
          : 'Gemini entered foreground (APP_OPEN): HUD attached & armed foreground full-protocol snapshot listener'
        : isZh
        ? 'Gemini 退至后台 (TRIM_MEMORY_UI_HIDDEN)：HUD 已卸载、注销监听、清空临时凭证缓冲，工作线程降至 0'
        : 'Gemini moved to background: HUD detached, observers unregistered, buffers wiped, 0 active threads'
    );
    if (appOpenSettleTimerRef.current !== null) {
      window.clearTimeout(appOpenSettleTimerRef.current);
      appOpenSettleTimerRef.current = null;
    }
    if (fg) {
      lastQuotaUpdateAtRef.current = Date.now();
      scheduleForegroundHeartbeat();
      logDevEvent(
        'APP_OPEN',
        activeSession.sessionTag,
        `Gemini Activity.onResume / onWindowFocusChanged 前台激活。startedActivityCount=1, 挂载 QuotaHudView, 注册前台全量协议快照监听器（含 30s 无更新静默心跳）`,
        `Gemini Activity.onResume / onWindowFocusChanged foreground wake. startedActivityCount=1, attached QuotaHudView, armed full-protocol snapshot listener (30s idle heartbeat active)`,
        'success'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'FG_DISPATCH', 'APP_OPEN');
      appOpenSettleTimerRef.current = window.setTimeout(() => {
        appOpenSettleTimerRef.current = null;
        if (!isGeminiForegroundRef.current) return;
        recordBatteryImpactEvent(activeSessionRef.current.sessionTag, 'FG_SETTLE_IDLE', 'APP_OPEN');
      }, 480);
    } else {
      clearHeartbeatTimers();
      logDevEvent(
        'BACKGROUND_SLEEP',
        activeSession.sessionTag,
        `Gemini 退至后台 (TRIM_MEMORY_UI_HIDDEN)。startedActivityCount=0, isForegroundActive=false, 移除 HUD, 注销 30s 前台心跳检测, 清理临时请求头缓冲, 线程池缩减至 0`,
        `Gemini left foreground (TRIM_MEMORY_UI_HIDDEN). startedActivityCount=0, isForegroundActive=false, detached HUD, cleared 30s foreground heartbeat, wiped buffers, 0 active threads`,
        'warn'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'BG_SLEEP_PURGE', 'TRIM_MEMORY_UI_HIDDEN');
    }
  };

  const handleSimulateQuerySend = () => {
    if (!isGeminiForeground) return;
    setIsRefreshingHud(true);
    setLastSyncNote(
      isZh
        ? `发送提问事件 (QUERY_SENT · ${activeSession.sessionTag})：实时携带当前账号 Authorization/Cookie，流结束后触发单次轻量额度同步`
        : `User query sent (QUERY_SENT · ${activeSession.sessionTag}): intercepted live Authorization/Cookie header & triggered lightweight post-query sync`
    );
    logDevEvent(
      'QUERY_SENT',
      activeSession.sessionTag,
      `用户提问流出站 (Cronet.start / gRPC ClientCall.sendMessage)。捕获当前账号动态凭据，流结束后触发 1 次防抖轻量刷新`,
      `User query stream initiated (Cronet.start / gRPC ClientCall.sendMessage). Captured dynamic credentials, debounced post-query refresh queued`,
      'event'
    );
    recordBatteryImpactEvent(activeSession.sessionTag, 'FG_DISPATCH', 'QUERY_SENT');
    setTimeout(() => {
      setIsRefreshingHud(false);
      setIsStaleOffline(false);
      setIsSessionDeepCleaned(false);
      recordCachedNonZeroSnapshot(activeSession);
      logDevEvent(
        'PROTO_SCAN',
        activeSession.sessionTag,
        `提问响应 ProtoBuf 流解析完毕。获取最新额度: 5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), 每周=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'zh')})`,
        `Query response ProtoBuf parsed. Current quota: 5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), Weekly=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'en')})`,
        'info'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'FG_SETTLE_IDLE', 'QUERY_SENT');
    }, 600);
  };

  const triggerHudTapRipple = (clientX?: number, clientY?: number) => {
    const capsule = hudCapsuleRef.current;
    if (!capsule) return;
    const rect = capsule.getBoundingClientRect();
    const relX = typeof clientX === 'number' ? clientX - rect.left : rect.width * 0.5;
    const relY = typeof clientY === 'number' ? clientY - rect.top : rect.height * 0.5;
    const maxCornerDist = Math.max(
      Math.hypot(relX, relY),
      Math.hypot(rect.width - relX, relY),
      Math.hypot(relX, rect.height - relY),
      Math.hypot(rect.width - relX, rect.height - relY)
    );
    const size = Math.max(72, Math.ceil(maxCornerDist * 2.1));
    if (hudRippleTimerRef.current !== null) {
      window.clearTimeout(hudRippleTimerRef.current);
    }
    setHudTapRipple({ id: Date.now() + Math.random(), x: relX, y: relY, size });
    hudRippleTimerRef.current = window.setTimeout(() => {
      hudRippleTimerRef.current = null;
      setHudTapRipple(null);
    }, 620);
  };

  const performManualHudRefresh = (origin: 'CAPSULE_TAP' | 'REFRESH_BTN', clientX?: number, clientY?: number) => {
    if (!isGeminiForeground) return;
    triggerHudTapRipple(clientX, clientY);
    if (isRefreshingHud) return;
    setIsRefreshingHud(true);
    setLastSyncNote(
      isZh
        ? `手动前台刷新 (MANUAL_TAP · ${activeSession.sessionTag})：绕过节流强制执行全量协议快照扫描（零后台服务）`
        : `Manual foreground refresh (MANUAL_TAP · ${activeSession.sessionTag}): bypassed throttle to run foreground full-protocol snapshot scan`
    );
    logDevEvent(
      'MANUAL_TAP',
      activeSession.sessionTag,
      `HUD 胶囊点击触发手动刷新 (${origin} / MANUAL_TAP)。当前状态 usageSheetOpen=${usageSheetOpen}，已播放波纹反馈并触发 ForegroundFullProtocolSnapshotScan`,
      `HUD capsule tapped for manual refresh (${origin} / MANUAL_TAP). usageSheetOpen=${usageSheetOpen}, playing ripple feedback & invoking ForegroundFullProtocolSnapshotScan`,
      'event'
    );
    runForegroundFullProtocolDiagnostic('MANUAL_TAP', activeSession, usageSheetOpen);
    recordBatteryImpactEvent(activeSession.sessionTag, 'FG_DISPATCH', 'MANUAL_TAP');
    setTimeout(() => {
      setIsRefreshingHud(false);
      setIsStaleOffline(false);
      setIsSessionDeepCleaned(false);
      recordCachedNonZeroSnapshot(activeSession);
      logDevEvent(
        'PROTO_SCAN',
        activeSession.sessionTag,
        `全量协议快照扫描完毕 [5h=${activeSession.parsed.fiveHourQuota}, Weekly=${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'zh')}]。HUD 重绘完成 [Source: ${activeSession.parsed.source}]`,
        `Full-protocol snapshot scan finished [5h=${activeSession.parsed.fiveHourQuota}, Weekly=${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'en')}]. HUD redrawn [Source: ${activeSession.parsed.source}]`,
        'success'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'FG_SETTLE_IDLE', 'MANUAL_TAP');
    }, 680);
  };

  const triggerSimulatedRefresh = (e: React.MouseEvent) => {
    e.stopPropagation();
    performManualHudRefresh('REFRESH_BTN', e.clientX, e.clientY);
  };

  const triggerOpenUsageWebpage = (e: React.MouseEvent) => {
    e.stopPropagation();
    setUsageSheetOpen(true);
    setIsStaleOffline(false);
    setIsSessionDeepCleaned(false);
    recordCachedNonZeroSnapshot(activeSession);
  };

  const handleForceFullProtocolScanFromSettings = () => {
    if (isRefreshingHud || !isGeminiForeground) return;
    setIsRefreshingHud(true);
    setDevConsoleOpen(true);
    setLastSyncNote(
      isZh
        ? `HUD 设置弹窗手动触发「强制全量协议扫描」(${activeSession.sessionTag})：已打印出站 HTTP/2 TE: trailers 与 gRPC-RPC 5B 帧头并强制重拉额度`
        : `Manual "Force Full-Protocol Scan" triggered from HUD Settings (${activeSession.sessionTag}): dumped outbound H2 TE: trailers & gRPC-RPC 5B frames and forced fresh pull`
    );
    runForegroundFullProtocolDiagnostic('FORCE_SETTINGS_SCAN', activeSession, usageSheetOpen);
    recordBatteryImpactEvent(activeSession.sessionTag, 'FG_DISPATCH', 'FORCE_SETTINGS_SCAN');
    setTimeout(() => {
      setIsRefreshingHud(false);
      setIsStaleOffline(false);
      setIsSessionDeepCleaned(false);
      recordCachedNonZeroSnapshot(activeSession);
      logDevEvent(
        'PROTO_SCAN',
        activeSession.sessionTag,
        `强制全量协议扫描重拉完成 [5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), 每周=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'zh')})] · Source: ${activeSession.parsed.source}`,
        `Force full-protocol pull complete [5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), Weekly=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'en')})] · Source: ${activeSession.parsed.source}`,
        'success'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'FG_SETTLE_IDLE', 'FORCE_SETTINGS_SCAN');
    }, 520);
  };

  const handleRefreshPageAndQuota = (origin: 'HOST_HEADER' | 'HUD_SETTINGS' = 'HOST_HEADER') => {
    if (isRefreshingHud || !isGeminiForeground) return;
    setIsRefreshingHud(true);
    setDevConsoleOpen(true);
    setLastSyncNote(
      isZh
        ? `已触发页面刷新并重载额度 (${origin} · ${activeSession.sessionTag})：WebView.reload() + 同源 fetch(/usage) + gRPC ClientCalls.blockingUnaryCall 重放完成`
        : `Page refreshed & quota re-fetched (${origin} · ${activeSession.sessionTag}): WebView.reload() + in-page fetch(/usage) + gRPC ClientCalls.blockingUnaryCall complete`
    );
    runForegroundFullProtocolDiagnostic('PAGE_REFRESH', activeSession, usageSheetOpen);
    recordBatteryImpactEvent(activeSession.sessionTag, 'FG_DISPATCH', 'PAGE_REFRESH');
    setTimeout(() => {
      setIsRefreshingHud(false);
      setIsStaleOffline(false);
      setIsSessionDeepCleaned(false);
      recordCachedNonZeroSnapshot(activeSession);
      logDevEvent(
        'PROTO_SCAN',
        activeSession.sessionTag,
        `页面刷新 + 全协议额度拉取成功 [5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), 每周=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'zh')})] · Source: ${activeSession.parsed.source}`,
        `Page refresh + quota pull succeeded [5h=${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset}), Weekly=${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, 'en')})] · Source: ${activeSession.parsed.source}`,
        'success'
      );
      recordBatteryImpactEvent(activeSession.sessionTag, 'FG_SETTLE_IDLE', 'PAGE_REFRESH');
    }, 560);
  };

  const getHudDragBounds = () => {
    const capsule = hudCapsuleRef.current;
    const host = capsule?.parentElement;
    if (capsule && host) {
      const hostW = host.clientWidth;
      const isOrb = hudDockedEdgeRef.current !== 'NONE';
      const minX = isOrb ? 0 : 4;
      const maxXShift = isOrb
        ? Math.max(0, hostW - capsule.offsetWidth)
        : Math.max(minX + 8, hostW - capsule.offsetWidth - 4);
      const maxDownShift = Math.max(180, host.clientHeight - capsule.offsetHeight - 132);
      return {
        hostW,
        minX,
        maxX: maxXShift,
        minY: -6,
        maxY: maxDownShift,
      };
    }
    return { hostW: 400, minX: 4, maxX: 300, minY: -8, maxY: 260 };
  };

  const clampHudValue = (val: number, min: number, max: number) =>
    Math.max(min, Math.min(max, val));

  const rubberBandHudValue = (val: number, min: number, max: number, maxOvershoot = 18) => {
    if (val < min) {
      const over = min - val;
      return min - maxOvershoot * (1 - Math.exp(-over / 42));
    }
    if (val > max) {
      const over = val - max;
      return max + maxOvershoot * (1 - Math.exp(-over / 42));
    }
    return val;
  };

  const resolveIntendedDockEdge = (
    rawX: number,
    pointerLocalX: number,
    vx: number,
    bounds: { hostW: number; minX: number; maxX: number },
    dxFromStart: number
  ): HudDockEdge => {
    const isCurrentlyOrb = hudDockedEdgeRef.current !== 'NONE';
    if (isCurrentlyOrb) {
      const distLeft = Math.max(0, rawX - bounds.minX);
      const distRight = Math.max(0, bounds.maxX - rawX);
      const orbZone = 72;
      if (distLeft <= orbZone && distLeft <= distRight) return 'LEFT';
      if (distRight <= orbZone) return 'RIGHT';
      if (pointerLocalX <= 64) return 'LEFT';
      if (pointerLocalX >= bounds.hostW - 64) return 'RIGHT';
      return 'NONE';
    }

    const span = bounds.maxX - bounds.minX;
    const distLeft = Math.max(0, rawX - bounds.minX);
    const distRight = Math.max(0, bounds.maxX - rawX);
    const edgeZonePx = Math.min(HUD_MAGNET_EDGE_THRESHOLD_PX, Math.max(24, span * 0.38));

    if (
      rawX <= bounds.minX - 6 ||
      (pointerLocalX <= 68 && dxFromStart < -14) ||
      (vx <= -0.32 && dxFromStart < -18)
    ) {
      return 'LEFT';
    }
    if (
      rawX >= bounds.maxX + 6 ||
      (pointerLocalX >= bounds.hostW - 68 && dxFromStart > 14) ||
      (vx >= 0.32 && dxFromStart > 18)
    ) {
      return 'RIGHT';
    }

    if (span <= 84) {
      if (dxFromStart <= -18 && distLeft <= distRight) return 'LEFT';
      if (dxFromStart >= 18 && distRight <= distLeft) return 'RIGHT';
      if (dxFromStart <= -28) return 'LEFT';
      if (dxFromStart >= 28) return 'RIGHT';
    } else {
      if (distLeft <= edgeZonePx && distLeft <= distRight) return 'LEFT';
      if (distRight <= edgeZonePx) return 'RIGHT';
    }
    return 'NONE';
  };

  const applyHudTransform = (x: number, y: number) => {
    hudPosRef.current = { x, y };
    if (hudCapsuleRef.current) {
      hudCapsuleRef.current.style.transform = `translate3d(${x.toFixed(2)}px, ${y.toFixed(2)}px, 0)`;
    }
  };

  const ensureHudAnimationLoop = () => {
    if (hudAnimRafRef.current !== null) return;
    let lastFrameTime = performance.now();

    const step = (now: number) => {
      const dt = Math.min(34, Math.max(4, now - lastFrameTime));
      lastFrameTime = now;
      const frameScale = dt / 16.67;

      const drag = dragRef.current;
      const bounds = getHudDragBounds();

      if (drag.pointerDown) {
        const idleSinceSample = now - drag.lastSampleTimeMs;
        if (idleSinceSample > 24) {
          const holdDecay = Math.pow(0.72, frameScale);
          drag.vx *= holdDecay;
          drag.vy *= holdDecay;
        }

        const leadX = clampHudValue(drag.vx * HUD_FRAME_SMOOTH_OFFSET_MS, -14, 14);
        const leadY = clampHudValue(drag.vy * HUD_FRAME_SMOOTH_OFFSET_MS, -14, 14);
        drag.targetX = rubberBandHudValue(drag.filteredX + leadX, bounds.minX, bounds.maxX);
        drag.targetY = rubberBandHudValue(drag.filteredY + leadY, bounds.minY, bounds.maxY);

        const lerpAlpha = 1 - Math.pow(1 - 0.52, frameScale);
        const curX = hudPosRef.current.x;
        const curY = hudPosRef.current.y;
        const dx = drag.targetX - curX;
        const dy = drag.targetY - curY;

        if (Math.abs(dx) < 0.08 && Math.abs(dy) < 0.08 && Math.hypot(drag.vx, drag.vy) < 0.015) {
          applyHudTransform(drag.targetX, drag.targetY);
          hudAnimRafRef.current = null;
          return;
        }
        applyHudTransform(curX + dx * lerpAlpha, curY + dy * lerpAlpha);
        hudAnimRafRef.current = requestAnimationFrame(step);
        return;
      }

      // Release phase: inertial glide + deterministic Left/Right edge Magnetism -> Floating Orb
      const decay = Math.pow(0.88, frameScale);
      drag.vx *= decay;
      drag.vy *= decay;

      const rawNextTargetX = drag.targetX + drag.vx * dt;
      const rawNextTargetY = drag.targetY + drag.vy * dt;
      let nextTargetX = clampHudValue(rawNextTargetX, bounds.minX, bounds.maxX);
      let nextTargetY = clampHudValue(rawNextTargetY, bounds.minY, bounds.maxY);

      if (rawNextTargetX !== nextTargetX) drag.vx *= 0.4;
      if (rawNextTargetY !== nextTargetY) drag.vy *= 0.45;

      const speed = Math.hypot(drag.vx, drag.vy);
      let xMagnetPending = false;
      const capsule = hudCapsuleRef.current;

      const activeIntendedDock: HudDockEdge =
        drag.intendedDock !== 'NONE'
          ? drag.intendedDock
          : speed < 0.18
          ? (() => {
              const dLeft = Math.abs(nextTargetX - bounds.minX);
              const dRight = Math.abs(bounds.maxX - nextTargetX);
              if (hudDockedEdgeRef.current !== 'NONE') {
                if (dLeft <= 72 && dLeft <= dRight) return 'LEFT';
                if (dRight <= 72) return 'RIGHT';
                return 'NONE';
              }
              if (dLeft <= HUD_MAGNET_EDGE_THRESHOLD_PX && dLeft <= dRight) return 'LEFT';
              if (dRight <= HUD_MAGNET_EDGE_THRESHOLD_PX) return 'RIGHT';
              return 'NONE';
            })()
          : hudDockedEdgeRef.current;

      if (capsule && (drag.intendedDock !== 'NONE' || speed < 0.18)) {
        const magnetAlpha = 1 - Math.pow(1 - 0.34, frameScale);
        if (activeIntendedDock === 'LEFT' || activeIntendedDock === 'RIGHT') {
          const snapX = activeIntendedDock === 'LEFT' ? bounds.minX : bounds.maxX;
          const deltaSnapX = snapX - nextTargetX;
          if (Math.abs(deltaSnapX) < 0.6) {
            nextTargetX = snapX;
          } else {
            nextTargetX += deltaSnapX * magnetAlpha;
            drag.vx *= 0.55;
            xMagnetPending = true;
          }
        }

        const distTop = Math.abs(nextTargetY - bounds.minY);
        const distBottom = Math.abs(bounds.maxY - nextTargetY);
        if (Math.min(distTop, distBottom) <= 28) {
          const snapY = distTop <= distBottom ? bounds.minY : bounds.maxY;
          const deltaSnapY = snapY - nextTargetY;
          if (Math.abs(deltaSnapY) < 0.35) {
            nextTargetY = snapY;
          } else {
            nextTargetY += deltaSnapY * magnetAlpha;
            drag.vy *= 0.6;
          }
        }
      }

      drag.targetX = nextTargetX;
      drag.targetY = nextTargetY;

      const curX = hudPosRef.current.x;
      const curY = hudPosRef.current.y;
      const followAlpha = 1 - Math.pow(1 - 0.34, frameScale);
      const nextX = curX + (nextTargetX - curX) * followAlpha;
      const nextY = curY + (nextTargetY - curY) * followAlpha;

      const distX = Math.abs(nextTargetX - nextX);
      const distY = Math.abs(nextTargetY - nextY);
      const readyToCommitDock =
        !xMagnetPending &&
        distX < 1.2 &&
        (activeIntendedDock !== hudDockedEdgeRef.current) &&
        (drag.intendedDock !== 'NONE' || speed < 0.12);

      if (readyToCommitDock) {
        drag.intendedDock = 'NONE';
        drag.vx = 0;
        drag.vy = 0;
        applyHudTransform(nextTargetX, nextY);
        setHudDragEdgePreview('NONE');
        setHudDockedEdge(activeIntendedDock);
        if (distY < 0.35) {
          hudAnimRafRef.current = null;
          return;
        }
        hudAnimRafRef.current = requestAnimationFrame(step);
        return;
      }

      if (!xMagnetPending && speed < 0.03 && distX < 0.25 && distY < 0.25) {
        drag.intendedDock = 'NONE';
        drag.vx = 0;
        drag.vy = 0;
        applyHudTransform(nextTargetX, nextTargetY);
        setHudDragEdgePreview('NONE');
        hudAnimRafRef.current = null;
        if (activeIntendedDock !== hudDockedEdgeRef.current) {
          setHudDockedEdge(activeIntendedDock);
        }
        return;
      }

      applyHudTransform(nextX, nextY);
      hudAnimRafRef.current = requestAnimationFrame(step);
    };

    hudAnimRafRef.current = requestAnimationFrame(step);
  };

  const onHudPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement;
    if (target.closest('[data-hud-action="true"]')) {
      return;
    }
    e.currentTarget.setPointerCapture(e.pointerId);
    const now = performance.now();
    const hostRect = e.currentTarget.parentElement?.getBoundingClientRect();
    const localX = hostRect ? e.clientX - hostRect.left : 0;
    dragRef.current = {
      startX: e.clientX,
      startY: e.clientY,
      origX: hudPosRef.current.x,
      origY: hudPosRef.current.y,
      rawX: hudPosRef.current.x,
      pointerLocalX: localX,
      intendedDock: 'NONE',
      filteredX: hudPosRef.current.x,
      filteredY: hudPosRef.current.y,
      targetX: hudPosRef.current.x,
      targetY: hudPosRef.current.y,
      lastClientX: e.clientX,
      lastClientY: e.clientY,
      lastTimeMs: now,
      lastSampleTimeMs: now,
      vx: 0,
      vy: 0,
      moved: false,
      pointerDown: true,
    };
  };

  const onHudPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.pointerDown) return;

    const dx = e.clientX - drag.startX;
    const dy = e.clientY - drag.startY;
    if (!drag.moved && (Math.abs(dx) > 3 || Math.abs(dy) > 3)) {
      drag.moved = true;
    }
    if (!drag.moved) return;

    const now = performance.now();
    const stepDx = e.clientX - drag.lastClientX;
    const stepDy = e.clientY - drag.lastClientY;
    const stepDist = Math.hypot(stepDx, stepDy);
    const sampleDt = now - drag.lastSampleTimeMs;

    if (stepDist < HUD_TOUCH_JITTER_DEADBAND_PX && sampleDt < HUD_TOUCH_SAMPLE_WINDOW_MS) {
      return;
    }

    const dt = Math.min(64, Math.max(4, now - drag.lastTimeMs));
    const instVx = stepDx / dt;
    const instVy = stepDy / dt;

    drag.vx = drag.vx * 0.55 + clampHudValue(instVx, -1.8, 1.8) * 0.45;
    drag.vy = drag.vy * 0.55 + clampHudValue(instVy, -1.8, 1.8) * 0.45;
    drag.lastClientX = e.clientX;
    drag.lastClientY = e.clientY;
    drag.lastTimeMs = now;
    drag.lastSampleTimeMs = now;

    const speed = Math.hypot(drag.vx, drag.vy);
    const posAlpha = clampHudValue(0.48 + speed * 0.44, 0.48, 0.96);
    const rawX = drag.origX + dx;
    const rawY = drag.origY + dy;
    drag.rawX = rawX;
    const hostRect = e.currentTarget.parentElement?.getBoundingClientRect();
    const pointerLocalX = hostRect ? e.clientX - hostRect.left : drag.pointerLocalX;
    drag.pointerLocalX = pointerLocalX;

    drag.filteredX = drag.filteredX + (rawX - drag.filteredX) * posAlpha;
    drag.filteredY = drag.filteredY + (rawY - drag.filteredY) * posAlpha;

    const bounds = getHudDragBounds();
    const leadX = clampHudValue(drag.vx * HUD_FRAME_SMOOTH_OFFSET_MS, -14, 14);
    const leadY = clampHudValue(drag.vy * HUD_FRAME_SMOOTH_OFFSET_MS, -14, 14);
    drag.targetX = rubberBandHudValue(drag.filteredX + leadX, bounds.minX, bounds.maxX);
    drag.targetY = rubberBandHudValue(drag.filteredY + leadY, bounds.minY, bounds.maxY);

    const previewDock = resolveIntendedDockEdge(rawX, pointerLocalX, drag.vx, bounds, dx);
    drag.intendedDock = previewDock;
    setHudDragEdgePreview((prev) => (prev === previewDock ? prev : previewDock));

    ensureHudAnimationLoop();
  };

  const onHudPointerUp = (e: React.PointerEvent<HTMLDivElement>) => {
    const drag = dragRef.current;
    if (!drag.pointerDown) return;
    drag.pointerDown = false;
    setHudDragEdgePreview('NONE');
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      // ignore if capture already released
    }
    if (drag.moved) {
      const bounds = getHudDragBounds();
      const dx = e.clientX - drag.startX;
      const hostRect = e.currentTarget.parentElement?.getBoundingClientRect();
      const pointerLocalX = hostRect ? e.clientX - hostRect.left : drag.pointerLocalX;
      const intended = resolveIntendedDockEdge(drag.rawX, pointerLocalX, drag.vx, bounds, dx);
      drag.intendedDock = intended;
      drag.targetX =
        intended === 'LEFT'
          ? bounds.minX
          : intended === 'RIGHT'
          ? bounds.maxX
          : clampHudValue(drag.filteredX, bounds.minX, bounds.maxX);
      drag.targetY = clampHudValue(drag.filteredY, bounds.minY, bounds.maxY);
      if (performance.now() - drag.lastSampleTimeMs > 64) {
        drag.vx = 0;
        drag.vy = 0;
      }
      ensureHudAnimationLoop();
    } else if (hudDockedEdgeRef.current !== 'NONE') {
      triggerHudTapRipple(e.clientX, e.clientY);
      setHudDockedEdge('NONE');
    } else {
      performManualHudRefresh('CAPSULE_TAP', e.clientX, e.clientY);
    }
  };

  const pickBarColorClass = (pct: number) => {
    if (isStaleOffline) return simDarkTheme ? 'bg-slate-500' : 'bg-slate-400';
    if (pct >= 90) return simDarkTheme ? 'bg-red-400' : 'bg-red-500';
    if (pct >= 75) return simDarkTheme ? 'bg-amber-400' : 'bg-amber-500';
    if (hudTheme === 'MD3') {
      return simDarkTheme ? 'bg-violet-300' : 'bg-violet-600';
    }
    if (hudTheme === 'LIQUID_GLASS') {
      return simDarkTheme ? 'bg-cyan-300' : 'bg-cyan-600';
    }
    return simDarkTheme ? 'bg-sky-400' : 'bg-blue-500';
  };

  const isHighLoadQuota =
    !isStaleOffline &&
    !isSessionDeepCleaned &&
    (activeSession.parsed.fiveHourPct > 90 || activeSession.parsed.weeklyPct > 90);

  const capsuleContainerClass = useMemo(() => {
    const highLoadClass = isHighLoadQuota
      ? simDarkTheme
        ? 'animate-high-load-shadow ring-1 ring-red-400/35'
        : 'animate-high-load-shadow ring-1 ring-red-500/30'
      : '';
    const miuixEnergyBlurClass =
      hudTheme === 'MIUIX' && isHighBatteryImpact && !isSessionDeepCleaned
        ? 'animate-miuix-energy-blur'
        : '';
    const liquidGlassBreatheClass =
      hudTheme === 'LIQUID_GLASS' && isHighBatteryImpact && !isSessionDeepCleaned
        ? 'animate-liquid-glass-breathe'
        : '';

    if (isStaleOffline) {
      if (hudTheme === 'LIQUID_GLASS') {
        const base = simDarkTheme
          ? 'backdrop-blur-2xl border-white/35 text-slate-300'
          : 'backdrop-blur-2xl border-white/80 text-slate-600';
        return liquidGlassBreatheClass ? `${base} ${liquidGlassBreatheClass}` : base;
      }
      if (hudTheme === 'MIUIX') {
        const base = simDarkTheme
          ? 'bg-zinc-900/80 backdrop-blur-xl border-slate-500/40 text-slate-400 shadow-lg shadow-black/40'
          : 'bg-white/85 backdrop-blur-xl border-slate-400/40 text-slate-500 shadow-lg shadow-slate-900/10';
        return miuixEnergyBlurClass ? `${base} ${miuixEnergyBlurClass}` : base;
      }
      return simDarkTheme
        ? 'bg-[#292533]/95 border-gray-500/45 text-gray-400 shadow-md shadow-black/40'
        : 'bg-[#F5EFFB]/95 border-gray-400/50 text-gray-500 shadow-md shadow-indigo-950/10';
    }
    if (hudTheme === 'LIQUID_GLASS') {
      const base = simDarkTheme
        ? 'backdrop-blur-2xl border-white/40 text-white'
        : 'backdrop-blur-2xl border-white/85 text-slate-950';
      return [base, highLoadClass, liquidGlassBreatheClass].filter(Boolean).join(' ');
    }
    if (hudTheme === 'MIUIX') {
      const base = simDarkTheme
        ? 'bg-zinc-900/80 backdrop-blur-xl border-white/20 text-slate-50 shadow-lg shadow-black/40'
        : 'bg-white/85 backdrop-blur-xl border-slate-900/12 text-slate-900 shadow-lg shadow-slate-900/12';
      return [base, highLoadClass, miuixEnergyBlurClass].filter(Boolean).join(' ');
    }
    const base = simDarkTheme
      ? 'bg-[#292533]/95 border-[#938F99]/40 text-[#E6E1E5] shadow-md shadow-black/40'
      : 'bg-[#F5EFFB]/95 border-[#CAC4D0]/70 text-[#1D1B20] shadow-md shadow-indigo-950/10';
    return highLoadClass ? `${base} ${highLoadClass}` : base;
  }, [hudTheme, simDarkTheme, isStaleOffline, isHighLoadQuota, isHighBatteryImpact, isSessionDeepCleaned]);

  const capsuleLabelClass = useMemo(() => {
    if (isStaleOffline) {
      return simDarkTheme ? 'text-slate-400' : 'text-slate-500';
    }
    if (hudTheme === 'LIQUID_GLASS') {
      return simDarkTheme ? 'text-cyan-100/90' : 'text-slate-700';
    }
    if (hudTheme === 'MIUIX') {
      return simDarkTheme ? 'text-slate-400' : 'text-slate-500';
    }
    return simDarkTheme ? 'text-[#CAC4D0]' : 'text-[#49454F]';
  }, [hudTheme, simDarkTheme, isStaleOffline]);

  const capsuleTrackClass = useMemo(() => {
    if (hudTheme === 'LIQUID_GLASS') {
      return simDarkTheme ? 'bg-white/25' : 'bg-cyan-950/15';
    }
    if (hudTheme === 'MIUIX') {
      return simDarkTheme ? 'bg-white/20' : 'bg-slate-900/15';
    }
    return simDarkTheme ? 'bg-[#4A4458]' : 'bg-[#E8DEF8]';
  }, [hudTheme, simDarkTheme]);

  const capsuleIconClass = useMemo(() => {
    if (isStaleOffline) {
      return simDarkTheme
        ? 'text-slate-400 hover:bg-white/10 active:bg-white/20'
        : 'text-slate-500 hover:bg-slate-900/10 active:bg-slate-900/15';
    }
    if (hudTheme === 'LIQUID_GLASS') {
      return simDarkTheme
        ? 'text-cyan-100 hover:bg-white/20 active:bg-white/30'
        : 'text-cyan-800 hover:bg-white/50 active:bg-white/70';
    }
    if (hudTheme === 'MIUIX') {
      return simDarkTheme
        ? 'text-slate-300 hover:bg-white/15 active:bg-white/25'
        : 'text-slate-600 hover:bg-slate-900/10 active:bg-slate-900/15';
    }
    return simDarkTheme
      ? 'text-violet-300 hover:bg-violet-300/15 active:bg-violet-300/25'
      : 'text-violet-700 hover:bg-violet-700/10 active:bg-violet-700/20';
  }, [hudTheme, simDarkTheme, isStaleOffline]);

  return (
    <div className="min-h-screen bg-slate-50 text-slate-900 flex flex-col lg:flex-row">
      {/* Sidebar Navigation */}
      <aside className="w-full lg:w-64 shrink-0 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200">
          <div className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            Gemini-Eye
          </div>
          <div className="mt-1 text-xs text-slate-500">
            <span>Zero-Background · API 102 + 82</span>
            <span aria-hidden="true"> · </span>
            <span>v2.1.58</span>
          </div>
        </div>

        <nav className="p-3 space-y-1 border-b border-slate-200">
          <button
            type="button"
            onClick={() => setActiveView('simulator')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'simulator'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <Smartphone className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isZh ? '动态切号与纯前台预览' : 'Session & Foreground Simulator'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('trend_analysis')}
            className={`w-full flex items-center justify-between gap-2 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'trend_analysis'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <span className="flex items-center gap-2.5 min-w-0">
              <TrendingUp className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {isZh ? '趋势关联分析 (Trend Analysis)' : 'Trend Analysis'}
              </span>
            </span>
            {highUsageTrendOccurrences.length > 0 && (
              <span
                className={`text-[10px] font-mono px-1.5 py-0.5 rounded shrink-0 ${
                  activeView === 'trend_analysis'
                    ? 'bg-rose-500 text-white'
                    : 'bg-rose-100 text-rose-700'
                }`}
              >
                {highUsageTrendOccurrences.length}
              </span>
            )}
          </button>

          <button
            type="button"
            onClick={() => setActiveView('files')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'files'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FileCode className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isZh
                ? `Android 工程源码 (${PROJECT_FILES.length})`
                : `Android Source Files (${PROJECT_FILES.length})`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => setActiveView('spec')}
            className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm font-medium rounded-lg transition-colors whitespace-nowrap cursor-pointer ${
              activeView === 'spec'
                ? 'bg-slate-900 text-white'
                : 'text-slate-600 hover:bg-slate-100 hover:text-slate-900'
            }`}
          >
            <FolderGit2 className="w-4 h-4 shrink-0" />
            <span className="truncate">
              {isZh ? 'v2.1.58 零后台动态会话架构' : 'v2.1.58 Zero-Background Spec'}
            </span>
          </button>
        </nav>

        <div className="p-3 flex-1 overflow-y-auto hidden lg:block">
          <div className="px-2 pb-2 text-xs font-medium text-slate-500">
            {isZh ? '核心文件直达' : 'Project File Tree'}
          </div>
          <div className="space-y-0.5">
            {PROJECT_FILES.map((file) => {
              const active = activeView === 'files' && selectedPath === file.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => {
                    setSelectedPath(file.path);
                    setActiveView('files');
                  }}
                  className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-mono truncate transition-colors cursor-pointer ${
                    active
                      ? 'bg-slate-100 text-slate-900 font-semibold'
                      : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                  }`}
                  title={file.path}
                >
                  {file.label}
                </button>
              );
            })}
          </div>
        </div>
      </aside>

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <header className="flex items-center justify-between gap-6 px-6 py-3.5 bg-white border-b border-slate-200">
          <div className="flex items-center gap-2 text-sm text-slate-600 min-w-0">
            <span className="font-semibold text-slate-900 whitespace-nowrap">
              {isZh ? 'Gemini 零后台胶囊监控模块' : 'Gemini Zero-Background HUD'}
            </span>
            <span aria-hidden="true">/</span>
            <span className="truncate">
              {activeView === 'simulator'
                ? isZh
                  ? '动态 Authorization/Cookie 切号隔离 · 前台挂载 / 后台完全休眠'
                  : 'Dynamic Session Interception · Foreground-Only Lifecycle'
                : activeView === 'trend_analysis'
                ? isZh
                  ? 'Trend Analysis · 能耗时间线与 High Usage Trend 事件关联叠加分析'
                  : 'Trend Analysis · High Usage Trend Triggers Overlaid on Energy Timeline'
                : activeView === 'files'
                ? currentFile.path
                : isZh
                ? 'v2.1.58 零后台与动态多账号架构说明'
                : 'v2.1.58 Zero-Background & Dynamic Session Spec'}
            </span>
          </div>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {zipDownloaded ? <Check className="w-4 h-4" /> : <Download className="w-4 h-4" />}
            <span>
              {zipDownloaded
                ? isZh
                  ? '已导出 v2.1.58 工程 .zip'
                  : 'v2.1.58 .zip Downloaded'
                : isZh
                ? '导出 v2.1.58 Android 工程 (.zip)'
                : 'Export v2.1.58 Project (.zip)'}
            </span>
          </button>
        </header>

        {/* Workspace Toolbar */}
        <div className="px-6 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap items-center justify-between gap-4">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
            <button
              type="button"
              onClick={() => {
                setSelectedPath('app/src/main/java/com/example/bardquotahook/ModernQuotaModule.kt');
                setActiveView('files');
              }}
              className="font-mono text-slate-800 hover:text-blue-600 underline underline-offset-4 cursor-pointer"
            >
              ModernQuotaModule.kt
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setSelectedPath('app/src/main/java/com/example/bardquotahook/QuotaCoreEngine.kt');
                setActiveView('files');
              }}
              className="font-mono text-slate-800 hover:text-blue-600 underline underline-offset-4 cursor-pointer"
            >
              QuotaCoreEngine.kt
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setSelectedPath('app/src/main/java/com/example/bardquotahook/QuotaHookEntry.kt');
                setActiveView('files');
              }}
              className="font-mono text-slate-800 hover:text-blue-600 underline underline-offset-4 cursor-pointer"
            >
              QuotaHookEntry.kt
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setSelectedPath('app/proguard-rules.pro');
                setActiveView('files');
              }}
              className="font-mono text-slate-800 hover:text-blue-600 underline underline-offset-4 cursor-pointer"
            >
              proguard-rules.pro
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={() => {
                setSelectedPath('app/src/main/AndroidManifest.xml');
                setActiveView('files');
              }}
              className="font-mono text-slate-800 hover:text-blue-600 underline underline-offset-4 cursor-pointer"
            >
              AndroidManifest.xml
            </button>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-200/70 rounded-lg">
            <button
              type="button"
              onClick={() => {
                setUiLang('zh');
                setHudLang('zh');
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                uiLang === 'zh'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              中文工作台
            </button>
            <button
              type="button"
              onClick={() => {
                setUiLang('en');
                setHudLang('en');
              }}
              className={`px-3 py-1 text-xs font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                uiLang === 'en'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              English
            </button>
          </div>
        </div>

        {/* Main Workspace Body */}
        <main className="p-6 max-w-6xl w-full mx-auto flex-1">
          {activeView === 'simulator' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
              {/* Left Column: Lifecycle, Account Session & Theme Controls */}
              <div className="lg:col-span-6 space-y-5">
                {/* 1. Zero-Background Lifecycle Gate */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900">
                      {isZh
                        ? '1. 零后台应用内生命周期 (Zero-Background Lifecycle)'
                        : '1. Zero-Background In-App Lifecycle'}
                    </div>
                    <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isZh
                      ? '无任何常驻 Service 或轮询定时器。仅当 Gemini Activity 进入前台时挂载 HUD；切回桌面或锁屏时立即卸载 HUD、注销监听并将线程池缩减至 0 线程。'
                      : 'Zero background or foreground services. HUD attaches strictly when Gemini enters foreground and detaches + spins down to 0 threads on background.'}
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => handleToggleForeground(true)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left cursor-pointer ${
                        isGeminiForeground
                          ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold">
                        {isZh ? 'Gemini 前台运行中 (Awake)' : 'Gemini Foreground (Awake)'}
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {isZh ? 'HUD 已挂载 · 按需事件触发' : 'HUD attached · Event-driven'}
                      </div>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleForeground(false)}
                      className={`px-3 py-2 text-xs font-medium rounded-lg border transition-colors text-left cursor-pointer ${
                        !isGeminiForeground
                          ? 'bg-slate-900 border-slate-900 text-white'
                          : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <div className="font-semibold flex items-center gap-1.5">
                        <Moon className="w-3.5 h-3.5" />
                        <span>
                          {isZh ? '退至后台休眠 (Sleep)' : 'Background Sleep (0 Threads)'}
                        </span>
                      </div>
                      <div className="text-[11px] opacity-80 mt-0.5">
                        {isZh ? 'HUD 已卸载 · 0 后台线程耗电' : 'HUD detached · 0 idle CPU/threads'}
                      </div>
                    </button>
                  </div>
                </div>

                {/* 2. Dynamic Session & Google Account Switcher */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-sm font-semibold text-slate-900">
                      {isZh
                        ? '2. 动态 Authorization / Cookie 切号拦截'
                        : '2. Dynamic Session & Cookie Account Switching'}
                    </div>
                    <UserCheck className="w-4 h-4 text-blue-600 shrink-0" />
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">
                    {isZh
                      ? '绝不硬编码静态 Cookie 或 Token。实时从 Cronet / gRPC Metadata / OkHttp 出站请求头提取稳定会话指纹，应用内切换 Google 账号时立即隔离旧缓存并无缝刷新：'
                      : 'Never uses hardcoded cookies/tokens. Dynamically intercepts outgoing Cronet/gRPC headers to isolate per-account quota states on Google account switch:'}
                  </p>

                  <div className="space-y-2">
                    {ACCOUNT_SESSIONS.map((acct) => {
                      const selected = acct.id === activeSession.id;
                      return (
                        <button
                          key={acct.id}
                          type="button"
                          onClick={() => handleSwitchAccount(acct)}
                          className={`w-full text-left p-3 rounded-lg border transition-colors cursor-pointer ${
                            selected
                              ? 'bg-slate-900 text-white border-slate-900'
                              : 'bg-slate-50 text-slate-800 border-slate-200 hover:border-slate-300'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2 text-xs font-medium">
                            <span>{isZh ? acct.accountLabelZh : acct.accountLabelEn}</span>
                            <span className="font-mono opacity-80">{acct.sessionTag}</span>
                          </div>
                          <div className="mt-1 text-[11px] font-mono opacity-75 truncate">
                            {acct.headerSummary}
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>

                {/* 3. Dual Language (i18n) & Theme Engine */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="text-sm font-semibold text-slate-900">
                    {isZh
                      ? '3. 双语标签 (i18n) 与三主题引擎 (MIUIX / MD3 / Liquid Glass)'
                      : '3. Dual Language (i18n) & Theme Engine (MIUIX / MD3 / Liquid Glass)'}
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <div className="text-xs text-slate-500 mb-1.5">
                        {isZh ? 'HUD 语言切换 (i18n)' : 'HUD Language (i18n)'}
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setHudLang('zh')}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            hudLang === 'zh'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          5h / 每周 (CN)
                        </button>
                        <button
                          type="button"
                          onClick={() => setHudLang('en')}
                          className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer ${
                            hudLang === 'en'
                              ? 'bg-slate-900 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          5h / Weekly (EN)
                        </button>
                      </div>
                    </div>

                    <div>
                      <div className="text-xs text-slate-500 mb-1.5">
                        {isZh ? '胶囊视觉引擎' : 'Capsule Theme Engine'}
                      </div>
                      <div className="grid grid-cols-3 gap-1 p-1 bg-slate-100 rounded-lg">
                        <button
                          type="button"
                          onClick={() => setHudTheme('MIUIX')}
                          className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                            hudTheme === 'MIUIX'
                              ? 'bg-sky-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? 'MIUIX 毛玻璃' : 'MIUIX'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHudTheme('MD3')}
                          className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                            hudTheme === 'MD3'
                              ? 'bg-violet-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? 'MD3 动态色' : 'MD3'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setHudTheme('LIQUID_GLASS')}
                          className={`py-1.5 px-1.5 text-[11px] font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap truncate ${
                            hudTheme === 'LIQUID_GLASS'
                              ? 'bg-cyan-600 text-white'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '液态玻璃' : 'Liquid Glass'}
                        </button>
                      </div>
                    </div>
                  </div>

                  {/* Real-time HUD Opacity & Glass Blur Intensity */}
                  <div className="pt-2 border-t border-slate-100 space-y-2">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-medium text-slate-700">
                        {hudTheme === 'LIQUID_GLASS'
                          ? isZh
                            ? 'HUD 不透明度 & 液态玻璃折射'
                            : 'HUD Opacity & Liquid Glass Refraction'
                          : isZh
                          ? 'HUD 不透明度 & MIUIX 模糊强度'
                          : 'HUD Opacity & MIUIX Blur Intensity'}
                      </span>
                      <div className="flex items-center gap-2 font-mono text-[11px]">
                        <span className="px-1.5 py-0.5 rounded bg-sky-50 text-sky-700 border border-sky-200 font-semibold">
                          {hudOpacity}%
                        </span>
                        {(hudTheme === 'MIUIX' || hudTheme === 'LIQUID_GLASS') && (
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 text-slate-700 border border-slate-200">
                            {hudTheme === 'LIQUID_GLASS'
                              ? `Refract ${miuixBlurPx + 4}px`
                              : `Blur ${miuixBlurPx}px`}
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            setIsGeminiForeground(true);
                            setUsageSheetOpen(true);
                          }}
                          className="px-2 py-0.5 rounded bg-slate-900 text-white hover:bg-slate-800 transition-colors cursor-pointer"
                        >
                          {isZh ? '打开设置弹窗' : 'Open Settings Modal'}
                        </button>
                      </div>
                    </div>
                    <input
                      type="range"
                      min={20}
                      max={100}
                      step={1}
                      value={hudOpacity}
                      onChange={(e) => setHudOpacity(Number(e.target.value))}
                      aria-label={isZh ? 'HUD 不透明度滑块' : 'HUD Opacity Slider'}
                      className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none cursor-pointer accent-sky-600"
                    />
                  </div>

                  {/* Identical Settings App Mirror */}
                  <div className="pt-2 border-t border-slate-100">
                    <div className="text-[11px] text-slate-500 mb-2">
                      {isZh
                        ? `MainActivity 同步镜像 (当前会话 ${activeSession.sessionTag})：`
                        : `MainActivity Mirror (Session ${activeSession.sessionTag}):`}
                    </div>
                    <div className="px-3 py-2 rounded-lg bg-slate-900 text-slate-100 font-mono text-xs flex flex-wrap items-center justify-between gap-2">
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-slate-400">5h</span>
                        <span className="w-6 h-1.5 rounded-full bg-white/20 overflow-hidden inline-block">
                          <span ref={settingsBar5hRef} className="block h-full rounded-full bg-sky-400" />
                        </span>
                        <span>
                          {activeSession.parsed.fiveHourQuota} ({activeSession.parsed.fiveHourReset})
                        </span>
                      </span>
                      <span className="inline-flex items-center gap-1.5">
                        <span className="text-slate-400">{hudLang === 'zh' ? '每周' : 'Weekly'}</span>
                        <span className="w-6 h-1.5 rounded-full bg-white/20 overflow-hidden inline-block">
                          <span ref={settingsBarWeeklyRef} className="block h-full rounded-full bg-sky-400" />
                        </span>
                        <span>
                          {activeSession.parsed.weeklyLimit} ({formatWeeklyResetLabel(activeSession.parsed.weeklyReset, hudLang)})
                        </span>
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Right Column: Simulated Gemini Host Screen */}
              <div className="lg:col-span-6 flex flex-col items-center gap-3">
                <div className="w-full max-w-md flex items-center justify-between px-1">
                  <span className="text-xs font-medium text-slate-600">
                    {isZh ? 'Gemini 宿主深浅色自适应测试' : 'Gemini Host Light / Dark Mode'}
                  </span>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div className="inline-flex items-center gap-1 p-0.5 bg-slate-200/80 rounded-lg text-[11px]">
                      <button
                        type="button"
                        onClick={() => setHudDockedEdge('LEFT')}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                          hudDockedEdge === 'LEFT'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {isZh ? '左贴边球' : 'Left Orb'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHudDockedEdge('NONE')}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                          hudDockedEdge === 'NONE'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {isZh ? '展开胶囊' : 'Capsule'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHudDockedEdge('RIGHT')}
                        className={`px-2 py-0.5 rounded-md font-medium transition-colors cursor-pointer ${
                          hudDockedEdge === 'RIGHT'
                            ? 'bg-slate-900 text-white'
                            : 'text-slate-600 hover:text-slate-900'
                        }`}
                      >
                        {isZh ? '右贴边球' : 'Right Orb'}
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => setSimDarkTheme((d) => !d)}
                      className="px-3 py-1 text-xs font-medium rounded-lg border border-slate-300 bg-white text-slate-800 hover:bg-slate-100 transition-colors cursor-pointer"
                    >
                      {simDarkTheme
                        ? isZh
                          ? '当前：深色宿主 (切换浅色)'
                          : 'Host: Dark (Switch to Light)'
                        : isZh
                        ? '当前：浅色宿主 (切换深色)'
                        : 'Host: Light (Switch to Dark)'}
                    </button>
                  </div>
                </div>

                <div
                  className={`w-full max-w-md border rounded-3xl overflow-hidden shadow-sm relative h-[520px] select-none flex flex-col transition-colors ${
                    simDarkTheme
                      ? 'bg-zinc-950 border-zinc-800 text-zinc-100'
                      : 'bg-[#F8FAFC] border-slate-300 text-slate-900'
                  }`}
                >
                  {/* Simulated Android Status Bar */}
                  <div
                    className={`px-6 py-2.5 flex items-center justify-between text-xs font-mono border-b ${
                      simDarkTheme
                        ? 'text-zinc-400 border-zinc-800/80 bg-zinc-950'
                        : 'text-slate-500 border-slate-200/80 bg-white'
                    }`}
                  >
                    <span>09:41</span>
                    <span>
                      {isGeminiForeground
                        ? `Gemini · ${activeSession.sessionTag}`
                        : isZh
                        ? 'Android 桌面 · Gemini 已后台休眠'
                        : 'Home · Gemini Sleeping (0 Threads)'}
                    </span>
                  </div>

                  {/* Subtle ambient Gemini mesh behind HUD so real-time MIUIX blur & opacity changes are clearly visible */}
                  <div className="pointer-events-none absolute inset-x-0 top-10 h-32 overflow-hidden">
                    <div
                      className={`absolute -top-6 left-10 w-44 h-28 rounded-full blur-xl ${
                        simDarkTheme
                          ? 'bg-gradient-to-r from-sky-500/35 via-indigo-500/30 to-teal-400/30'
                          : 'bg-gradient-to-r from-sky-400/40 via-indigo-400/30 to-teal-300/35'
                      }`}
                    />
                    <div
                      className={`absolute top-2 right-8 w-36 h-20 rounded-full blur-lg ${
                        simDarkTheme ? 'bg-violet-500/25' : 'bg-blue-400/30'
                      }`}
                    />
                  </div>

                  {/* Simulated Gemini Body */}
                  <div className="relative p-6 pt-16 space-y-4 flex-1 flex flex-col justify-between">
                    <div className="space-y-4">
                      {isGeminiForeground ? (
                        <div>
                          <div className="flex items-start justify-between gap-2">
                            <div className="text-base font-bold">
                              {isZh ? '你好，有什么可以帮你？' : 'Hello, how can I help today?'}
                            </div>
                            <button
                              type="button"
                              onClick={() => handleRefreshPageAndQuota('HOST_HEADER')}
                              disabled={isRefreshingHud}
                              title={
                                isZh
                                  ? '刷新宿主页面 (WebView.reload + 同源 fetch + gRPC 重放) 并重新获取额度'
                                  : 'Refresh host page (WebView.reload + in-page fetch + gRPC replay) & re-fetch quota'
                              }
                              className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-[11px] font-medium border transition-colors shrink-0 cursor-pointer ${
                                isRefreshingHud
                                  ? 'opacity-60 cursor-wait'
                                  : simDarkTheme
                                  ? 'border-zinc-700 bg-zinc-800/90 text-sky-300 hover:bg-zinc-700'
                                  : 'border-slate-200 bg-white text-sky-700 hover:bg-sky-50 shadow-2xs'
                              }`}
                            >
                              <RefreshCw className={`w-3 h-3 ${isRefreshingHud ? 'animate-spin' : ''}`} />
                              <span>{isZh ? '刷新页面' : 'Refresh Page'}</span>
                            </button>
                          </div>
                          <div
                            className={`mt-1 text-xs ${
                              simDarkTheme ? 'text-zinc-400' : 'text-slate-500'
                            }`}
                          >
                            {isZh
                              ? '仅在打开 Gemini、刷新页面或点击下方「发送提问」时触发刷新；切换左侧 Google 账号将实时拦截新会话请求头。'
                              : 'Lightweight quota refresh runs only on Gemini foreground open, page refresh, or query send below.'}
                          </div>
                        </div>
                      ) : (
                        <div className="py-12 text-center space-y-2">
                          <Moon className="w-7 h-7 mx-auto opacity-50" />
                          <div className="text-sm font-semibold">
                            {isZh
                              ? 'Gemini 已进入后台完全休眠态'
                              : 'Gemini Process in Zero-Background Sleep'}
                          </div>
                          <div
                            className={`text-xs max-w-xs mx-auto leading-relaxed ${
                              simDarkTheme ? 'text-zinc-400' : 'text-slate-500'
                            }`}
                          >
                            {isZh
                              ? 'QuotaHudView 已从窗口移除，ContentObserver 已注销，工作线程池已缩减至 0 线程。点击左侧「Gemini 前台运行中」重新唤醒。'
                              : 'QuotaHudView detached, ContentObserver unregistered, and worker pool spun down to 0 threads.'}
                          </div>
                        </div>
                      )}

                      {lastSyncNote && (
                        <div
                          className={`p-3 rounded-xl border text-xs leading-relaxed ${
                            simDarkTheme
                              ? 'bg-emerald-950/50 border-emerald-800/60 text-emerald-200'
                              : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          }`}
                        >
                          {lastSyncNote}
                        </div>
                      )}

                      {usageSheetOpen && isGeminiForeground && (
                        <div
                          className={`p-3.5 rounded-2xl border space-y-2 max-h-[340px] overflow-y-auto ${
                            simDarkTheme
                              ? 'bg-zinc-900 border-zinc-700 text-zinc-100'
                              : 'bg-white border-slate-200 text-slate-900 shadow-xs'
                          }`}
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-xs font-mono font-semibold text-blue-500 truncate">
                              com.example.bardquotahook.MainActivity
                            </span>
                            <button
                              type="button"
                              onClick={() => setUsageSheetOpen(false)}
                              className="text-xs text-slate-400 hover:text-slate-600 shrink-0 cursor-pointer"
                            >
                              {isZh ? '关闭' : 'Close'}
                            </button>
                          </div>
                          <div className="text-xs space-y-1">
                            <div className="font-mono text-[11px] opacity-75">
                              Session: {activeSession.sessionTag}
                            </div>
                            <div>
                              5h ({activeSession.parsed.source}):{' '}
                              <strong>{activeSession.parsed.fiveHourQuota}</strong> (
                              {activeSession.parsed.fiveHourReset})
                            </div>
                            <div>
                              {hudLang === 'zh' ? '每周' : 'Weekly'} ({activeSession.parsed.source}):{' '}
                              <strong>{activeSession.parsed.weeklyLimit}</strong> (
                              {formatWeeklyResetLabel(activeSession.parsed.weeklyReset, hudLang)})
                            </div>
                          </div>

                          {/* HUD Settings Section */}
                          <div
                            className={`pt-2 border-t space-y-2 ${
                              simDarkTheme ? 'border-zinc-700/70' : 'border-slate-200/80'
                            }`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[11px] font-semibold tracking-wide uppercase text-sky-500">
                                {isZh ? 'HUD 设置 · HUD Settings' : 'HUD Settings'}
                              </span>
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => setHudTheme('MIUIX')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                    hudTheme === 'MIUIX'
                                      ? 'bg-sky-600 text-white'
                                      : simDarkTheme
                                      ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  MIUIX
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setHudTheme('MD3')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                    hudTheme === 'MD3'
                                      ? 'bg-violet-600 text-white'
                                      : simDarkTheme
                                      ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  MD3
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setHudTheme('LIQUID_GLASS')}
                                  className={`px-1.5 py-0.5 rounded text-[10px] font-medium transition-colors cursor-pointer whitespace-nowrap ${
                                    hudTheme === 'LIQUID_GLASS'
                                      ? 'bg-cyan-600 text-white'
                                      : simDarkTheme
                                      ? 'bg-zinc-800 text-zinc-400 hover:text-zinc-200'
                                      : 'bg-slate-100 text-slate-600 hover:text-slate-900'
                                  }`}
                                >
                                  {isZh ? '液态玻璃' : 'Liquid Glass'}
                                </button>
                              </div>
                            </div>

                            <div className="space-y-1">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium">
                                  {hudTheme === 'LIQUID_GLASS'
                                    ? isZh
                                      ? 'HUD 不透明度 (Liquid Glass 折射)'
                                      : 'HUD Opacity (Liquid Glass Refraction)'
                                    : isZh
                                    ? 'HUD 不透明度 (MIUIX 模糊强度)'
                                    : 'HUD Opacity (MIUIX Blur Intensity)'}
                                </span>
                                <span className="font-mono text-[10px] text-sky-500 font-semibold">
                                  {hudOpacity}%
                                  {hudTheme === 'LIQUID_GLASS'
                                    ? ` · ${miuixBlurPx + 4}px`
                                    : hudTheme === 'MIUIX'
                                    ? ` · ${miuixBlurPx}px`
                                    : ''}
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <input
                                  type="range"
                                  min={20}
                                  max={100}
                                  step={1}
                                  value={hudOpacity}
                                  onChange={(e) => setHudOpacity(Number(e.target.value))}
                                  aria-label="HUD Opacity"
                                  className="w-full h-1.5 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none cursor-pointer accent-sky-500"
                                />
                                  {hudOpacity !== 85 && (
                                  <button
                                    type="button"
                                    onClick={() => setHudOpacity(85)}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border shrink-0 cursor-pointer ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '重置' : 'Reset'}
                                  </button>
                                )}
                              </div>
                            </div>

                            <div className="space-y-1 pt-2 border-t border-slate-200/60 dark:border-zinc-700/70">
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold inline-flex items-center gap-1.5">
                                  <TrendingUp
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      highUsageTrendEnabled ? 'text-rose-500' : 'opacity-50'
                                    }`}
                                  />
                                  <span>
                                    {isZh
                                      ? 'High Usage Trend 全局告警'
                                      : 'High Usage Trend Alerts'}
                                  </span>
                                </span>
                                <button
                                  type="button"
                                  role="switch"
                                  aria-checked={highUsageTrendEnabled}
                                  aria-label={
                                    isZh
                                      ? '全局开启或关闭 High Usage Trend 告警'
                                      : 'Enable or disable High Usage Trend alerts globally'
                                  }
                                  onClick={() => setHighUsageTrendEnabled((v) => !v)}
                                  className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[9.5px] border transition-colors cursor-pointer ${
                                    highUsageTrendEnabled
                                      ? 'bg-rose-600 border-rose-500 text-white'
                                      : 'bg-slate-200 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                                  }`}
                                >
                                  <span
                                    className={`inline-block w-1.5 h-1.5 rounded-full ${
                                      highUsageTrendEnabled ? 'bg-white' : 'bg-slate-400 dark:bg-zinc-500'
                                    }`}
                                  />
                                  <span>{highUsageTrendEnabled ? 'ENABLED' : 'DISABLED'}</span>
                                </button>
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '全局总开关 · 关闭后抑制趋势告警弹窗与提示音并保留配置 · 已保存至 localStorage'
                                  : 'Master switch · Suppresses trend alerts & chimes while keeping settings · Saved to localStorage'}
                              </div>
                            </div>

                            <div className={`space-y-1.5 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[10.5px]">
                                <span className="font-medium">
                                  {isZh ? '快速阈值预设 (Presets)' : 'Quick Threshold Presets'}
                                </span>
                                <span className="font-mono text-[9.5px] opacity-70">
                                  {activeTrendPresetId
                                    ? TREND_THRESHOLD_PRESETS.find((p) => p.id === activeTrendPresetId)?.labelEn
                                    : isZh
                                      ? '自定义 (Custom)'
                                      : 'Custom'}
                                </span>
                              </div>
                              <div className="grid grid-cols-3 gap-1.5">
                                {TREND_THRESHOLD_PRESETS.map((preset) => {
                                  const isActive = activeTrendPresetId === preset.id;
                                  return (
                                    <button
                                      key={preset.id}
                                      type="button"
                                      disabled={!highUsageTrendEnabled}
                                      onClick={() => handleApplyTrendPreset(preset)}
                                      aria-pressed={isActive}
                                      title={isZh ? preset.descZh : preset.descEn}
                                      className={`px-1.5 py-1 rounded border text-left transition-colors ${
                                        highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                      } ${
                                        isActive
                                          ? preset.id === 'aggressive'
                                            ? 'bg-rose-500/15 border-rose-500 text-rose-500 font-semibold'
                                            : preset.id === 'balanced'
                                              ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500 font-semibold'
                                              : 'bg-sky-500/15 border-sky-500 text-sky-500 font-semibold'
                                          : simDarkTheme
                                            ? 'border-zinc-700 bg-zinc-800/70 text-zinc-300 hover:bg-zinc-800'
                                            : 'border-slate-200 bg-slate-50 text-slate-700 hover:bg-slate-100'
                                      }`}
                                    >
                                      <div className="text-[10px] font-semibold leading-tight truncate">
                                        {preset.labelEn}
                                      </div>
                                      <div className="text-[9px] font-mono opacity-80 tabular-nums leading-tight mt-0.5">
                                        {preset.streakThreshold}x · +{preset.minDelta.toFixed(2)}
                                      </div>
                                    </button>
                                  );
                                })}
                              </div>
                            </div>

                            <div className={`space-y-1 pt-1 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium">
                                  {isZh
                                    ? '连续上升次数阈值 (Streak Count)'
                                    : 'Streak Count Threshold (Consecutive Increases)'}
                                </span>
                                <span className={`font-mono text-[10px] font-semibold ${highUsageTrendEnabled ? 'text-rose-500' : 'opacity-60'}`}>
                                  &gt;= {trendConsecutiveThreshold}x / 5m
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] font-mono opacity-60 shrink-0">{TREND_CONSECUTIVE_MIN}</span>
                                <input
                                  type="range"
                                  min={TREND_CONSECUTIVE_MIN}
                                  max={TREND_CONSECUTIVE_MAX}
                                  step={1}
                                  disabled={!highUsageTrendEnabled}
                                  value={trendConsecutiveThreshold}
                                  onChange={(e) =>
                                    setTrendConsecutiveThreshold(
                                      clampTrendConsecutiveThreshold(Number(e.target.value))
                                    )
                                  }
                                  aria-label="High Usage Trend Consecutive Increases Threshold"
                                  className={`w-full h-1.5 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none accent-rose-500 ${
                                    highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                  }`}
                                />
                                <span className="text-[9px] font-mono opacity-60 shrink-0">{TREND_CONSECUTIVE_MAX}</span>
                                {trendConsecutiveThreshold !== DEFAULT_TREND_CONSECUTIVE_THRESHOLD && (
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={() =>
                                      setTrendConsecutiveThreshold(DEFAULT_TREND_CONSECUTIVE_THRESHOLD)
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border shrink-0 ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '重置' : 'Reset'}
                                  </button>
                                )}
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '5 分钟滑动窗口连续上升触发阈值 · 已自动保存至 localStorage'
                                  : '5-min rolling window trigger streak · Saved to localStorage'}
                              </div>
                            </div>

                            <div className={`space-y-1 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium">
                                  {isZh
                                    ? '灵敏度阈值 · Sensitivity Threshold (最小增量)'
                                    : 'Sensitivity Threshold (Min Score Delta)'}
                                </span>
                                <span className={`font-mono text-[10px] font-semibold tabular-nums ${highUsageTrendEnabled ? 'text-rose-500' : 'opacity-60'}`}>
                                  &gt;= +{trendMinDelta.toFixed(2)} pts
                                </span>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] font-mono opacity-60 shrink-0">
                                  +{TREND_MIN_DELTA_MIN.toFixed(2)}
                                </span>
                                <input
                                  type="range"
                                  min={TREND_MIN_DELTA_MIN}
                                  max={TREND_MIN_DELTA_MAX}
                                  step={TREND_MIN_DELTA_STEP}
                                  disabled={!highUsageTrendEnabled}
                                  value={trendMinDelta}
                                  onChange={(e) =>
                                    setTrendMinDelta(clampTrendMinDelta(Number(e.target.value)))
                                  }
                                  aria-label="High Usage Trend Sensitivity Threshold (Min Energy Score Delta)"
                                  className={`w-full h-1.5 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none accent-rose-500 ${
                                    highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                  }`}
                                />
                                <span className="text-[9px] font-mono opacity-60 shrink-0">
                                  +{TREND_MIN_DELTA_MAX.toFixed(1)}
                                </span>
                                {trendMinDelta !== DEFAULT_TREND_MIN_DELTA && (
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={() => setTrendMinDelta(DEFAULT_TREND_MIN_DELTA)}
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border shrink-0 ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '重置' : 'Reset'}
                                  </button>
                                )}
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '过滤低于该差值的微小抖动，单步增量达标才计入连续上升 · 已保存至 localStorage'
                                  : 'Filters minor score noise below this delta before incrementing streak · Saved to localStorage'}
                              </div>
                            </div>

                            <div className={`space-y-1 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium">
                                  {isZh
                                    ? 'Trend 通知自动消失计时'
                                    : 'Trend Alert Auto-Dismiss Timer'}
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-mono text-[10px] font-semibold ${
                                      highUsageTrendEnabled && trendAutoDismissEnabled ? 'text-amber-500' : 'opacity-60'
                                    }`}
                                  >
                                    {trendAutoDismissEnabled
                                      ? `${trendAutoDismissSec}s`
                                      : isZh
                                        ? '已关闭'
                                        : 'OFF'}
                                  </span>
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={() => setTrendAutoDismissEnabled((v) => !v)}
                                    className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] border transition-colors ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      trendAutoDismissEnabled
                                        ? 'bg-amber-600 border-amber-500 text-white'
                                        : 'bg-slate-200 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                                    }`}
                                  >
                                    {trendAutoDismissEnabled ? 'AUTO' : 'OFF'}
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center gap-2">
                                <span className="text-[9px] font-mono opacity-60 shrink-0">
                                  {TREND_AUTO_DISMISS_MIN_SEC}s
                                </span>
                                <input
                                  type="range"
                                  min={TREND_AUTO_DISMISS_MIN_SEC}
                                  max={TREND_AUTO_DISMISS_MAX_SEC}
                                  step={1}
                                  disabled={!highUsageTrendEnabled || !trendAutoDismissEnabled}
                                  value={trendAutoDismissSec}
                                  onChange={(e) =>
                                    setTrendAutoDismissSec(
                                      clampTrendAutoDismissSec(Number(e.target.value))
                                    )
                                  }
                                  aria-label="High Usage Trend Auto-Dismiss Timer Seconds"
                                  className={`w-full h-1.5 bg-slate-200 dark:bg-zinc-700 rounded-lg appearance-none accent-amber-500 ${
                                    highUsageTrendEnabled && trendAutoDismissEnabled
                                      ? 'cursor-pointer'
                                      : 'opacity-45 cursor-not-allowed'
                                  }`}
                                />
                                <span className="text-[9px] font-mono opacity-60 shrink-0">
                                  {TREND_AUTO_DISMISS_MAX_SEC}s
                                </span>
                                {trendAutoDismissSec !== DEFAULT_TREND_AUTO_DISMISS_SEC && (
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={() =>
                                      setTrendAutoDismissSec(DEFAULT_TREND_AUTO_DISMISS_SEC)
                                    }
                                    className={`px-1.5 py-0.5 rounded text-[9px] font-mono border shrink-0 ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '重置' : 'Reset'}
                                  </button>
                                )}
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '触发后超时自动从控制台移除 · 已保存至 localStorage'
                                  : 'Auto-removes console alert after timeout · Saved to localStorage'}
                              </div>
                            </div>

                            <div className={`space-y-1.5 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium inline-flex items-center gap-1">
                                  <Clock className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                                  <span>
                                    {isZh
                                      ? '通知冷却延迟 · Notification Delay'
                                      : 'Notification Delay (Cooldown)'}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <span
                                    className={`font-mono text-[10px] font-semibold tabular-nums ${
                                      highUsageTrendEnabled && trendNotificationDelaySec > 0
                                        ? 'text-indigo-500'
                                        : 'opacity-60'
                                    }`}
                                  >
                                    {formatTrendCooldownLabel(trendNotificationDelaySec)}
                                  </span>
                                  {trendNotificationDelaySec !== DEFAULT_TREND_NOTIFICATION_DELAY_SEC && (
                                    <button
                                      type="button"
                                      disabled={!highUsageTrendEnabled}
                                      onClick={() =>
                                        setTrendNotificationDelaySec(DEFAULT_TREND_NOTIFICATION_DELAY_SEC)
                                      }
                                      className={`px-1.5 py-0.5 rounded text-[9px] font-mono border shrink-0 ${
                                        highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                      } ${
                                        simDarkTheme
                                          ? 'border-zinc-700 bg-zinc-800 text-zinc-300 hover:bg-zinc-700'
                                          : 'border-slate-200 bg-slate-100 text-slate-600 hover:bg-slate-200'
                                      }`}
                                    >
                                      {isZh ? '重置' : 'Reset'}
                                    </button>
                                  )}
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="trend-notification-delay-select"
                                  className="text-[10px] font-mono opacity-80 shrink-0"
                                >
                                  {isZh ? '同一趋势冷却时长' : 'Cooldown Period'}
                                </label>
                                <select
                                  id="trend-notification-delay-select"
                                  disabled={!highUsageTrendEnabled}
                                  value={trendNotificationDelaySec}
                                  onChange={(e) =>
                                    setTrendNotificationDelaySec(
                                      clampTrendNotificationDelaySec(Number(e.target.value))
                                    )
                                  }
                                  aria-label={
                                    isZh
                                      ? 'High Usage Trend 通知冷却延迟'
                                      : 'High Usage Trend Notification Delay Cooldown'
                                  }
                                  className={`flex-1 max-w-[210px] rounded border px-2 py-1 text-[10px] font-mono focus:outline-none ${
                                    highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                  } ${
                                    simDarkTheme
                                      ? 'border-zinc-700 bg-zinc-900/90 text-zinc-100 focus:border-indigo-500'
                                      : 'border-slate-200 bg-white text-slate-800 focus:border-indigo-500'
                                  }`}
                                >
                                  {TREND_NOTIFICATION_DELAY_OPTIONS.map((opt) => (
                                    <option key={opt.sec} value={opt.sec}>
                                      {isZh ? opt.labelZh : opt.labelEn}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '防止同一连升趋势在冷却窗口内重复触发告警/提示音/邮件 · 已保存至 localStorage'
                                  : 'Prevents duplicate alerts, chimes & emails for the same streak within cooldown · Saved to localStorage'}
                              </div>
                            </div>

                            <div className={`space-y-1.5 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium inline-flex items-center gap-1">
                                  {trendSoundEnabled && highUsageTrendEnabled ? (
                                    <Volume2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                                  ) : (
                                    <VolumeX className="w-3.5 h-3.5 opacity-60 shrink-0" />
                                  )}
                                  <span>
                                    {isZh
                                      ? 'Trend 告警提示音 (Web Audio)'
                                      : 'Trend Alert Sound (Web Audio)'}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={() => playHighUsageTrendChime(true)}
                                    className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] border transition-colors ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '试听' : 'Test'}
                                  </button>
                                  <button
                                    type="button"
                                    role="switch"
                                    disabled={!highUsageTrendEnabled}
                                    aria-checked={trendSoundEnabled}
                                    aria-label={isZh ? '开启或关闭 High Usage Trend 提示音' : 'Toggle High Usage Trend Notification Sound'}
                                    onClick={handleToggleTrendSound}
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[9.5px] border transition-colors ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      trendSoundEnabled
                                        ? 'bg-emerald-600 border-emerald-500 text-white'
                                        : 'bg-slate-200 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block w-1.5 h-1.5 rounded-full ${
                                        trendSoundEnabled ? 'bg-white' : 'bg-slate-400 dark:bg-zinc-500'
                                      }`}
                                    />
                                    <span>{trendSoundEnabled ? 'ON' : 'MUTED'}</span>
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center justify-between gap-2">
                                <label
                                  htmlFor="trend-notification-sound-select"
                                  className="text-[10px] font-mono opacity-80 shrink-0"
                                >
                                  {isZh ? 'Notification Sound (音色)' : 'Notification Sound'}
                                </label>
                                <select
                                  id="trend-notification-sound-select"
                                  disabled={!highUsageTrendEnabled}
                                  value={trendSoundTone}
                                  onChange={(e) => {
                                    const val = e.target.value;
                                    if (!isTrendSoundTone(val)) return;
                                    setTrendSoundTone(val);
                                    if (trendSoundEnabledRef.current && highUsageTrendEnabledRef.current) {
                                      playHighUsageTrendChime(true, val);
                                    }
                                  }}
                                  aria-label={isZh ? '选择 High Usage Trend 提示音音色' : 'Select High Usage Trend Notification Sound'}
                                  className={`flex-1 max-w-[210px] rounded border px-2 py-1 text-[10px] font-mono focus:outline-none ${
                                    highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                  } ${
                                    simDarkTheme
                                      ? 'border-zinc-700 bg-zinc-900/90 text-zinc-100 focus:border-emerald-500'
                                      : 'border-slate-200 bg-white text-slate-800 focus:border-emerald-500'
                                  }`}
                                >
                                  {TREND_SOUND_TONE_OPTIONS.map((tone) => (
                                    <option key={tone.id} value={tone.id}>
                                      {isZh ? tone.labelZh : tone.labelEn}
                                    </option>
                                  ))}
                                </select>
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {(() => {
                                  const activeTone =
                                    TREND_SOUND_TONE_OPTIONS.find((t) => t.id === trendSoundTone) ??
                                    TREND_SOUND_TONE_OPTIONS[0];
                                  return isZh
                                    ? `${activeTone.descZh} · 选择后自动试听并保存至 localStorage`
                                    : `${activeTone.descEn} · Previews on change & saved to localStorage`;
                                })()}
                              </div>
                            </div>

                            <div className={`space-y-1.5 pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 transition-opacity ${highUsageTrendEnabled ? '' : 'opacity-50'}`}>
                              <div className="flex items-center justify-between gap-2 text-[11px]">
                                <span className="font-medium inline-flex items-center gap-1">
                                  <Mail
                                    className={`w-3.5 h-3.5 shrink-0 ${
                                      trendEmailEnabled && highUsageTrendEnabled ? 'text-sky-500' : 'opacity-60'
                                    }`}
                                  />
                                  <span>
                                    {isZh
                                      ? '邮件摘要通知 · Email Notifications'
                                      : 'Email Notifications (Summary Reports)'}
                                  </span>
                                </span>
                                <div className="flex items-center gap-1.5">
                                  <button
                                    type="button"
                                    disabled={!highUsageTrendEnabled}
                                    onClick={handleSendTestTrendEmailSummary}
                                    className={`px-1.5 py-0.5 rounded font-mono text-[9.5px] border transition-colors ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      simDarkTheme
                                        ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                                        : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                                    }`}
                                  >
                                    {isZh ? '生成测试' : 'Test Report'}
                                  </button>
                                  <button
                                    type="button"
                                    role="switch"
                                    disabled={!highUsageTrendEnabled}
                                    aria-checked={trendEmailEnabled}
                                    aria-label={
                                      isZh
                                        ? '开启或关闭 High Usage Trend 邮件摘要通知'
                                        : 'Toggle High Usage Trend Email Notifications'
                                    }
                                    onClick={() => setTrendEmailEnabled((v) => !v)}
                                    className={`inline-flex items-center gap-1.5 px-2 py-0.5 rounded font-mono text-[9.5px] border transition-colors ${
                                      highUsageTrendEnabled ? 'cursor-pointer' : 'cursor-not-allowed'
                                    } ${
                                      trendEmailEnabled
                                        ? 'bg-sky-600 border-sky-500 text-white'
                                        : 'bg-slate-200 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                                    }`}
                                  >
                                    <span
                                      className={`inline-block w-1.5 h-1.5 rounded-full ${
                                        trendEmailEnabled ? 'bg-white' : 'bg-slate-400 dark:bg-zinc-500'
                                      }`}
                                    />
                                    <span>{trendEmailEnabled ? 'ON' : 'OFF'}</span>
                                  </button>
                                </div>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <input
                                  type="email"
                                  disabled={!highUsageTrendEnabled}
                                  value={trendEmailRecipient}
                                  onChange={(e) => setTrendEmailRecipient(e.target.value)}
                                  placeholder="alerts@example.com"
                                  aria-label={
                                    isZh
                                      ? '接收趋势摘要报告的邮箱地址'
                                      : 'Recipient email address for High Usage Trend summary reports'
                                  }
                                  className={`w-full rounded border px-2 py-1 text-[10px] font-mono focus:outline-none ${
                                    highUsageTrendEnabled ? '' : 'cursor-not-allowed'
                                  } ${
                                    simDarkTheme
                                      ? 'border-zinc-700 bg-zinc-900/90 text-zinc-100 placeholder:text-zinc-500 focus:border-sky-500'
                                      : 'border-slate-200 bg-white text-slate-800 placeholder:text-slate-400 focus:border-sky-500'
                                  }`}
                                />
                              </div>
                              <div className="text-[9.5px] opacity-65 font-mono">
                                {isZh
                                  ? '当连升次数超越阈值时自动生成邮件摘要（支持复制与 mailto 打开）· 已保存至 localStorage'
                                  : 'Generates summary email report when streak exceeds threshold (with mailto & copy) · Saved to localStorage'}
                              </div>
                            </div>

                            <div className="pt-1.5 border-t border-slate-200/50 dark:border-zinc-700/60 flex items-center justify-between gap-2">
                              <span className="text-[10px] font-mono opacity-75">
                                {isZh
                                  ? '导出阈值、灵敏度与自动消失 JSON 配置'
                                  : 'Export threshold, sensitivity & auto-dismiss JSON'}
                              </span>
                              <button
                                type="button"
                                onClick={handleCopyTrendConfiguration}
                                aria-label={
                                  isZh
                                    ? '复制 High Usage Trend JSON 配置'
                                    : 'Copy High Usage Trend Configuration JSON'
                                }
                                title={
                                  isZh
                                    ? '将当前 High Usage Trend 配置导出为 JSON 并复制到剪贴板'
                                    : 'Copy current High Usage Trend settings as a JSON snippet'
                                }
                                className={`inline-flex items-center gap-1.5 px-2 py-1 rounded font-mono text-[10px] border transition-colors shrink-0 cursor-pointer ${
                                  trendConfigCopied
                                    ? 'bg-emerald-600 border-emerald-500 text-white'
                                    : simDarkTheme
                                      ? 'border-zinc-700 bg-zinc-800 text-zinc-200 hover:bg-zinc-700'
                                      : 'border-slate-200 bg-slate-100 text-slate-700 hover:bg-slate-200'
                                }`}
                              >
                                {trendConfigCopied ? (
                                  <Check className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Copy className="w-3 h-3 shrink-0" />
                                )}
                                <span>
                                  {trendConfigCopied
                                    ? isZh
                                      ? '已复制 JSON'
                                      : 'Copied JSON'
                                    : isZh
                                      ? '复制配置'
                                      : 'Copy Configuration'}
                                </span>
                              </button>
                            </div>
                          </div>

                          <div className="pt-1.5 border-t border-slate-200/60 dark:border-zinc-700/70 space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-[11px]">
                              <span className="font-medium">
                                {isZh ? '显示 Energy Impact 统计' : 'Show Energy Impact Stats'}
                              </span>
                              <button
                                type="button"
                                onClick={() => setShowEnergyImpactStats((v) => !v)}
                                className={`px-2 py-0.5 rounded font-mono text-[10px] border transition-colors cursor-pointer ${
                                  showEnergyImpactStats
                                    ? 'bg-teal-600 border-teal-500 text-white'
                                    : 'bg-slate-200 dark:bg-zinc-800 border-slate-300 dark:border-zinc-700 text-slate-600 dark:text-zinc-300'
                                }`}
                              >
                                {showEnergyImpactStats ? 'ON' : 'OFF'}
                              </button>
                            </div>

                            {showEnergyImpactStats && (
                              <div className="p-2 rounded-lg bg-teal-950/80 border border-teal-800/70 text-teal-200 text-[10px] font-mono leading-snug">
                                Energy Impact: {energyImpactRating} | CPU={energyCpuMs.toFixed(1)}ms | FG={fgDispatchCount} | BG={bgWakeupCount} | Est=~{estimatedEnergyMah.toFixed(4)}mAh
                              </div>
                            )}

                            <div className="grid grid-cols-1 gap-1.5">
                              <button
                                type="button"
                                onClick={() => handleRefreshPageAndQuota('HUD_SETTINGS')}
                                disabled={isRefreshingHud}
                                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  isRefreshingHud
                                    ? 'bg-sky-700/70 text-sky-100 cursor-wait'
                                    : 'bg-sky-600 hover:bg-sky-700 text-white'
                                }`}
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingHud ? 'animate-spin' : ''}`} />
                                <span>
                                  {isZh ? '刷新页面并获取额度' : 'Refresh Page & Quota'}
                                </span>
                              </button>

                              <button
                                type="button"
                                onClick={handleForceFullProtocolScanFromSettings}
                                disabled={isRefreshingHud}
                                className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                  isRefreshingHud
                                    ? 'bg-cyan-700/70 text-cyan-100 cursor-wait'
                                    : 'bg-cyan-600 hover:bg-cyan-700 text-white'
                                }`}
                              >
                                <RefreshCw className={`w-3.5 h-3.5 ${isRefreshingHud ? 'animate-spin' : ''}`} />
                                <span>
                                  {isZh ? '强制全量协议扫描' : 'Force Full-Protocol Scan'}
                                </span>
                              </button>
                            </div>

                            {lastDiagTraceSummary && (
                              <pre
                                className={`p-2 rounded-lg text-[10px] leading-snug font-mono whitespace-pre-wrap break-all border ${
                                  simDarkTheme
                                    ? 'bg-zinc-950 border-zinc-800 text-cyan-300'
                                    : 'bg-slate-900 border-slate-800 text-cyan-300'
                                }`}
                              >
                                {lastDiagTraceSummary}
                              </pre>
                            )}
                          </div>
                        </div>
                      )}
                    </div>

                    {/* Simulated Gemini Prompt Bar to trigger QUERY_SENT */}
                    {isGeminiForeground && (
                      <div
                        className={`p-2 rounded-2xl border flex items-center justify-between gap-2 ${
                          simDarkTheme
                            ? 'bg-zinc-900 border-zinc-800'
                            : 'bg-white border-slate-200 shadow-xs'
                        }`}
                      >
                        <span
                          className={`px-2.5 text-xs truncate ${
                            simDarkTheme ? 'text-zinc-400' : 'text-slate-500'
                          }`}
                        >
                          {isZh
                            ? '模拟发送一条 Gemini 提问以触发按需刷新...'
                            : 'Simulate sending a Gemini query...'}
                        </span>
                        <button
                          type="button"
                          onClick={handleSimulateQuerySend}
                          className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold bg-blue-600 text-white hover:bg-blue-700 transition-colors shrink-0 cursor-pointer"
                        >
                          <Send className="w-3.5 h-3.5" />
                          <span>{isZh ? '发送提问' : 'Send Query'}</span>
                        </button>
                      </div>
                    )}
                  </div>

                  {/* Edge-dock snap preview strips on left / right bezels while dragging */}
                  {isGeminiForeground && hudDragEdgePreview === 'LEFT' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute left-0 top-14 w-1.5 h-16 rounded-r-full bg-sky-400/90 shadow-[0_0_12px_rgba(56,189,248,0.85)] animate-pulse z-20"
                    />
                  )}
                  {isGeminiForeground && hudDragEdgePreview === 'RIGHT' && (
                    <div
                      aria-hidden="true"
                      className="pointer-events-none absolute right-0 top-14 w-1.5 h-16 rounded-l-full bg-sky-400/90 shadow-[0_0_12px_rgba(56,189,248,0.85)] animate-pulse z-20"
                    />
                  )}

                  {/* EXACT SINGLE-LINE CAPSULE / EDGE-DOCKED FLOATING ORB HUD (`QuotaHudView.kt` Spec — Foreground Only) */}
                  {isGeminiForeground && (
                    <div
                      ref={hudCapsuleRef}
                      onPointerDown={onHudPointerDown}
                      onPointerMove={onHudPointerMove}
                      onPointerUp={onHudPointerUp}
                      onPointerCancel={onHudPointerUp}
                      title={
                        hudDockedEdge !== 'NONE'
                          ? isZh
                            ? '点击悬浮球展开胶囊，或拖拽至左右边缘贴边切换'
                            : 'Tap floating orb to expand capsule, or drag to left/right edge'
                          : isZh
                          ? '轻点胶囊触发波纹并手动刷新，或拖拽至左右边缘贴边收起'
                          : 'Tap capsule for ripple & manual refresh, or drag to left/right edge'
                      }
                      className={`absolute top-12 left-0 border text-[11px] leading-none whitespace-nowrap cursor-grab active:cursor-grabbing touch-none will-change-transform transition-colors ${
                        hudDockedEdge !== 'NONE'
                          ? `w-11 h-11 p-0.5 flex items-center justify-center ${
                              hudDockedEdge === 'LEFT'
                                ? 'rounded-r-full rounded-l-xl border-l-2 border-l-sky-400/80'
                                : 'rounded-l-full rounded-r-xl border-r-2 border-r-sky-400/80'
                            }`
                          : `max-w-[96%] inline-flex flex-col items-stretch rounded-full ${
                              isStaleOffline ? 'px-3 py-1.5' : 'px-2.5 py-1.5'
                            }`
                      } ${capsuleContainerClass}`}
                    >
                      {/* Specular top rim sheen for Liquid Glass mode */}
                      {hudTheme === 'LIQUID_GLASS' && (
                        <span
                          aria-hidden="true"
                          className={`pointer-events-none absolute inset-x-3 top-0.5 h-1/2 rounded-full bg-gradient-to-b ${
                            simDarkTheme
                              ? 'from-white/25 via-cyan-200/10 to-transparent'
                              : 'from-white/75 via-white/25 to-transparent'
                          }`}
                        />
                      )}
                      {/* Clipped radial tap ripple layer */}
                      <span
                        aria-hidden="true"
                        className="pointer-events-none absolute inset-0 rounded-full overflow-hidden"
                      >
                        {hudTapRipple && (
                          <span
                            key={hudTapRipple.id}
                            ref={hudRippleRef}
                            className={`absolute rounded-full pointer-events-none animate-hud-tap-ripple ${
                              hudTheme === 'MD3'
                                ? simDarkTheme
                                  ? 'bg-violet-300/40'
                                  : 'bg-violet-600/25'
                                : hudTheme === 'LIQUID_GLASS'
                                ? simDarkTheme
                                  ? 'bg-cyan-300/45'
                                  : 'bg-cyan-500/30'
                                : simDarkTheme
                                ? 'bg-sky-300/40'
                                : 'bg-sky-500/30'
                            }`}
                          />
                        )}
                      </span>

                      {hudDockedEdge !== 'NONE' ? (() => {
                        const pct5 = isSessionDeepCleaned ? 0 : activeSession.parsed.fiveHourPct;
                        const pctWk = isSessionDeepCleaned ? 0 : activeSession.parsed.weeklyPct;
                        const rOuter = 16;
                        const cOuter = 2 * Math.PI * rOuter;
                        const rInner = 12;
                        const cInner = 2 * Math.PI * rInner;
                        const ringStrokeClass = isStaleOffline
                          ? 'stroke-slate-400'
                          : pct5 >= 90
                          ? simDarkTheme
                            ? 'stroke-red-400'
                            : 'stroke-red-500'
                          : pct5 >= 75
                          ? simDarkTheme
                            ? 'stroke-amber-400'
                            : 'stroke-amber-500'
                          : hudTheme === 'MD3'
                          ? simDarkTheme
                            ? 'stroke-violet-300'
                            : 'stroke-violet-600'
                          : hudTheme === 'LIQUID_GLASS'
                          ? simDarkTheme
                            ? 'stroke-cyan-300'
                            : 'stroke-cyan-600'
                          : simDarkTheme
                          ? 'stroke-sky-400'
                          : 'stroke-blue-500';
                        const trackStrokeClass =
                          hudTheme === 'LIQUID_GLASS'
                            ? simDarkTheme
                              ? 'stroke-white/25'
                              : 'stroke-cyan-950/15'
                            : hudTheme === 'MIUIX'
                            ? simDarkTheme
                              ? 'stroke-white/15'
                              : 'stroke-slate-900/12'
                            : simDarkTheme
                            ? 'stroke-[#4A4458]'
                            : 'stroke-[#E8DEF8]';
                        return (
                          <div className="relative w-9 h-9 flex items-center justify-center">
                            <svg viewBox="0 0 38 38" className="w-9 h-9 -rotate-90">
                              <circle
                                cx="19"
                                cy="19"
                                r={rOuter}
                                fill="none"
                                strokeWidth="3"
                                className={trackStrokeClass}
                              />
                              {pct5 > 0 && (
                                <circle
                                  cx="19"
                                  cy="19"
                                  r={rOuter}
                                  fill="none"
                                  strokeWidth="3"
                                  strokeLinecap="round"
                                  strokeDasharray={cOuter}
                                  strokeDashoffset={cOuter * (1 - pct5 / 100)}
                                  className={ringStrokeClass}
                                />
                              )}
                              {pctWk > 0 && (
                                <circle
                                  cx="19"
                                  cy="19"
                                  r={rInner}
                                  fill="none"
                                  strokeWidth="1.5"
                                  strokeLinecap="round"
                                  strokeDasharray={cInner}
                                  strokeDashoffset={cInner * (1 - pctWk / 100)}
                                  className="stroke-teal-400/70"
                                />
                              )}
                            </svg>
                            <span className="absolute inset-0 flex items-center justify-center text-[9.5px] font-bold tabular-nums leading-none">
                              {isSessionDeepCleaned ? '--' : activeSession.parsed.fiveHourQuota}
                            </span>
                            {isStaleOffline && (
                              <span
                                className={`absolute top-0 ${
                                  hudDockedEdge === 'LEFT' ? 'right-0' : 'left-0'
                                } w-2 h-2 rounded-full bg-orange-400 animate-pulse`}
                              />
                            )}
                          </div>
                        );
                      })() : (
                      <>
                      <div className="inline-flex items-center">
                        {isStaleOffline && (
                          <span
                            title={hudLang === 'zh' ? '当前数据为离线缓存状态' : 'Cached offline state'}
                            aria-label={hudLang === 'zh' ? '离线缓存状态' : 'Offline cached'}
                            className="relative flex items-center justify-center w-2 h-2 mr-1.5 shrink-0"
                          >
                            <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-orange-400 opacity-75" />
                            <span
                              className={`relative inline-flex rounded-full w-1.5 h-1.5 animate-pulse ${
                                simDarkTheme
                                  ? 'bg-orange-400 shadow-[0_0_6px_rgba(251,146,60,0.85)]'
                                  : 'bg-orange-500 shadow-[0_0_5px_rgba(249,115,22,0.7)]'
                              }`}
                            />
                          </span>
                        )}
                        <span className={`font-semibold ${capsuleLabelClass}`}>5h</span>
                        <span
                          className={`relative mx-1.5 rounded-full overflow-hidden shrink-0 transition-all duration-200 ${capsuleTrackClass} ${
                            isHighLoadQuota ? 'w-7 h-[13px]' : 'w-6 h-[5px]'
                          }`}
                        >
                          <span
                            ref={bar5hRef}
                            className={`block h-full rounded-full transition-all duration-300 ${pickBarColorClass(
                              activeSession.parsed.fiveHourPct
                            )}`}
                          />
                          {isHighLoadQuota && (
                            <span
                              className={`pointer-events-none absolute inset-0 flex items-center justify-center text-[8px] font-bold leading-none tabular-nums ${
                                activeSession.parsed.fiveHourPct >= 55 || simDarkTheme
                                  ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
                                  : 'text-slate-900/85'
                              }`}
                            >
                              {activeSession.parsed.fiveHourPct}%
                            </span>
                          )}
                        </span>
                        <span className="font-medium tabular-nums">
                          {isSessionDeepCleaned
                            ? '-- (--)'
                            : `${activeSession.parsed.fiveHourQuota} (${activeSession.parsed.fiveHourReset})`}
                        </span>

                        <span
                          className={`w-px h-3 mx-2 shrink-0 ${
                            simDarkTheme ? 'bg-white/15' : 'bg-slate-900/12'
                          }`}
                        />

                        <span className={`font-semibold ${capsuleLabelClass}`}>
                          {hudLang === 'zh' ? '每周' : 'Weekly'}
                        </span>
                        <span
                          className={`relative mx-1.5 rounded-full overflow-hidden shrink-0 transition-all duration-200 ${capsuleTrackClass} ${
                            isHighLoadQuota ? 'w-7 h-[13px]' : 'w-6 h-[5px]'
                          }`}
                        >
                          <span
                            ref={barWeeklyRef}
                            className={`block h-full rounded-full transition-all duration-300 ${pickBarColorClass(
                              activeSession.parsed.weeklyPct
                            )}`}
                          />
                          {isHighLoadQuota && (
                            <span
                              className={`pointer-events-none absolute inset-0 flex items-center justify-center text-[8px] font-bold leading-none tabular-nums ${
                                activeSession.parsed.weeklyPct >= 55 || simDarkTheme
                                  ? 'text-white drop-shadow-[0_1px_1px_rgba(0,0,0,0.65)]'
                                  : 'text-slate-900/85'
                              }`}
                            >
                              {activeSession.parsed.weeklyPct}%
                            </span>
                          )}
                        </span>
                        <span className="font-medium tabular-nums">
                          {isSessionDeepCleaned
                            ? '-- (--)'
                            : `${activeSession.parsed.weeklyLimit} (${formatWeeklyResetLabel(activeSession.parsed.weeklyReset, hudLang)})`}
                        </span>

                        {isStaleOffline && (
                          <span
                            className={`ml-1.5 px-1.5 py-0.5 rounded text-[9px] font-semibold border shrink-0 ${
                              simDarkTheme
                                ? 'bg-slate-500/15 text-slate-400 border-slate-500/35'
                                : 'bg-slate-500/10 text-slate-500 border-slate-400/40'
                            }`}
                          >
                            {hudLang === 'zh' ? '离线' : 'Offline'}
                          </span>
                        )}

                        <span
                          className={`w-px h-3 ml-2 mr-1 shrink-0 ${
                            simDarkTheme ? 'bg-white/15' : 'bg-slate-900/12'
                          }`}
                        />

                        <button
                          type="button"
                          data-hud-action="true"
                          onClick={triggerSimulatedRefresh}
                          title={isZh ? '手动刷新当前前台额度' : 'Refresh foreground quota'}
                          className={`w-5 h-5 inline-flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${capsuleIconClass}`}
                        >
                          <RefreshCw
                            className={`w-3 h-3 ${isRefreshingHud ? 'animate-spin' : ''}`}
                          />
                        </button>

                        <button
                          type="button"
                          data-hud-action="true"
                          onClick={triggerOpenUsageWebpage}
                          title={isZh ? '打开模块设置' : 'Open Module Settings'}
                          className={`w-5 h-5 ml-0.5 inline-flex items-center justify-center rounded-full transition-colors shrink-0 cursor-pointer ${capsuleIconClass}`}
                        >
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      </div>

                      {isStaleOffline && (() => {
                        const cachedAt =
                          cachedSnapshotsRef.current[activeSession.sessionTag]?.cachedAtStr ||
                          lastCachedTimestamp ||
                          '';
                        if (!cachedAt) return null;
                        return (
                          <div
                            title={`Last Cached: ${cachedAt}`}
                            className={`mt-1 pt-0.5 border-t flex items-center gap-1 pl-3.5 text-[9px] leading-tight font-mono tabular-nums ${
                              simDarkTheme
                                ? 'border-white/10 text-slate-400/90'
                                : 'border-slate-900/10 text-slate-500/95'
                            }`}
                          >
                            <span className="w-1 h-1 rounded-full bg-orange-400/80 shrink-0" />
                            <span>
                              {hudLang === 'zh' ? '最近缓存' : 'Last Cached'}: {cachedAt.slice(0, 19)}
                            </span>
                          </div>
                        );
                      })()}
                      </>
                      )}
                    </div>
                  )}
              </div>
            </div>

            {/* Developer Console (Collapsible Hook Event Stream with Timestamps) */}
            <div className="mt-8 bg-slate-900 border border-slate-800 rounded-2xl overflow-hidden shadow-sm">
              <button
                type="button"
                onClick={() => setDevConsoleOpen((open) => !open)}
                className="w-full px-5 py-3.5 flex items-center justify-between text-left bg-slate-900/90 hover:bg-slate-800/80 transition-colors border-b border-slate-800 cursor-pointer"
              >
                <div className="flex items-center gap-2.5">
                  <div className="w-6 h-6 rounded-md bg-emerald-500/10 border border-emerald-500/20 flex items-center justify-center text-emerald-400">
                    <Terminal className="w-3.5 h-3.5" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-100 flex items-center gap-2">
                      <span>{isZh ? '开发者控制台 · 模拟事件流' : 'Developer Console · Simulated Event Stream'}</span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30">
                        {devLogs.length} {isZh ? '条事件' : 'events'}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-orange-500/15 text-orange-300 border border-orange-500/30">
                        {isZh ? `归零防护: ${zeroGuardCount} 次` : `Zero-Guard: ${zeroGuardCount}`}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-red-500/15 text-red-300 border border-red-500/30">
                        {isZh ? `链路异常: ${linkAnomalyCount} 次` : `Link Anomaly: ${linkAnomalyCount}`}
                      </span>
                      <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-teal-500/15 text-teal-300 border border-teal-500/30">
                        {isZh ? `后台唤醒: ${bgWakeupCount} 次` : `BG Wakeups: ${bgWakeupCount}`}
                      </span>
                      {highUsageTrendEnabled && highUsageTrendAlert && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-semibold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-300 border border-rose-500/50 animate-pulse">
                          <TrendingUp className="w-3 h-3" />
                          <span>
                            High Usage Trend ({highUsageTrendAlert.consecutiveIncreases}x / 5m)
                          </span>
                        </span>
                      )}
                    </span>
                    <span className="text-[11px] text-slate-400 block mt-0.5">
                      {isZh
                        ? '记录出站头拦截、归零防护已触发（含缓存时间戳与恢复值）、QuotaHealthMonitor 链路异常（含深层清理记录）与毫秒时间戳'
                        : 'Logs APP_OPEN, QUERY_SENT, ZERO_GUARD_TRIGGERED, QuotaHealthMonitor LINK_ANOMALY (deep cleanup), and ProtoBuf scans'}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 text-slate-400">
                  <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                    {devConsoleOpen
                      ? isZh ? '点击收起' : 'Click to collapse'
                      : isZh ? '展开日志控制台' : 'Expand event console'}
                  </span>
                  {devConsoleOpen ? (
                    <ChevronDown className="w-4 h-4 text-slate-300" />
                  ) : (
                    <ChevronRight className="w-4 h-4 text-slate-300" />
                  )}
                </div>
              </button>

              {devConsoleOpen && (
                <div className="p-4 space-y-3">
                  {/* Developer Console Automated High Usage Trend Notification & Recent Trigger History */}
                  {((highUsageTrendEnabled && highUsageTrendAlert) ||
                    highUsageTrendOccurrences.length > 0 ||
                    trendEmailReports.length > 0) && (
                    <div
                      role="alert"
                      className={`rounded-xl border px-3.5 py-2.5 space-y-2.5 shadow-sm ${
                        highUsageTrendEnabled && highUsageTrendAlert
                          ? 'border-rose-500/55 bg-gradient-to-r from-rose-950/75 via-red-950/60 to-amber-950/50'
                          : 'border-rose-500/30 bg-slate-950/85'
                      }`}
                    >
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <div className="flex items-start gap-2.5 min-w-0">
                          <div
                            className={`w-7 h-7 rounded-lg border flex items-center justify-center shrink-0 mt-0.5 ${
                              highUsageTrendEnabled && highUsageTrendAlert
                                ? 'bg-rose-500/20 border-rose-500/40 text-rose-300'
                                : 'bg-rose-500/10 border-rose-500/25 text-rose-300/80'
                            }`}
                          >
                            <TrendingUp className="w-4 h-4" />
                          </div>
                          <div className="space-y-0.5 font-mono min-w-0">
                            <div className="text-xs font-bold text-rose-200 flex flex-wrap items-center gap-2">
                              <span>
                                {!highUsageTrendEnabled
                                  ? isZh
                                    ? 'High Usage Trend · 已全局关闭（历史记录）'
                                    : 'High Usage Trend · Disabled (Historical Record)'
                                  : highUsageTrendAlert
                                    ? 'High Usage Trend'
                                    : isZh
                                      ? 'High Usage Trend · 近期触发历史'
                                      : 'High Usage Trend · Recent Alert History'}
                              </span>
                              {highUsageTrendEnabled && highUsageTrendAlert ? (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-rose-500/20 text-rose-200 border border-rose-400/40">
                                  {isZh
                                    ? `5分钟窗口连续上升 ${highUsageTrendAlert.consecutiveIncreases} 次`
                                    : `${highUsageTrendAlert.consecutiveIncreases} consecutive increases in 5m window`}
                                </span>
                              ) : (
                                <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                                  {!highUsageTrendEnabled
                                    ? isZh
                                      ? `已全局禁用 · ${highUsageTrendOccurrences.length} 条记录`
                                      : `DISABLED · ${highUsageTrendOccurrences.length} recorded`
                                    : isZh
                                      ? `已记录 ${highUsageTrendOccurrences.length} 次触发`
                                      : `${highUsageTrendOccurrences.length} recorded trigger${highUsageTrendOccurrences.length === 1 ? '' : 's'}`}
                                </span>
                              )}
                              {highUsageTrendEnabled && highUsageTrendAlert && trendAutoDismissEnabled && trendAlertRemainingSec !== null && (
                                <span className="inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200 border border-amber-400/40 tabular-nums">
                                  <Clock className="w-3 h-3" />
                                  <span>
                                    {isZh
                                      ? `${trendAlertRemainingSec}s 后自动消失`
                                      : `Auto-dismiss in ${trendAlertRemainingSec}s`}
                                  </span>
                                </span>
                              )}
                            </div>
                            <div className="text-[11px] text-rose-100/90 break-words">
                              {!highUsageTrendEnabled
                                ? isZh
                                  ? 'High Usage Trend 全局告警已在设置中关闭；新的趋势检测与提示音已抑制，下方保留历史触发记录。'
                                  : 'High Usage Trend alerts are globally disabled in Settings; new triggers and chimes are suppressed while prior history remains below.'
                                : highUsageTrendAlert
                                  ? isZh
                                    ? `${highUsageTrendAlert.timeMs} · [${highUsageTrendAlert.sessionTag}] Energy Impact Score 在 ${highUsageTrendAlert.windowSec}s 内持续递增：${highUsageTrendAlert.startScore} -> ${highUsageTrendAlert.curScore} (+${highUsageTrendAlert.delta.toFixed(2)} 分)`
                                    : `${highUsageTrendAlert.timeMs} · [${highUsageTrendAlert.sessionTag}] Consecutive Battery Impact Score climb over ${highUsageTrendAlert.windowSec}s: ${highUsageTrendAlert.startScore} -> ${highUsageTrendAlert.curScore} (+${highUsageTrendAlert.delta.toFixed(2)} pts)`
                                  : isZh
                                    ? '当前实时告警已静默或自动消失；下方保留最近触发记录以便追溯。'
                                    : 'Active alert banner dismissed; recent High Usage Trend trigger occurrences remain listed below.'}
                            </div>
                          </div>
                        </div>
                        <div className="flex flex-wrap items-center gap-2 shrink-0">
                          {highUsageTrendAlert && highUsageTrendAlert.scores.length > 0 && (
                            <TrendScoreSparkline
                              points={highUsageTrendAlert.scores}
                              active
                              isZh={isZh}
                            />
                          )}
                          <button
                            type="button"
                            onClick={handleToggleTrendSound}
                            title={
                              isZh
                                ? trendSoundEnabled
                                  ? '点击静音 High Usage Trend 提示音'
                                  : '点击开启 High Usage Trend 提示音'
                                : trendSoundEnabled
                                  ? 'Mute High Usage Trend chime'
                                  : 'Unmute High Usage Trend chime'
                            }
                            className={`inline-flex items-center gap-1 px-2 py-1 text-[10px] font-medium rounded-md border shrink-0 cursor-pointer transition-colors ${
                              trendSoundEnabled
                                ? 'bg-emerald-950/60 hover:bg-emerald-900/70 text-emerald-200 border-emerald-700/60'
                                : 'bg-slate-900/70 hover:bg-slate-800 text-slate-300 border-slate-700/70'
                            }`}
                          >
                            {trendSoundEnabled ? (
                              <Volume2 className="w-3 h-3" />
                            ) : (
                              <VolumeX className="w-3 h-3" />
                            )}
                            <span>{trendSoundEnabled ? (isZh ? '提示音开' : 'Sound On') : (isZh ? '已静音' : 'Muted')}</span>
                          </button>
                          <button
                            type="button"
                            onClick={handleResetTrendAlertHistory}
                            title={
                              isZh
                                ? '清空连升计数及触发历史并静默当前告警（不修改全局阈值）'
                                : 'Clear streak counter and occurrence history without modifying global thresholds'
                            }
                            className="inline-flex items-center gap-1 px-2.5 py-1 text-[10px] font-medium rounded-md bg-amber-900/65 hover:bg-amber-800/80 text-amber-100 border border-amber-600/60 shrink-0 cursor-pointer transition-colors"
                          >
                            <RotateCcw className="w-3 h-3" />
                            <span>{isZh ? '重置告警历史' : 'Reset Alert History'}</span>
                          </button>
                          {highUsageTrendAlert && (
                            <button
                              type="button"
                              onClick={() => setHighUsageTrendAlert(null)}
                              className="px-2.5 py-1 text-[10px] font-medium rounded-md bg-rose-900/60 hover:bg-rose-800/80 text-rose-100 border border-rose-700/60 shrink-0 cursor-pointer transition-colors"
                            >
                              {isZh ? '确认忽略' : 'Dismiss'}
                            </button>
                          )}
                        </div>
                      </div>

                      {highUsageTrendOccurrences.length > 0 && (
                        <div className="pt-2 border-t border-rose-500/25 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                            <button
                              type="button"
                              onClick={() => setTrendOccurrencesExpanded((v) => !v)}
                              className="inline-flex items-center gap-1.5 text-rose-200/90 hover:text-rose-100 font-semibold cursor-pointer"
                            >
                              {trendOccurrencesExpanded ? (
                                <ChevronDown className="w-3 h-3" />
                              ) : (
                                <ChevronRight className="w-3 h-3" />
                              )}
                              <span>
                                {isZh
                                  ? trendOccurrenceTimeRange === 'ALL'
                                    ? `最近触发历史 (${highUsageTrendOccurrences.length})`
                                    : `最近触发历史 (${filteredTrendOccurrences.length}/${highUsageTrendOccurrences.length})`
                                  : trendOccurrenceTimeRange === 'ALL'
                                    ? `Recent Alert Occurrences (${highUsageTrendOccurrences.length})`
                                    : `Recent Alert Occurrences (${filteredTrendOccurrences.length}/${highUsageTrendOccurrences.length})`}
                              </span>
                            </button>
                            <div className="flex flex-wrap items-center gap-2">
                              <label className="inline-flex items-center gap-1.5 text-[9.5px] text-slate-300">
                                <span className="text-slate-400">
                                  {isZh ? '时间范围:' : 'Time Range:'}
                                </span>
                                <select
                                  aria-label={isZh ? '触发历史时间范围筛选' : 'High Usage Trend Occurrence Time Range Filter'}
                                  value={trendOccurrenceTimeRange}
                                  onChange={(e) =>
                                    setTrendOccurrenceTimeRange(
                                      e.target.value as '15M' | '1H' | '6H' | '24H' | 'ALL'
                                    )
                                  }
                                  className="rounded border border-rose-500/35 bg-slate-900 px-1.5 py-0.5 text-[10px] font-mono text-rose-100 focus:outline-none focus:border-rose-400 cursor-pointer"
                                >
                                  <option value="15M">{isZh ? '最近 15 分钟' : 'Last 15m'}</option>
                                  <option value="1H">{isZh ? '最近 1 小时' : 'Last 1h'}</option>
                                  <option value="6H">{isZh ? '最近 6 小时' : 'Last 6h'}</option>
                                  <option value="24H">{isZh ? '最近 24 小时' : 'Last 24h'}</option>
                                  <option value="ALL">{isZh ? '全部时间' : 'All Time'}</option>
                                </select>
                              </label>
                              <button
                                type="button"
                                onClick={handleCopyTrendOccurrenceHistory}
                                title={
                                  isZh
                                    ? '复制 High Usage Trend 触发快照与关联日志到剪贴板'
                                    : 'Copy High Usage Trend alert snapshots and logs to clipboard'
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors cursor-pointer ${
                                  trendHistoryCopied
                                    ? 'border-emerald-500/50 bg-emerald-950/75 text-emerald-200'
                                    : 'border-rose-500/35 bg-slate-900 hover:bg-slate-800 text-rose-100'
                                }`}
                              >
                                {trendHistoryCopied ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Copy className="w-3 h-3 text-rose-300" />
                                )}
                                <span>
                                  {trendHistoryCopied
                                    ? isZh ? '已复制' : 'Copied'
                                    : isZh ? '复制到剪贴板' : 'Copy to Clipboard'}
                                </span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleExportTrendOccurrencesCsv()}
                                title={
                                  isZh
                                    ? '导出当前 High Usage Trend 触发记录（含事件链与连升数据）为 CSV 文件'
                                    : 'Download current High Usage Trend occurrences (with event trails and streak data) as CSV'
                                }
                                className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono transition-colors cursor-pointer ${
                                  trendCsvExported
                                    ? 'border-emerald-500/50 bg-emerald-950/75 text-emerald-200'
                                    : 'border-sky-500/35 bg-slate-900 hover:bg-slate-800 text-sky-100'
                                }`}
                              >
                                {trendCsvExported ? (
                                  <Check className="w-3 h-3 text-emerald-400" />
                                ) : (
                                  <Download className="w-3 h-3 text-sky-300" />
                                )}
                                <span>
                                  {trendCsvExported
                                    ? isZh ? '已导出 CSV' : 'CSV Exported'
                                    : isZh ? '导出 CSV' : 'Export CSV'}
                                </span>
                              </button>
                              <span className="text-[9.5px] text-slate-400 hidden sm:inline">
                                {isZh ? '按时间倒序 · 最多 20 条' : 'Newest first · Max 20'}
                              </span>
                            </div>
                          </div>

                          {trendOccurrencesExpanded && (
                            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
                              {filteredTrendOccurrences.length === 0 ? (
                                <div className="rounded-lg border border-slate-800 bg-slate-950/75 px-3 py-2 text-[10px] font-mono text-slate-400 flex flex-wrap items-center justify-between gap-2">
                                  <span>
                                    {isZh
                                      ? `所选时间范围内暂无 High Usage Trend 触发记录（历史共 ${highUsageTrendOccurrences.length} 条）。`
                                      : `No High Usage Trend occurrences in selected window (${highUsageTrendOccurrences.length} total recorded).`}
                                  </span>
                                  <button
                                    type="button"
                                    onClick={() => setTrendOccurrenceTimeRange('ALL')}
                                    className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 text-rose-200 border border-slate-700 cursor-pointer"
                                  >
                                    {isZh ? '显示全部时间' : 'Show All Time'}
                                  </button>
                                </div>
                              ) : (
                                filteredTrendOccurrences.map((occ) => {
                                  const isCurrentLatest =
                                    Boolean(highUsageTrendAlert) &&
                                    occ.triggeredAtMs === highUsageTrendAlert?.triggeredAtMs &&
                                    occ.id === highUsageTrendOccurrences[0]?.id;
                                  const confidenceBorderClass =
                                    occ.triggerConfidencePct >= 80
                                      ? 'border-emerald-500/70 border-l-2 border-l-emerald-400'
                                      : occ.triggerConfidencePct >= 55
                                        ? 'border-yellow-500/70 border-l-2 border-l-yellow-400'
                                        : 'border-red-500/70 border-l-2 border-l-red-400';
                                  const isEditingNote = editingTrendNoteId === occ.id;
                                  return (
                                    <div
                                      key={occ.id}
                                      className={`rounded-lg border px-2.5 py-1.5 font-mono text-[10px] space-y-1.5 ${confidenceBorderClass} ${
                                        isCurrentLatest
                                          ? 'bg-rose-950/60 text-rose-100'
                                          : 'bg-slate-950/75 text-slate-300'
                                      }`}
                                    >
                                      <div className="flex flex-wrap items-center justify-between gap-2">
                                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                                          <span className="text-slate-400 tabular-nums shrink-0">
                                            {occ.timeMs}
                                          </span>
                                          <span
                                            className={`px-1.5 py-0.2 rounded border font-semibold shrink-0 ${
                                              isCurrentLatest
                                                ? 'bg-rose-500/25 border-rose-400/50 text-rose-200'
                                                : 'bg-slate-800 border-slate-700 text-rose-300'
                                            }`}
                                          >
                                            {occ.consecutiveIncreases}x &gt;= {occ.thresholdAtTrigger}x
                                          </span>
                                          <span className="text-amber-300 tabular-nums shrink-0">
                                            {occ.startScore} -&gt; {occ.curScore} (+{occ.delta.toFixed(2)})
                                          </span>
                                          <span
                                            title={
                                              isZh
                                                ? `触发置信度 (Trigger Confidence): 基于告警前 30s 窗口内 ${occ.preceding30sEvents} 次事件 (${occ.preceding30sDensityPerSec.toFixed(2)}/s) 计算的真阳性概率`
                                                : `Trigger Confidence: ${occ.triggerConfidencePct}% true-positive probability (${occ.preceding30sEvents} events in preceding 30s · ${occ.preceding30sDensityPerSec.toFixed(2)}/s)`
                                            }
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.2 rounded border font-semibold tabular-nums shrink-0 ${
                                              occ.triggerConfidencePct >= 80
                                                ? 'bg-emerald-500/20 border-emerald-400/45 text-emerald-200'
                                                : occ.triggerConfidencePct >= 55
                                                  ? 'bg-yellow-500/20 border-yellow-400/45 text-yellow-200'
                                                  : 'bg-red-500/20 border-red-400/45 text-red-200'
                                            }`}
                                          >
                                            <ShieldCheck className="w-2.5 h-2.5 shrink-0" />
                                            <span>
                                              {isZh
                                                ? `置信度 ${occ.triggerConfidencePct}%`
                                                : `Conf ${occ.triggerConfidencePct}%`}
                                            </span>
                                          </span>
                                          <span className="text-slate-400 shrink-0">
                                            {occ.windowSec}s · {occ.sessionTag}
                                          </span>
                                          {occ.status === 'archived' && (
                                            <span
                                              title={
                                                occ.archivedAtMs
                                                  ? isZh
                                                    ? `超过 24 小时已自动归档留存审计（归档时间: ${new Date(occ.archivedAtMs).toLocaleString()}）`
                                                    : `Archived (>24h old) and retained for audit at ${new Date(occ.archivedAtMs).toLocaleString()}`
                                                  : isZh
                                                    ? '超过 24 小时已归档留存审计'
                                                    : 'Archived (>24h) · Retained for audit'
                                              }
                                              className="inline-flex items-center gap-1 px-1.5 py-0.2 rounded border border-slate-600/80 bg-slate-800/90 text-slate-300 font-semibold shrink-0"
                                            >
                                              <Archive className="w-2.5 h-2.5 text-slate-400 shrink-0" />
                                              <span>{isZh ? '已归档 · 审计' : 'ARCHIVED'}</span>
                                            </span>
                                          )}
                                          {occ.events.length > 0 && (
                                            <span className="text-slate-500 truncate max-w-[220px]">
                                              [{occ.events[occ.events.length - 1]}]
                                            </span>
                                          )}
                                        </div>
                                        <div className="flex items-center gap-2 shrink-0">
                                          {occ.scores.length > 0 && (
                                            <TrendScoreSparkline
                                              points={occ.scores}
                                              compact
                                              active={isCurrentLatest}
                                              isZh={isZh}
                                            />
                                          )}
                                          <button
                                            type="button"
                                            onClick={() =>
                                              isEditingNote
                                                ? handleCancelTrendNoteEdit()
                                                : handleStartEditTrendNote(occ.id, occ.note)
                                            }
                                            title={
                                              occ.note
                                                ? isZh ? '编辑调查备注' : 'Edit investigation note'
                                                : isZh ? '添加调查备注' : 'Add investigation note'
                                            }
                                            className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border text-[9px] transition-colors cursor-pointer ${
                                              occ.note
                                                ? 'bg-amber-500/15 border-amber-400/40 text-amber-200 hover:bg-amber-500/25'
                                                : 'bg-slate-900 border-slate-700 text-slate-300 hover:border-slate-500'
                                            }`}
                                          >
                                            <Pencil className="w-2.5 h-2.5 shrink-0" />
                                            <span>
                                              {occ.note
                                                ? isZh ? '改备注' : 'Edit Note'
                                                : isZh ? '加备注' : 'Note'}
                                            </span>
                                          </button>
                                          <span
                                            className={`text-[9px] px-1.5 py-0.5 rounded shrink-0 ${
                                              isCurrentLatest
                                                ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                                : 'bg-slate-900 text-slate-400 border border-slate-800'
                                            }`}
                                          >
                                            {isCurrentLatest
                                              ? isZh ? '当前激活' : 'ACTIVE'
                                              : isZh ? '历史记录' : 'HISTORY'}
                                          </span>
                                        </div>
                                      </div>

                                      {isEditingNote ? (
                                        <div className="pt-1 border-t border-slate-800/80 space-y-1.5">
                                          <textarea
                                            rows={2}
                                            maxLength={400}
                                            autoFocus
                                            value={trendNoteDraft}
                                            onChange={(e) => setTrendNoteDraft(e.target.value)}
                                            onKeyDown={(e) => {
                                              if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                                e.preventDefault();
                                                handleSaveTrendOccurrenceNote(occ.id);
                                              } else if (e.key === 'Escape') {
                                                e.preventDefault();
                                                handleCancelTrendNoteEdit();
                                              }
                                            }}
                                            placeholder={
                                              isZh
                                                ? '记录根因排查结论、设备状态或后续跟进备注...'
                                                : 'Document root cause, device context, or follow-up findings...'
                                            }
                                            className="w-full rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-sans text-slate-100 placeholder:text-slate-500 focus:outline-none focus:border-amber-400"
                                          />
                                          <div className="flex flex-wrap items-center justify-between gap-2 text-[9.5px]">
                                            <span className="text-slate-500 tabular-nums">
                                              {trendNoteDraft.length}/400 ·{' '}
                                              {isZh ? 'Ctrl+Enter 保存' : 'Ctrl+Enter to save'}
                                            </span>
                                            <div className="flex items-center gap-1.5">
                                              {occ.note && (
                                                <button
                                                  type="button"
                                                  onClick={() => handleDeleteTrendOccurrenceNote(occ.id)}
                                                  className="px-2 py-0.5 rounded border border-red-500/40 bg-red-950/50 hover:bg-red-900/60 text-red-200 cursor-pointer"
                                                >
                                                  {isZh ? '删除' : 'Delete'}
                                                </button>
                                              )}
                                              <button
                                                type="button"
                                                onClick={handleCancelTrendNoteEdit}
                                                className="px-2 py-0.5 rounded border border-slate-700 bg-slate-900 hover:bg-slate-800 text-slate-300 cursor-pointer"
                                              >
                                                {isZh ? '取消' : 'Cancel'}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleSaveTrendOccurrenceNote(occ.id)}
                                                className="px-2 py-0.5 rounded bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold cursor-pointer"
                                              >
                                                {isZh ? '保存备注' : 'Save'}
                                              </button>
                                            </div>
                                          </div>
                                        </div>
                                      ) : occ.note ? (
                                        <div className="flex items-start justify-between gap-2 rounded bg-slate-900/75 border border-slate-800 px-2 py-1 text-[10px] font-sans text-slate-200">
                                          <div className="flex items-start gap-1.5 min-w-0">
                                            <StickyNote className="w-3 h-3 text-amber-400 shrink-0 mt-0.5" />
                                            <span className="whitespace-pre-wrap break-words">
                                              {occ.note}
                                            </span>
                                          </div>
                                          <button
                                            type="button"
                                            onClick={() => handleDeleteTrendOccurrenceNote(occ.id)}
                                            aria-label={isZh ? '删除备注' : 'Delete note'}
                                            className="text-slate-500 hover:text-red-300 shrink-0 cursor-pointer"
                                          >
                                            <X className="w-3 h-3" />
                                          </button>
                                        </div>
                                      ) : null}
                                    </div>
                                  );
                                })
                              )}
                            </div>
                          )}
                        </div>
                      )}

                      {trendEmailReports.length > 0 && (
                        <div className="pt-2 border-t border-sky-500/25 space-y-1.5">
                          <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                            <span className="inline-flex items-center gap-1.5 text-sky-200 font-semibold">
                              <Mail className="w-3 h-3 text-sky-400" />
                              <span>
                                {isZh
                                  ? `邮件摘要通知队列 (${trendEmailReports.length})`
                                  : `Email Summary Reports (${trendEmailReports.length})`}
                              </span>
                            </span>
                            <button
                              type="button"
                              onClick={() => setTrendEmailReports([])}
                              className="px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-700 cursor-pointer"
                            >
                              {isZh ? '清空队列' : 'Clear Outbox'}
                            </button>
                          </div>

                          <div className="space-y-1.5 max-h-48 overflow-y-auto pr-1">
                            {trendEmailReports.map((report) => {
                              const isExpanded = expandedEmailReportId === report.id;
                              const isCopied = copiedEmailReportId === report.id;
                              const mailtoHref = `mailto:${encodeURIComponent(report.recipient)}?subject=${encodeURIComponent(
                                report.subject
                              )}&body=${encodeURIComponent(report.bodyText)}`;
                              return (
                                <div
                                  key={report.id}
                                  className="rounded-lg border border-sky-500/30 bg-slate-950/85 px-2.5 py-1.5 font-mono text-[10px] space-y-1.5"
                                >
                                  <div className="flex flex-wrap items-center justify-between gap-2">
                                    <button
                                      type="button"
                                      onClick={() =>
                                        setExpandedEmailReportId((prev) =>
                                          prev === report.id ? null : report.id
                                        )
                                      }
                                      className="inline-flex items-center gap-1.5 text-left text-sky-100 hover:text-white cursor-pointer min-w-0"
                                    >
                                      {isExpanded ? (
                                        <ChevronDown className="w-3 h-3 text-sky-400 shrink-0" />
                                      ) : (
                                        <ChevronRight className="w-3 h-3 text-sky-400 shrink-0" />
                                      )}
                                      <span className="text-slate-400 shrink-0">{report.timeMs}</span>
                                      <span className="text-sky-300 font-semibold truncate">
                                        {report.recipient}
                                      </span>
                                      <span className="text-slate-300 truncate">{report.subject}</span>
                                    </button>
                                    <div className="flex items-center gap-1.5 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyTrendEmailReport(report)}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 cursor-pointer"
                                      >
                                        {isCopied ? (
                                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                                        ) : (
                                          <Copy className="w-2.5 h-2.5 text-sky-300" />
                                        )}
                                        <span>{isCopied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制摘要' : 'Copy'}</span>
                                      </button>
                                      <a
                                        href={mailtoHref}
                                        className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-sky-700/70 hover:bg-sky-600/80 text-white border border-sky-500/50"
                                      >
                                        <Mail className="w-2.5 h-2.5" />
                                        <span>{isZh ? '发送邮件' : 'Open Mail'}</span>
                                      </a>
                                    </div>
                                  </div>
                                  {isExpanded && (
                                    <pre className="rounded bg-slate-900/90 border border-slate-800 p-2 text-[10px] text-slate-200 whitespace-pre-wrap break-words leading-relaxed">
                                      {report.bodyText}
                                    </pre>
                                  )}
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}

                  {/* Console Header Bar */}
                  <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-slate-400">
                        <Activity className="w-3.5 h-3.5 text-emerald-400" />
                        <span>Active Session:</span>
                        <span className="text-emerald-400 font-semibold">{activeSession.sessionTag}</span>
                      </span>
                      <span className="text-slate-700">|</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Foreground: <strong className={isGeminiForeground ? 'text-emerald-400' : 'text-amber-400'}>{isGeminiForeground ? 'true' : 'false (0 threads)'}</strong>
                      </span>
                      <span className="text-slate-700">|</span>
                      <span className="text-[11px] text-slate-400 font-mono">
                        Pool: <strong className="text-teal-300">{poolStateLabel} ({activePoolThreads}t · FG {fgDispatchCount} / BG {bgWakeupCount})</strong>
                      </span>
                      <span className="text-slate-700">|</span>
                      <div className="inline-flex items-center gap-1 bg-slate-950 p-0.5 rounded border border-slate-800">
                        <button
                          type="button"
                          onClick={() => setConsoleFilter('ALL')}
                          className={`px-2 py-0.5 text-[10px] rounded transition-colors cursor-pointer ${
                            consoleFilter === 'ALL'
                              ? 'bg-slate-800 text-slate-100 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {isZh ? '全部日志' : 'All'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleFilter('ZERO_GUARD')}
                          className={`px-2 py-0.5 text-[10px] rounded transition-colors cursor-pointer ${
                            consoleFilter === 'ZERO_GUARD'
                              ? 'bg-orange-500/20 text-orange-300 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {isZh ? `仅归零防护 (${zeroGuardCount})` : `Zero-Guard (${zeroGuardCount})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleFilter('LINK_ANOMALY')}
                          className={`px-2 py-0.5 text-[10px] rounded transition-colors cursor-pointer ${
                            consoleFilter === 'LINK_ANOMALY'
                              ? 'bg-red-500/20 text-red-300 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {isZh ? `仅链路异常 (${linkAnomalyCount})` : `Link Anomaly (${linkAnomalyCount})`}
                        </button>
                        <button
                          type="button"
                          onClick={() => setConsoleFilter('BATTERY_IMPACT')}
                          className={`px-2 py-0.5 text-[10px] rounded transition-colors cursor-pointer ${
                            consoleFilter === 'BATTERY_IMPACT'
                              ? 'bg-teal-500/20 text-teal-300 font-semibold'
                              : 'text-slate-400 hover:text-slate-200'
                          }`}
                        >
                          {isZh ? `功耗与线程 (${batteryImpactCount})` : `Battery Impact (${batteryImpactCount})`}
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        type="button"
                        onClick={handleSimulateProtobufZeroGuard}
                        className="px-2.5 py-1 text-[11px] rounded bg-orange-950/60 hover:bg-orange-900/60 text-orange-200 border border-orange-700/60 transition-colors cursor-pointer"
                      >
                        {isZh ? '模拟 Protobuf 归零防护' : 'Simulate Protobuf 0% Guard'}
                      </button>

                      <button
                        type="button"
                        onClick={handleSimulateHealthAnomaly}
                        className="px-2.5 py-1 text-[11px] rounded bg-red-950/60 hover:bg-red-900/60 text-red-200 border border-red-700/60 transition-colors cursor-pointer"
                      >
                        {isZh ? '模拟链路异常 (PB失败/3次空)' : 'Simulate Link Anomaly'}
                      </button>

                      <button
                        type="button"
                        onClick={() =>
                          logDevEvent(
                            'PROTO_SCAN',
                            activeSession.sessionTag,
                            `开发控制台诊断心跳测试: QuotaCoreEngine (v2.1.58) 桥接正常，当前会话指纹 [${activeSession.sessionTag}]`,
                            `Dev console diagnostic ping: QuotaCoreEngine (v2.1.58) bridge verified, session fingerprint [${activeSession.sessionTag}]`,
                            'info'
                          )
                        }
                        className="px-2.5 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
                      >
                        {isZh ? '发送测试日志' : 'Send Test Event'}
                      </button>

                      <button
                        type="button"
                        onClick={() => {
                          setDevLogs([]);
                          setZeroGuardCount(0);
                          setLinkAnomalyCount(0);
                          setBatteryImpactCount(0);
                          setFgDispatchCount(0);
                          setBgWakeupCount(0);
                          setEnergyCpuMs(0);
                          setEnergyWallMs(0);
                          setEnergyHookEvents(0);
                          setEnergyNetReqs(0);
                          setEnergyNetBytes(0);
                          setEnergyBgSuppressed(0);
                          skipNextEnergyHistoryPushRef.current = true;
                          heartbeatBaselineScoreRef.current = 0;
                          surgeAlertedInCycleRef.current = false;
                          energyMaWindowRef.current = [0];
                          setSmoothedEnergyScore(0);
                          const resetTs = Date.now();
                          const resetSamples = [{ ts: resetTs, score: 0, event: 'RESET' }];
                          energyTrendWindowRef.current = resetSamples;
                          setHighUsageTrendChartHistory(
                            buildTrendWindowChartSeries(
                              resetSamples,
                              trendConsecutiveThresholdRef.current,
                              trendMinDeltaRef.current
                            )
                          );
                          highUsageTrendAlertedStreakRef.current = 0;
                          lastTrendAlertTriggeredAtMsRef.current = 0;
                          lastTrendAlertStreakStartTsRef.current = null;
                          setEnergySurgeAlert(null);
                          setHighUsageTrendAlert(null);
                          explicitTrendResetAtMsRef.current = Date.now();
                          highUsageTrendOccurrencesRef.current = [];
                          lastIdbBackupSignatureRef.current = 'empty';
                          setHighUsageTrendOccurrences([]);
                          void clearTrendOccurrencesIdbBackups();
                          const d = new Date();
                          const pad = (n: number) => String(n).padStart(2, '0');
                          const resetTimeStr = `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
                          fullEnergyTimelineRef.current = [
                            {
                              index: 1,
                              timestampIso: d.toISOString(),
                              timeHms: resetTimeStr,
                              sessionTag: activeSessionRef.current.sessionTag,
                              event: 'RESET',
                              maWindowSize: ENERGY_MA_WINDOW_SIZE,
                              filteredScore: 0,
                              rawScore: 0,
                              scoreDelta: 0,
                              spikeBypass: false,
                              aboveHighThreshold: false,
                              cpuMs: 0,
                              wallMs: 0,
                              fgDispatches: 0,
                              netReqs: 0,
                              estimatedMah: 0,
                            },
                          ];
                          setEnergyTimelineCount(1);
                          setEnergyScoreHistory([
                            {
                              time: resetTimeStr,
                              score: 0,
                              rawScore: 0,
                              spikeBypass: false,
                              cpuMs: 0,
                              event: 'RESET',
                            },
                          ]);
                          setExportedBatteryReport('');
                          setIsStaleOffline(false);
                          setIsSessionDeepCleaned(false);
                        }}
                        className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-slate-800 hover:bg-red-950/40 text-slate-300 hover:text-red-300 border border-slate-700 hover:border-red-800 transition-colors cursor-pointer"
                        title={isZh ? '清空控制台日志' : 'Clear console logs'}
                      >
                        <Trash2 className="w-3 h-3" />
                        <span>{isZh ? '清空' : 'Clear'}</span>
                      </button>
                    </div>
                  </div>

                  {/* Battery Impact & Energy Statistics Section */}
                  <div className="rounded-xl border border-teal-500/30 bg-teal-950/20 px-3.5 py-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <BatteryCharging className="w-4 h-4 text-teal-400" />
                        <span className="text-xs font-semibold text-slate-100">
                          {isZh ? '电池消耗影响 · Battery Impact' : 'Battery Impact'}
                        </span>
                        <span
                          className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                            isHighBatteryImpact
                              ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                              : 'bg-teal-500/15 text-teal-300 border-teal-500/30'
                          }`}
                        >
                          Energy Impact: {energyImpactRating} · MA({ENERGY_MA_WINDOW_SIZE})={smoothedEnergyScore} (Raw {energyImpactScore})
                        </span>
                        {isHighBatteryImpact && (hudTheme === 'MIUIX' || hudTheme === 'LIQUID_GLASS') && (
                          <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-cyan-500/20 text-cyan-200 border border-cyan-500/40 animate-pulse">
                            {hudTheme === 'LIQUID_GLASS'
                              ? isZh
                                ? 'Liquid Glass 液态折射动画已激活'
                                : 'Liquid Glass Refraction Active'
                              : isZh
                              ? 'MIUIX 毛玻璃呼吸动画已激活'
                              : 'MIUIX Blur Animation Active'}
                          </span>
                        )}
                      </div>

                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={handleSimulateHighBatteryImpact}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-amber-950/60 hover:bg-amber-900/60 text-amber-200 border border-amber-700/60 transition-colors cursor-pointer"
                        >
                          <span>
                            {isZh
                              ? `模拟高能耗 (>=${highBatteryImpactThreshold})`
                              : `Simulate High Load (>=${highBatteryImpactThreshold})`}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSimulateEnergyJitterTest}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-cyan-950/60 hover:bg-cyan-900/60 text-cyan-200 border border-cyan-700/60 transition-colors cursor-pointer"
                        >
                          <span>{isZh ? '抖动滤波测试' : 'Jitter Filter Test'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleSimulateHighUsageTrend}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-rose-950/60 hover:bg-rose-900/60 text-rose-200 border border-rose-700/60 transition-colors cursor-pointer"
                        >
                          <TrendingUp className="w-3 h-3" />
                          <span>{isZh ? '模拟 5m 连续上升趋势' : 'Simulate 5m Trend'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => triggerSilentHeartbeatGetUserQuotaReplay()}
                          disabled={!isGeminiForeground}
                          className="inline-flex items-center gap-1 px-2.5 py-1 text-[11px] rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                        >
                          <span>{isZh ? '心跳周期检测' : 'Heartbeat Check'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setShowEnergyImpactStats((v) => !v)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] rounded border transition-colors cursor-pointer ${
                            showEnergyImpactStats
                              ? 'bg-teal-500/20 text-teal-200 border-teal-500/40 font-semibold'
                              : 'bg-slate-800 text-slate-300 border-slate-700 hover:bg-slate-700'
                          }`}
                        >
                          <span>
                            {isZh
                              ? showEnergyImpactStats
                                ? '隐藏 Energy Impact 统计'
                                : '显示 Energy Impact 统计'
                              : showEnergyImpactStats
                              ? 'Hide Energy Impact'
                              : 'Show Energy Impact'}
                          </span>
                        </button>

                        <button
                          type="button"
                          onClick={() => setActiveView('trend_analysis')}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded bg-rose-700/90 hover:bg-rose-600 text-white border border-rose-400/40 transition-colors cursor-pointer"
                          title={
                            isZh
                              ? '打开专属 Trend Analysis 视图，将触发点叠加到能耗时间线以排查关联事件'
                              : 'Open dedicated Trend Analysis view to inspect triggers overlaid on the energy timeline'
                          }
                        >
                          <TrendingUp className="w-3 h-3" />
                          <span>{isZh ? 'Trend Analysis 分析视图' : 'Trend Analysis'}</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleExportBatteryReport}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded bg-teal-600 hover:bg-teal-500 text-white border border-teal-400/40 transition-colors cursor-pointer"
                        >
                          <FileText className="w-3 h-3" />
                          <span>Export Report</span>
                        </button>

                        <button
                          type="button"
                          onClick={handleDownloadHistoricalImpactCsv}
                          className="inline-flex items-center gap-1.5 px-2.5 py-1 text-[11px] font-semibold rounded bg-emerald-700 hover:bg-emerald-600 text-white border border-emerald-400/40 transition-colors cursor-pointer"
                          title={
                            isZh
                              ? `下载完整历史能耗时间线 CSV（${energyTimelineCount} 条样本，含 Raw 值与 Spike Bypass 事件）`
                              : `Download complete energy impact timeline CSV (${energyTimelineCount} samples including raw scores & spike bypass events)`
                          }
                        >
                          <Download className="w-3 h-3" />
                          <span>Historical Impact CSV ({energyTimelineCount})</span>
                        </button>
                      </div>
                    </div>

                    {/* Dynamic High Battery Impact Threshold Settings Slider */}
                    <div className="rounded-lg border border-teal-500/25 bg-slate-950/65 px-3 py-2 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-teal-200">
                            {isZh
                              ? '高能耗告警阈值设置 (High Battery Impact Threshold)'
                              : 'High Battery Impact Threshold'}
                          </span>
                          <span
                            className={`text-[10px] font-mono px-1.5 py-0.5 rounded border ${
                              isHighBatteryImpact
                                ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                                : 'bg-slate-800 text-slate-300 border-slate-700'
                            }`}
                          >
                            {isHighBatteryImpact
                              ? isZh
                                ? `已超过阈值 (${energyImpactScore} >= ${highBatteryImpactThreshold})`
                                : `ALERT ACTIVE (${energyImpactScore} >= ${highBatteryImpactThreshold})`
                              : isZh
                              ? `监控中 (${energyImpactScore} < ${highBatteryImpactThreshold})`
                              : `MONITORING (${energyImpactScore} < ${highBatteryImpactThreshold})`}
                          </span>
                        </div>
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[11px] font-semibold text-amber-300">
                            &gt;= {highBatteryImpactThreshold} pts
                          </span>
                          {highBatteryImpactThreshold !== DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD && (
                            <button
                              type="button"
                              onClick={() => setHighBatteryImpactThreshold(DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD)}
                              className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-slate-800 hover:bg-slate-700 text-slate-300 border border-slate-700 transition-colors cursor-pointer"
                            >
                              {isZh
                                ? `重置 (${DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD})`
                                : `Reset (${DEFAULT_HIGH_BATTERY_IMPACT_THRESHOLD})`}
                            </button>
                          )}
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">{HIGH_BATTERY_THRESHOLD_MIN}</span>
                        <input
                          type="range"
                          min={HIGH_BATTERY_THRESHOLD_MIN}
                          max={HIGH_BATTERY_THRESHOLD_MAX}
                          step={1}
                          value={highBatteryImpactThreshold}
                          onChange={(e) =>
                            setHighBatteryImpactThreshold(clampHighBatteryThreshold(Number(e.target.value)))
                          }
                          aria-label="High Battery Impact Threshold"
                          className="w-full h-1.5 bg-slate-800 rounded-lg appearance-none cursor-pointer accent-amber-400"
                        />
                        <span className="text-[10px] font-mono text-slate-500 shrink-0">{HIGH_BATTERY_THRESHOLD_MAX}</span>
                      </div>
                      <div className="text-[10px] text-slate-400 font-mono">
                        {isZh
                          ? '已自动持久化至 localStorage（刷新保留）；实时联动警戒参考线、Spike Bypass、高能耗告警及 MIUIX / Liquid Glass 呼吸动画'
                          : 'Persisted automatically to localStorage across refreshes; updates chart line, spike bypass, alerts & MIUIX / Liquid Glass blur live'}
                      </div>
                    </div>

                    {energySurgeAlert && (
                      <div
                        role="alert"
                        className="rounded-lg border border-amber-500/50 bg-amber-950/50 px-3 py-2 flex flex-wrap items-start justify-between gap-2 text-[11px]"
                      >
                        <div className="flex items-start gap-2 min-w-0">
                          <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                          <div className="space-y-0.5 font-mono">
                            <div className="font-semibold text-amber-200">
                              {isZh
                                ? `能耗突增告警 (Console WARN) · 单心跳周期内上升 +${energySurgeAlert.delta.toFixed(2)} 分 (> 15)`
                                : `Energy Surge Notification (Console WARN) · +${energySurgeAlert.delta.toFixed(2)} pts in 1 Heartbeat Cycle (> 15)`}
                            </div>
                            <div className="text-[10px] text-amber-300/90">
                              {energySurgeAlert.timeMs} · [{energySurgeAlert.sessionTag}] {energySurgeAlert.prevScore} {'->'} {energySurgeAlert.curScore} ({energySurgeAlert.cycleReason})
                            </div>
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setEnergySurgeAlert(null)}
                          className="px-2 py-0.5 text-[10px] rounded bg-amber-900/60 hover:bg-amber-800/70 text-amber-200 border border-amber-700/60 shrink-0 cursor-pointer"
                        >
                          {isZh ? '忽略' : 'Dismiss'}
                        </button>
                      </div>
                    )}

                    {showEnergyImpactStats && (
                      <div className="space-y-2.5">
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-[11px] font-mono">
                          <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-400">
                              {isZh ? '后台唤醒 / 门控拦截' : 'BG Wakeups / Gated'}
                            </div>
                            <div className="text-emerald-300 font-semibold mt-0.5">
                              {bgWakeupCount} / {energyBgSuppressed} skipped
                            </div>
                          </div>

                          <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-400">
                              {isZh ? 'CPU / 墙钟耗时' : 'CPU / Wall Time'}
                            </div>
                            <div className="text-teal-200 font-semibold mt-0.5">
                              {energyCpuMs.toFixed(1)}ms / {energyWallMs.toFixed(1)}ms
                            </div>
                          </div>

                          <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-400">
                              {isZh ? '前台派发 / Hook 事件' : 'FG Dispatch / Hooks'}
                            </div>
                            <div className="text-sky-300 font-semibold mt-0.5">
                              {fgDispatchCount} / {energyHookEvents}
                            </div>
                          </div>

                          <div className="rounded-lg bg-slate-950/70 border border-slate-800 px-2.5 py-1.5">
                            <div className="text-[10px] text-slate-400">
                              {isZh ? '网络负载 / 估算耗电' : 'Net Transfer / Est. Draw'}
                            </div>
                            <div className="text-amber-300 font-semibold mt-0.5">
                              {energyNetReqs}r · ~{estimatedEnergyMah.toFixed(4)}mAh
                            </div>
                          </div>
                        </div>

                        {/* Dual Time-Series Charts: Primary Energy Impact (MA) + Secondary 5-Min Rolling High Usage Trend */}
                        <div className="grid grid-cols-1 xl:grid-cols-2 gap-2.5">
                          <div className="rounded-lg bg-slate-950/80 border border-slate-800/90 p-3 space-y-2">
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                              <span className="font-mono font-semibold text-teal-300">
                                {isZh
                                  ? `Energy Impact Score 移动平均滤波曲线 · MA(${ENERGY_MA_WINDOW_SIZE})`
                                  : `Energy Impact Score · Moving Average Filter MA(${ENERGY_MA_WINDOW_SIZE})`}
                              </span>
                              <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-400">
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2.5 h-0.5 bg-teal-400" />
                                  {isZh ? '滤波平滑曲线 (MA)' : 'Filtered (MA)'}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2.5 h-0 border-t border-dashed border-slate-400" />
                                  {isZh ? '原始采样 (Raw)' : 'Raw Sample'}
                                </span>
                                <span className="inline-flex items-center gap-1">
                                  <span className="w-2 h-2 rounded-full bg-amber-400" />
                                  {isZh ? `尖峰直通 (>=${highBatteryImpactThreshold})` : `Spike Bypass (>=${highBatteryImpactThreshold})`}
                                </span>
                              </div>
                            </div>

                            <div className="w-full h-44">
                              <ResponsiveContainer width="100%" height="100%">
                                <LineChart
                                  data={energyScoreHistory}
                                  margin={{ top: 8, right: 14, left: -14, bottom: 2 }}
                                >
                                  <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                  <XAxis
                                    dataKey="time"
                                    tick={{ fill: '#64748b', fontSize: 10 }}
                                    stroke="#334155"
                                  />
                                  <YAxis
                                    domain={[
                                      0,
                                      (dataMax: number) => Math.max(highBatteryImpactThreshold + 5, 25, Math.ceil(dataMax * 1.15)),
                                    ]}
                                    tick={{ fill: '#64748b', fontSize: 10 }}
                                    stroke="#334155"
                                  />
                                  <Tooltip
                                    content={({ active, payload, label }) => {
                                      if (!active || !payload || payload.length === 0) return null;
                                      const pt = payload[0]?.payload as
                                        | { time: string; score: number; rawScore: number; spikeBypass: boolean; cpuMs: number; event: string }
                                        | undefined;
                                      if (!pt) return null;
                                      const spike = pt.score >= highBatteryImpactThreshold || pt.spikeBypass;
                                      return (
                                        <div className="rounded-lg border border-slate-700 bg-slate-950 px-2.5 py-1.5 text-[11px] font-mono shadow-lg">
                                          <div className="text-slate-400">
                                            {label} · {pt.event}
                                          </div>
                                          <div className={spike ? 'text-amber-300 font-bold' : 'text-teal-300 font-semibold'}>
                                            MA({ENERGY_MA_WINDOW_SIZE}) Score: {pt.score} {pt.spikeBypass ? '(SPIKE BYPASS)' : ''}
                                          </div>
                                          <div className="text-slate-400 text-[10px]">
                                            Raw: {pt.rawScore} · CPU: {pt.cpuMs.toFixed(1)} ms
                                          </div>
                                        </div>
                                      );
                                    }}
                                  />
                                  <ReferenceLine
                                    y={highBatteryImpactThreshold}
                                    stroke="#f59e0b"
                                    strokeDasharray="4 4"
                                    label={{
                                      value: `High >= ${highBatteryImpactThreshold}`,
                                      position: 'insideTopRight',
                                      fill: '#fbbf24',
                                      fontSize: 10,
                                    }}
                                  />
                                  <Line
                                    type="linear"
                                    dataKey="rawScore"
                                    name={isZh ? '原始采样' : 'Raw Score'}
                                    stroke="#64748b"
                                    strokeWidth={1.25}
                                    strokeDasharray="3 3"
                                    dot={false}
                                    isAnimationActive={false}
                                  />
                                  <Line
                                    type="monotone"
                                    dataKey="score"
                                    name={isZh ? `移动平均 MA(${ENERGY_MA_WINDOW_SIZE})` : `Moving Avg MA(${ENERGY_MA_WINDOW_SIZE})`}
                                    stroke={isHighBatteryImpact ? '#f59e0b' : '#2dd4bf'}
                                    strokeWidth={2.4}
                                    isAnimationActive={false}
                                    dot={(dotProps) => {
                                      const { cx, cy, index, payload } = dotProps;
                                      if (typeof cx !== 'number' || typeof cy !== 'number') {
                                        return <g key={`empty-${index ?? 0}`} />;
                                      }
                                      const pt = payload as { score?: number; spikeBypass?: boolean } | undefined;
                                      const isSpike = (pt?.score ?? 0) >= highBatteryImpactThreshold || Boolean(pt?.spikeBypass);
                                      return (
                                        <circle
                                          key={`dot-${index ?? cx}`}
                                          cx={cx}
                                          cy={cy}
                                          r={isSpike ? 4.5 : 3}
                                          fill={isSpike ? '#f59e0b' : '#2dd4bf'}
                                          stroke="#0f172a"
                                          strokeWidth={1.5}
                                        />
                                      );
                                    }}
                                    activeDot={{ r: 5.5, fill: '#fbbf24', stroke: '#0f172a', strokeWidth: 1.5 }}
                                  />
                                </LineChart>
                              </ResponsiveContainer>
                            </div>
                          </div>

                          {/* Secondary Line Chart: Rolling Window High Usage Trend Streak (5m / 15m History Toggle) */}
                          {(() => {
                            const latestTrendPoint =
                              highUsageTrendChartHistory[highUsageTrendChartHistory.length - 1];
                            const currentStreak = latestTrendPoint?.streak ?? 0;
                            const isStreakAlert =
                              highUsageTrendEnabled && currentStreak >= trendConsecutiveThreshold;
                            const peakStreakInWindow = highUsageTrendChartHistory.reduce(
                              (max, pt) => Math.max(max, pt.streak),
                              0
                            );
                            const triggerHitsInWindow = highUsageTrendChartHistory.filter(
                              (pt) => pt.alertTriggered
                            ).length;
                            const totalRetained15mCount = energyTrendWindowRef.current.length;
                            return (
                              <div className="rounded-lg bg-slate-950/80 border border-rose-500/25 p-3 space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                  <div className="flex flex-wrap items-center gap-2">
                                    <span className="font-mono font-semibold text-rose-300">
                                      {trendChartWindowMinutes === 15
                                        ? isZh
                                          ? 'High Usage Trend · 15分钟会话历史趋势'
                                          : 'High Usage Trend · 15m Session History'
                                        : isZh
                                          ? 'High Usage Trend · 5分钟滑动窗口连续上升'
                                          : 'High Usage Trend · 5m Rolling Streak'}
                                    </span>
                                    <span
                                      className={`text-[10px] font-mono tabular-nums ${
                                        isStreakAlert
                                          ? 'text-rose-200 font-semibold'
                                          : 'text-slate-300'
                                      }`}
                                    >
                                      {!highUsageTrendEnabled
                                        ? isZh
                                          ? `已关闭 · 连升 ${currentStreak}/${trendConsecutiveThreshold}`
                                          : `Disabled · ${currentStreak}/${trendConsecutiveThreshold}x`
                                        : isZh
                                          ? `连升 ${currentStreak}/${trendConsecutiveThreshold} 次`
                                          : `Streak ${currentStreak}/${trendConsecutiveThreshold}x`}
                                    </span>
                                  </div>

                                  <div
                                    role="group"
                                    aria-label={isZh ? '趋势图表窗口切换' : 'Trend Chart History Window'}
                                    className="inline-flex items-center gap-0.5 rounded-md bg-slate-900 border border-slate-800 p-0.5 shrink-0"
                                  >
                                    <button
                                      type="button"
                                      onClick={() => setTrendChartWindowMinutes(5)}
                                      aria-pressed={trendChartWindowMinutes === 5}
                                      className={`px-2 py-0.5 text-[10px] font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400 ${
                                        trendChartWindowMinutes === 5
                                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50 font-semibold'
                                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                      }`}
                                    >
                                      {isZh ? '5m 滚动' : '5m Rolling'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => setTrendChartWindowMinutes(15)}
                                      aria-pressed={trendChartWindowMinutes === 15}
                                      className={`px-2 py-0.5 text-[10px] font-mono rounded transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-rose-400 ${
                                        trendChartWindowMinutes === 15
                                          ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50 font-semibold'
                                          : 'text-slate-400 hover:text-slate-200 border border-transparent'
                                      }`}
                                    >
                                      {isZh ? '15m 历史' : '15m History'}
                                    </button>
                                  </div>
                                </div>

                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono text-slate-400 tabular-nums">
                                  <div className="flex flex-wrap items-center gap-1.5 text-slate-400">
                                    <span>
                                      {isZh
                                        ? `${highUsageTrendChartHistory.length} 采样`
                                        : `${highUsageTrendChartHistory.length} pts`}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {isZh ? `峰值 ${peakStreakInWindow}x` : `Peak ${peakStreakInWindow}x`}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span>
                                      {isZh
                                        ? `触发 ${triggerHitsInWindow} 次`
                                        : `${triggerHitsInWindow} alert${triggerHitsInWindow === 1 ? '' : 's'}`}
                                    </span>
                                    <span aria-hidden="true">·</span>
                                    <span className="text-slate-300">
                                      {isZh
                                        ? `灵敏度 Δ>=+${trendMinDelta.toFixed(2)}`
                                        : `Min Δ>=+${trendMinDelta.toFixed(2)}`}
                                    </span>
                                  </div>
                                  <div className="flex flex-wrap items-center gap-3">
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2.5 h-0.5 bg-rose-400" />
                                      {isZh ? '连续上升计数' : 'Increase Streak'}
                                    </span>
                                    <span className="inline-flex items-center gap-1">
                                      <span className="w-2.5 h-0 border-t border-dashed border-sky-400" />
                                      {isZh ? '原始功耗分' : 'Energy Score'}
                                    </span>
                                  </div>
                                </div>

                                {highUsageTrendChartHistory.length === 0 ? (
                                  <div className="w-full h-44 flex flex-col items-center justify-center rounded-md border border-dashed border-slate-800 bg-slate-900/40 px-4 text-center space-y-2">
                                    <div className="text-[11px] font-mono text-slate-300">
                                      {isZh
                                        ? `最近 ${trendChartWindowMinutes} 分钟内暂无连续上升趋势采样`
                                        : `No streak samples recorded in the last ${trendChartWindowMinutes} minutes`}
                                    </div>
                                    {trendChartWindowMinutes === 5 && totalRetained15mCount > 0 ? (
                                      <button
                                        type="button"
                                        onClick={() => setTrendChartWindowMinutes(15)}
                                        className="px-2.5 py-1 rounded bg-rose-500/20 hover:bg-rose-500/30 border border-rose-400/40 text-rose-200 text-[10px] font-mono cursor-pointer transition-colors"
                                      >
                                        {isZh
                                          ? `切换至 15m 历史查看 (${totalRetained15mCount} 条)`
                                          : `Switch to 15m History (${totalRetained15mCount} pts)`}
                                      </button>
                                    ) : (
                                      <div className="text-[10px] font-mono text-slate-500">
                                        {isZh
                                          ? '触发查询、账号切换或上方模拟按钮即可实时绘制连升曲线。'
                                          : 'Trigger queries, account switches, or simulator actions above to populate the chart.'}
                                      </div>
                                    )}
                                  </div>
                                ) : (
                                  <div className="w-full h-44">
                                    <ResponsiveContainer width="100%" height="100%">
                                      <LineChart
                                        data={highUsageTrendChartHistory}
                                        margin={{ top: 8, right: 4, left: -18, bottom: 2 }}
                                      >
                                        <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                                        <XAxis
                                          dataKey="time"
                                          minTickGap={trendChartWindowMinutes === 15 ? 26 : 16}
                                          tick={{ fill: '#64748b', fontSize: 10 }}
                                          stroke="#334155"
                                        />
                                        <YAxis
                                          yAxisId="streak"
                                          allowDecimals={false}
                                          domain={[
                                            0,
                                            (dataMax: number) =>
                                              Math.max(
                                                trendConsecutiveThreshold + 1,
                                                4,
                                                Math.ceil(dataMax + 1)
                                              ),
                                          ]}
                                          tick={{ fill: '#fda4af', fontSize: 10 }}
                                          stroke="#4c0519"
                                        />
                                        <YAxis
                                          yAxisId="score"
                                          orientation="right"
                                          domain={[
                                            0,
                                            (dataMax: number) => Math.max(10, Math.ceil(dataMax * 1.15)),
                                          ]}
                                          tick={{ fill: '#7dd3fc', fontSize: 10 }}
                                          stroke="#1e293b"
                                        />
                                        <Tooltip
                                          content={({ active, payload, label }) => {
                                            if (!active || !payload || payload.length === 0) return null;
                                            const pt = payload[0]?.payload as
                                              | TrendWindowChartPoint
                                              | undefined;
                                            if (!pt) return null;
                                            return (
                                              <div className="rounded-lg border border-rose-500/40 bg-slate-950 px-2.5 py-1.5 text-[11px] font-mono shadow-lg tabular-nums">
                                                <div className="text-slate-400">
                                                  {label} · {pt.event} · {trendChartWindowMinutes}m
                                                </div>
                                                <div
                                                  className={
                                                    pt.alertTriggered
                                                      ? 'text-rose-300 font-bold'
                                                      : 'text-rose-200 font-semibold'
                                                  }
                                                >
                                                  Consecutive Streak: {pt.streak}/
                                                  {trendConsecutiveThreshold}x{' '}
                                                  {pt.alertTriggered ? '(HIGH USAGE TREND)' : ''}
                                                </div>
                                                <div className="text-sky-300 text-[10px]">
                                                  Energy Score: {pt.score} (
                                                  {pt.deltaFromPrev >= 0 ? '+' : ''}
                                                  {pt.deltaFromPrev.toFixed(2)} pts)
                                                </div>
                                              </div>
                                            );
                                          }}
                                        />
                                        <ReferenceLine
                                          yAxisId="streak"
                                          y={trendConsecutiveThreshold}
                                          stroke="#fb7185"
                                          strokeDasharray="4 4"
                                          label={{
                                            value: `Alert >= ${trendConsecutiveThreshold}x`,
                                            position: 'insideTopRight',
                                            fill: '#fda4af',
                                            fontSize: 10,
                                          }}
                                        />
                                        <Line
                                          yAxisId="score"
                                          type="monotone"
                                          dataKey="score"
                                          name={isZh ? '能耗评分' : 'Energy Score'}
                                          stroke="#38bdf8"
                                          strokeWidth={1.5}
                                          strokeDasharray="3 3"
                                          dot={false}
                                          isAnimationActive={false}
                                        />
                                        <Line
                                          yAxisId="streak"
                                          type="linear"
                                          dataKey="streak"
                                          name={isZh ? '连续上升次数' : 'Increase Streak'}
                                          stroke="#fb7185"
                                          strokeWidth={2.4}
                                          isAnimationActive={false}
                                          dot={(dotProps) => {
                                            const { cx, cy, index, payload } = dotProps;
                                            if (typeof cx !== 'number' || typeof cy !== 'number') {
                                              return <g key={`trend-empty-${index ?? 0}`} />;
                                            }
                                            const pt = payload as TrendWindowChartPoint | undefined;
                                            const isAlert = Boolean(pt?.alertTriggered);
                                            if (isAlert) {
                                              return (
                                                <g
                                                  key={`trend-alert-dot-${index ?? cx}`}
                                                  className="animate-trend-raw-entrance"
                                                >
                                                  <circle
                                                    cx={cx}
                                                    cy={cy}
                                                    r={7.5}
                                                    fill="none"
                                                    stroke="#fb7185"
                                                    strokeWidth={1.5}
                                                    className="animate-trend-marker-beacon"
                                                  />
                                                  <circle
                                                    cx={cx}
                                                    cy={cy}
                                                    r={4.5}
                                                    fill="#f43f5e"
                                                    stroke="#0f172a"
                                                    strokeWidth={1.5}
                                                  />
                                                </g>
                                              );
                                            }
                                            return (
                                              <circle
                                                key={`trend-dot-${index ?? cx}`}
                                                cx={cx}
                                                cy={cy}
                                                r={3}
                                                fill="#fb7185"
                                                stroke="#0f172a"
                                                strokeWidth={1.5}
                                              />
                                            );
                                          }}
                                          activeDot={{
                                            r: 5.5,
                                            fill: '#f43f5e',
                                            stroke: '#0f172a',
                                            strokeWidth: 1.5,
                                          }}
                                        />
                                      </LineChart>
                                    </ResponsiveContainer>
                                  </div>
                                )}
                              </div>
                            );
                          })()}
                        </div>
                      </div>
                    )}

                    {exportedBatteryReport && (
                      <div className="rounded-lg border border-teal-700/50 bg-slate-950 p-2.5 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="text-[11px] font-mono font-semibold text-teal-300">
                            {isZh ? '能耗统计纯文本报告 (Battery Impact Report)' : 'Energy Usage Statistics Report (.txt)'}
                          </span>
                          <div className="flex flex-wrap items-center gap-1.5">
                            <button
                              type="button"
                              onClick={handleCopyBatteryReport}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                            >
                              {batteryReportCopied ? (
                                <Check className="w-3 h-3 text-emerald-400" />
                              ) : (
                                <Copy className="w-3 h-3" />
                              )}
                              <span>{batteryReportCopied ? (isZh ? '已复制' : 'Copied') : isZh ? '复制报告' : 'Copy'}</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleDownloadBatteryReportTxt}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] rounded bg-teal-900/60 hover:bg-teal-800/70 text-teal-200 border border-teal-700/60 transition-colors cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>.txt</span>
                            </button>
                            <button
                              type="button"
                              onClick={handleDownloadHistoricalImpactCsv}
                              className="inline-flex items-center gap-1 px-2 py-0.5 text-[10px] font-semibold rounded bg-emerald-900/70 hover:bg-emerald-800/80 text-emerald-200 border border-emerald-600/60 transition-colors cursor-pointer"
                            >
                              <Download className="w-3 h-3" />
                              <span>Historical Impact CSV ({energyTimelineCount})</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => setExportedBatteryReport('')}
                              className="px-2 py-0.5 text-[10px] rounded bg-slate-800 hover:bg-slate-700 text-slate-400 border border-slate-700 transition-colors cursor-pointer"
                            >
                              {isZh ? '关闭' : 'Close'}
                            </button>
                          </div>
                        </div>
                        <pre className="text-[10.5px] font-mono text-teal-100 whitespace-pre-wrap break-words max-h-48 overflow-y-auto leading-relaxed">
                          {exportedBatteryReport}
                        </pre>
                      </div>
                    )}
                  </div>

                  {/* Real-Time Thread Pool Visualization Bar (0: Green, 1: Amber, >1: Red) */}
                  {(() => {
                    const maxSlots = 4;
                    const poolTier =
                      activePoolThreads === 0 ? 'idle' : activePoolThreads === 1 ? 'single' : 'burst';
                    const cardTone =
                      poolTier === 'idle'
                        ? 'border-emerald-500/30 bg-emerald-950/20'
                        : poolTier === 'single'
                        ? 'border-amber-500/40 bg-amber-950/25'
                        : 'border-red-500/50 bg-red-950/30';
                    const barFillTone =
                      poolTier === 'idle'
                        ? 'bg-emerald-500 w-full opacity-35'
                        : poolTier === 'single'
                        ? 'bg-amber-500 w-1/4 animate-pulse'
                        : activePoolThreads === 2
                        ? 'bg-red-500 w-2/4 animate-pulse'
                        : activePoolThreads === 3
                        ? 'bg-red-500 w-3/4 animate-pulse'
                        : 'bg-red-500 w-full animate-pulse';
                    const badgeTone =
                      poolTier === 'idle'
                        ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                        : poolTier === 'single'
                        ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                        : 'bg-red-500/20 text-red-300 border-red-500/50';
                    const dotTone =
                      poolTier === 'idle'
                        ? 'bg-emerald-400'
                        : poolTier === 'single'
                        ? 'bg-amber-400 animate-ping'
                        : 'bg-red-400 animate-ping';
                    const statusLabel =
                      poolTier === 'idle'
                        ? isZh
                          ? '0 活跃线程 · 零后台静默空闲'
                          : '0 threads · Zero-Idle'
                        : poolTier === 'single'
                        ? isZh
                          ? '1 活跃线程 · 单线程按需执行'
                          : '1 thread · On-Demand Active'
                        : isZh
                        ? `${activePoolThreads} 活跃线程 · 并发突发负载`
                        : `${activePoolThreads} threads · Concurrent Burst`;

                    return (
                      <div className={`rounded-xl border px-3 py-2.5 transition-colors duration-200 ${cardTone}`}>
                        <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
                          <div className="flex items-center gap-2">
                            <Cpu
                              className={`w-3.5 h-3.5 ${
                                poolTier === 'idle'
                                  ? 'text-emerald-400'
                                  : poolTier === 'single'
                                  ? 'text-amber-400'
                                  : 'text-red-400'
                              }`}
                            />
                            <span className="text-[11px] font-semibold text-slate-200 font-mono">
                              {isZh ? 'Thread Pool · 实时线程池负载' : 'Thread Pool · Real-Time Activity'}
                            </span>
                            <span
                              className={`inline-flex items-center gap-1.5 text-[10px] font-mono font-semibold px-2 py-0.5 rounded border transition-colors ${badgeTone}`}
                            >
                              <span className="relative flex h-1.5 w-1.5">
                                <span className={`absolute inline-flex h-full w-full rounded-full opacity-75 ${dotTone}`} />
                                <span
                                  className={`relative inline-flex rounded-full h-1.5 w-1.5 ${
                                    poolTier === 'idle'
                                      ? 'bg-emerald-400'
                                      : poolTier === 'single'
                                      ? 'bg-amber-400'
                                      : 'bg-red-400'
                                  }`}
                                />
                              </span>
                              {statusLabel}
                            </span>
                          </div>

                          <div className="flex items-center gap-2.5 text-[10px] font-mono text-slate-400">
                            <span className="hidden sm:inline-flex items-center gap-2">
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-xs bg-emerald-500" />0
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-xs bg-amber-500" />1
                              </span>
                              <span className="inline-flex items-center gap-1">
                                <span className="w-2 h-2 rounded-xs bg-red-500" />&gt;1
                              </span>
                            </span>
                            <button
                              type="button"
                              disabled={!isGeminiForeground}
                              onClick={handleSimulateThreadBurst}
                              className="px-2 py-0.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 disabled:cursor-not-allowed text-slate-200 border border-slate-700 transition-colors cursor-pointer"
                            >
                              {isZh ? '并发测试 (2t)' : 'Burst Test (2t)'}
                            </button>
                          </div>
                        </div>

                        {/* Continuous Dynamic Load Bar + Discrete Worker Slots */}
                        <div className="space-y-1.5">
                          <div className="w-full h-2.5 bg-slate-950/90 rounded-md overflow-hidden border border-slate-800/90 p-0.5">
                            <div className={`h-full rounded-sm transition-all duration-200 ${barFillTone}`} />
                          </div>

                          <div className="grid grid-cols-4 gap-1.5">
                            {Array.from({ length: maxSlots }).map((_, idx) => {
                              const isSlotBusy = idx < activePoolThreads;
                              const slotClass = !isSlotBusy
                                ? poolTier === 'idle'
                                  ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-400'
                                  : 'bg-slate-900/90 border-slate-800 text-slate-500'
                                : poolTier === 'single'
                                ? 'bg-amber-500/85 border-amber-400 text-slate-950 font-bold'
                                : 'bg-red-500/85 border-red-400 text-white font-bold';
                              return (
                                <div
                                  key={idx}
                                  className={`h-4 rounded border flex items-center justify-between px-1.5 text-[9px] font-mono transition-all duration-200 ${slotClass}`}
                                >
                                  <span>W{idx + 1}</span>
                                  <span>{isSlotBusy ? 'RUN' : 'IDLE'}</span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {/* Terminal Log Stream Area */}
                  <div className="bg-slate-950 border border-slate-800/80 rounded-xl p-3 max-h-72 overflow-y-auto font-mono text-xs space-y-1.5 shadow-inner">
                    {visibleDevLogs.length === 0 ? (
                      <div className="text-center py-8 text-slate-500 text-xs">
                        {consoleFilter === 'ZERO_GUARD'
                          ? isZh
                            ? '暂无「归零防护已触发」事件记录。点击右上角「模拟 Protobuf 归零防护」即可验证缓存快照时间戳与数值恢复。'
                            : 'No ZERO_GUARD_TRIGGERED events yet. Click "Simulate Protobuf 0% Guard" to inspect cache timestamp & value recovery.'
                          : consoleFilter === 'LINK_ANOMALY'
                          ? isZh
                            ? '暂无「链路异常」事件记录。点击「模拟链路异常 (PB失败/3次空)」即可验证 QuotaHealthMonitor 自动深层清理 Session 缓存槽位。'
                            : 'No LINK_ANOMALY events yet. Click "Simulate Link Anomaly" to inspect QuotaHealthMonitor deep session cleanup.'
                          : consoleFilter === 'BATTERY_IMPACT'
                          ? isZh
                            ? '暂无「功耗与线程 (BATTERY_IMPACT)」事件记录。切换前后台、切号或发送提问即可追踪累计后台唤醒次数与线程池状态迁移。'
                            : 'No BATTERY_IMPACT events yet. Toggle foreground/background, switch accounts, or send a query to monitor cumulative background wakeups & thread-pool states.'
                          : isZh
                          ? '控制台暂无事件记录。在上方切换账号、发送提问或触发模拟按钮以产生事件。'
                          : 'No events logged. Switch accounts, send queries, or click simulation buttons to capture events.'}
                      </div>
                    ) : (
                      visibleDevLogs.map((log) => {
                        const badgeColor =
                          log.eventType === 'LINK_ANOMALY'
                            ? 'bg-red-500/20 text-red-300 border-red-500/40'
                            : log.eventType === 'ZERO_GUARD'
                            ? 'bg-orange-500/20 text-orange-300 border-orange-500/40'
                            : log.eventType === 'APP_OPEN'
                            ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                            : log.eventType === 'QUERY_SENT'
                            ? 'bg-blue-500/15 text-blue-300 border-blue-500/30'
                            : log.eventType === 'ACCOUNT_SWITCH'
                            ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                            : log.eventType === 'BACKGROUND_SLEEP'
                            ? 'bg-purple-500/15 text-purple-300 border-purple-500/30'
                            : log.eventType === 'MANUAL_TAP'
                            ? 'bg-sky-500/15 text-sky-300 border-sky-500/30'
                            : log.eventType === 'FULL_PROTOCOL_SCAN'
                            ? 'bg-cyan-500/20 text-cyan-300 border-cyan-500/40'
                            : log.eventType === 'BATTERY_IMPACT'
                            ? 'bg-teal-500/20 text-teal-300 border-teal-500/40'
                            : 'bg-zinc-700/40 text-zinc-300 border-zinc-600/40';

                        const eventLabel =
                          log.eventType === 'LINK_ANOMALY'
                            ? isZh
                              ? '链路异常'
                              : 'LINK_ANOMALY'
                            : log.eventType === 'ZERO_GUARD'
                            ? isZh
                              ? '归零防护已触发'
                              : 'ZERO_GUARD_TRIGGERED'
                            : log.eventType === 'FULL_PROTOCOL_SCAN'
                            ? isZh
                              ? '全量协议扫描'
                              : 'FULL_PROTOCOL_SCAN'
                            : log.eventType === 'BATTERY_IMPACT'
                            ? isZh
                              ? '功耗与线程'
                              : 'BATTERY_IMPACT'
                            : log.eventType;

                        return (
                          <div
                            key={log.id}
                            className={`flex items-start gap-2.5 py-1 px-1.5 rounded transition-colors ${
                              log.eventType === 'LINK_ANOMALY'
                                ? 'bg-red-950/25 hover:bg-red-950/40'
                                : log.eventType === 'ZERO_GUARD'
                                ? 'bg-orange-950/20 hover:bg-orange-950/35'
                                : log.eventType === 'BATTERY_IMPACT'
                                ? 'bg-teal-950/20 hover:bg-teal-950/35'
                                : 'hover:bg-slate-900/60'
                            }`}
                          >
                            <span className="text-[11px] text-slate-500 shrink-0 select-none">
                              {log.timeMs}
                            </span>

                            <span
                              className={`text-[10px] font-semibold px-1.5 py-0.5 rounded border shrink-0 ${badgeColor}`}
                            >
                              {eventLabel}
                            </span>

                            <span className="text-[11px] text-slate-400 shrink-0 font-mono">
                              [{log.sessionTag}]
                            </span>

                            <span className="text-[11px] text-slate-200 break-words flex-1 leading-relaxed">
                              {isZh ? log.detailZh : log.detailEn}
                            </span>
                          </div>
                        );
                      })
                    )}
                  </div>

                  <div className="px-1 text-[11px] text-slate-500 flex items-center justify-between">
                    <span>
                      {isZh
                        ? '提示：点击上方模拟器的「发送提问」或切换账号，此处将实时展示对应的出站 Hook 拦截流'
                        : 'Tip: Click "Send Query" or switch Google accounts above to see real-time outbound hook interceptions'}
                    </span>
                    <span className="font-mono">QuotaCoreEngine v2.1.58</span>
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

          {activeView === 'trend_analysis' && (
            <div className="space-y-5">
              {/* Top Header & Quick Simulation Controls */}
              <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-rose-500 shrink-0" />
                    <h1 className="text-sm font-bold text-slate-900">
                      {isZh
                        ? 'Trend Analysis · 高功耗趋势叠加与事件关联视图'
                        : 'Trend Analysis · Trigger Overlay & App Event Correlation'}
                    </h1>
                    <span
                      className={`text-[10px] font-mono px-1.5 py-0.5 rounded border font-semibold ${
                        highUsageTrendEnabled
                          ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                          : 'bg-slate-100 text-slate-600 border-slate-300'
                      }`}
                    >
                      {highUsageTrendEnabled
                        ? isZh
                          ? '告警已启用'
                          : 'ALERTS ENABLED'
                        : isZh
                          ? '告警已全局关闭'
                          : 'ALERTS DISABLED'}
                    </span>
                    {trendLastAutoRefreshAtMs && (
                      <span className="text-[10px] font-mono text-slate-400 tabular-nums">
                        {isZh ? '同步于 ' : 'Synced '}
                        {formatFullTimestampMs(new Date(trendLastAutoRefreshAtMs))}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-slate-500">
                    {isZh
                      ? '将 High Usage Trend 触发标记与连升区间直接叠加在全量能耗时间线上，快速验证连升趋势是否由特定应用事件触发。'
                      : 'Overlays High Usage Trend trigger markers and streak corridors directly onto the full energy timeline to correlate spikes with app events.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center rounded-lg border border-slate-200 bg-slate-50 overflow-hidden">
                    <button
                      type="button"
                      role="switch"
                      aria-checked={trendAutoRefreshEnabled}
                      onClick={() => {
                        const next = !trendAutoRefreshEnabled;
                        setTrendAutoRefreshEnabled(next);
                        if (next) {
                          syncTrendOccurrencesFromTimeline('manual');
                        }
                      }}
                      title={
                        isZh
                          ? '开启后在 Trend Analysis 视图激活期间每 60 秒自动从底层时间线刷新触发列表'
                          : 'Periodically update occurrences from timeline data every 60s while Trend Analysis is active'
                      }
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 text-xs font-mono font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                        trendAutoRefreshEnabled
                          ? 'bg-teal-50 text-teal-800 hover:bg-teal-100'
                          : 'bg-slate-50 text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <RefreshCw
                        className={`w-3.5 h-3.5 ${
                          trendAutoRefreshEnabled ? 'text-teal-600' : 'text-slate-400'
                        }`}
                      />
                      <span>
                        {isZh
                          ? `自动刷新 60s: ${trendAutoRefreshEnabled ? '开' : '关'}`
                          : `Auto-refresh (60s): ${trendAutoRefreshEnabled ? 'ON' : 'OFF'}`}
                      </span>
                    </button>
                    <button
                      type="button"
                      onClick={() => syncTrendOccurrencesFromTimeline('manual')}
                      title={
                        isZh
                          ? '立即从底层能耗时间线同步触发列表'
                          : 'Refresh occurrence list from timeline data now'
                      }
                      className="px-2 py-1.5 border-l border-slate-200 bg-white hover:bg-slate-100 text-slate-600 hover:text-slate-900 text-xs font-mono transition-colors whitespace-nowrap cursor-pointer"
                    >
                      {isZh ? '刷新' : 'Sync'}
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={handleSimulateHighUsageTrend}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-lg bg-rose-600 hover:bg-rose-500 text-white transition-colors cursor-pointer"
                  >
                    <TrendingUp className="w-3.5 h-3.5" />
                    <span>{isZh ? '模拟 5m 趋势触发' : 'Simulate 5m Trend'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSimulateEnergyJitterTest}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 transition-colors cursor-pointer"
                  >
                    <span>{isZh ? '抖动滤波测试' : 'Jitter Test'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSimulateHighBatteryImpact}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 transition-colors cursor-pointer"
                  >
                    <span>{isZh ? '模拟高能耗冲击' : 'Simulate High Load'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveView('simulator')}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-lg bg-slate-900 hover:bg-slate-800 text-white transition-colors cursor-pointer"
                  >
                    <Smartphone className="w-3.5 h-3.5" />
                    <span>{isZh ? '返回模拟器' : 'Back to Simulator'}</span>
                  </button>
                </div>
              </div>

              {/* KPI Summary Strip */}
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-3">
                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-2">
                  <div className="text-[11px] font-medium text-slate-500">
                    {isZh ? '时间线采样总集' : 'Energy Timeline Samples'}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xl font-bold font-mono text-slate-900 tabular-nums">
                      {trendAnalysisDateRange === 'ALL'
                        ? trendAnalysisModel.points.length
                        : `${trendAnalysisModel.points.length}/${trendAnalysisModel.totalTimelineCount}`}
                    </span>
                    <span className="text-[11px] font-mono text-teal-600 font-semibold">
                      MA({ENERGY_MA_WINDOW_SIZE})={smoothedEnergyScore} · Raw={energyImpactScore}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-rose-200 bg-rose-50/40 p-3.5 shadow-sm lg:col-span-2">
                  <div className="text-[11px] font-medium text-rose-700">
                    {isZh ? '已叠加 Trend 触发次数' : 'Overlaid Trend Triggers'}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-xl font-bold font-mono text-rose-700 tabular-nums">
                      {trendAnalysisModel.rangeOccurrences.length}
                    </span>
                    <span className="text-[11px] font-mono text-rose-600">
                      {isZh
                        ? `${trendAnalysisModel.triggerPointCount} 个时间线标记点`
                        : `${trendAnalysisModel.triggerPointCount} timeline markers`}
                      {trendAuditStatusFilter === 'active' &&
                      trendAnalysisModel.archiveAuditCounts.archived > 0
                        ? isZh
                          ? ` · 已隐藏 ${trendAnalysisModel.archiveAuditCounts.archived} 条归档`
                          : ` · ${trendAnalysisModel.archiveAuditCounts.archived} archived hidden`
                        : ''}
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-2">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-medium text-slate-500">
                      {isZh ? '当前检测规则阈值' : 'Active Detection Rules'}
                    </span>
                    <span className="text-[10px] font-mono text-indigo-600 font-semibold tabular-nums">
                      {isZh
                        ? `冷却 ${formatTrendCooldownLabel(trendNotificationDelaySec)}`
                        : `Delay ${formatTrendCooldownLabel(trendNotificationDelaySec)}`}
                    </span>
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2">
                    <span className="text-sm font-bold font-mono text-slate-900 tabular-nums">
                      &gt;= {trendConsecutiveThreshold}x / 5m
                    </span>
                    <span className="text-[11px] font-mono text-rose-600 font-semibold tabular-nums">
                      Min Δ &gt;= +{trendMinDelta.toFixed(2)} pts
                    </span>
                  </div>
                </div>

                <div className="rounded-xl border border-slate-200 bg-white p-3.5 shadow-sm lg:col-span-2 flex flex-col justify-between">
                  <div className="text-[11px] font-medium text-slate-500">
                    {isZh ? '最高关联应用事件' : 'Top Correlated App Event'}
                  </div>
                  <div className="mt-1 flex items-baseline justify-between gap-2 min-w-0">
                    <span className="text-sm font-bold font-mono text-slate-900 truncate">
                      {trendAnalysisModel.topCorrelatedEvent
                        ? trendAnalysisModel.topCorrelatedEvent.event
                        : isZh
                          ? '暂无上升事件'
                          : 'None yet'}
                    </span>
                    {trendAnalysisModel.topCorrelatedEvent && (
                      <span className="text-[11px] font-mono text-amber-600 shrink-0 font-semibold">
                        +{trendAnalysisModel.topCorrelatedEvent.maxDelta.toFixed(2)} peak Δ
                      </span>
                    )}
                  </div>
                  <div className="mt-1.5 text-[10.5px] font-mono text-slate-500 tabular-nums">
                    {trendAnalysisModel.topCorrelatedEvent
                      ? isZh
                        ? `参与 ${trendAnalysisModel.topCorrelatedEvent.triggerInvolvementCount} 次触发 · ${trendAnalysisModel.topCorrelatedEvent.streakStepCount} 连升步`
                        : `${trendAnalysisModel.topCorrelatedEvent.triggerInvolvementCount} trigger involvements · ${trendAnalysisModel.topCorrelatedEvent.streakStepCount} streak steps`
                      : isZh
                        ? '等待趋势触发样本'
                        : 'Waiting for trend samples'}
                  </div>
                </div>

                {/* New KPI Card: Event-to-Trigger Pearson Correlation Coefficient */}
                {(() => {
                  const primary = trendAnalysisModel.primarySpikeCorrelation;
                  const hasCoef = Boolean(primary && primary.hasValidR);
                  const topDrivers = trendAnalysisModel.eventTriggerCorrelations.slice(0, 4);
                  const strengthBadge = !primary || !primary.hasValidR
                    ? {
                        label: isZh ? '样本不足' : 'Pending',
                        cls: 'bg-slate-100 text-slate-600 border-slate-200',
                      }
                    : primary.strength === 'strong'
                      ? {
                          label: isZh ? '强正相关' : 'Strong Driver',
                          cls: 'bg-rose-100 text-rose-800 border-rose-300',
                        }
                      : primary.strength === 'moderate'
                        ? {
                            label: isZh ? '中等正相关' : 'Moderate Driver',
                            cls: 'bg-amber-100 text-amber-800 border-amber-300',
                          }
                        : primary.strength === 'weak'
                          ? {
                              label: isZh ? '弱正相关' : 'Weak Positive',
                              cls: 'bg-sky-100 text-sky-800 border-sky-300',
                            }
                          : {
                              label: isZh ? '低/负相关' : 'Neutral / Inverse',
                              cls: 'bg-slate-100 text-slate-700 border-slate-300',
                            };

                  return (
                    <div
                      title={
                        isZh
                          ? `基于当前窗口内 ${trendAnalysisModel.points.length} 个时间线采样点计算的 Pearson 相关系数 (r)，衡量特定应用事件与 High Usage Trend 触发尖峰的线性相关性`
                          : `Pearson correlation coefficient (r) across ${trendAnalysisModel.points.length} timeline samples measuring how strongly each app event drives High Usage Trend triggers`
                      }
                      className="rounded-xl border border-indigo-200 bg-gradient-to-br from-indigo-50/55 via-white to-sky-50/40 p-3.5 shadow-sm sm:col-span-2 lg:col-span-4 space-y-2"
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 min-w-0">
                          <Activity className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                          <span className="text-[11px] font-semibold text-indigo-950 truncate">
                            {isZh
                              ? '触发与事件相关系数 (Event–Trigger Pearson r)'
                              : 'Spike Driver Correlation (Event–Trigger Pearson r)'}
                          </span>
                        </div>
                        <span
                          className={`px-1.5 py-0.5 rounded border text-[10px] font-mono font-semibold whitespace-nowrap ${strengthBadge.cls}`}
                        >
                          {strengthBadge.label}
                        </span>
                      </div>

                      {hasCoef && primary ? (
                        <>
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <div className="flex items-baseline gap-2 min-w-0">
                              <span
                                className={`text-xl font-bold font-mono tabular-nums ${
                                  primary.pearsonR >= 0.5
                                    ? 'text-rose-700'
                                    : primary.pearsonR >= 0.25
                                      ? 'text-amber-700'
                                      : primary.pearsonR > 0
                                        ? 'text-indigo-700'
                                        : 'text-slate-700'
                                }`}
                              >
                                r = {primary.pearsonR >= 0 ? '+' : ''}
                                {primary.pearsonR.toFixed(2)}
                              </span>
                              <button
                                type="button"
                                onClick={() =>
                                  setTrendAnalysisEventFilter((prev) =>
                                    prev === primary.event ? 'ALL' : primary.event
                                  )
                                }
                                title={
                                  isZh
                                    ? `点击筛选/高亮 ${primary.event} 事件在时间线上的尖峰`
                                    : `Click to filter timeline chart by ${primary.event}`
                                }
                                className={`px-2 py-0.5 rounded border text-xs font-mono font-bold truncate transition-colors cursor-pointer ${
                                  trendAnalysisEventFilter === primary.event
                                    ? 'bg-indigo-600 border-indigo-600 text-white'
                                    : 'bg-white border-indigo-200 text-indigo-900 hover:bg-indigo-50'
                                }`}
                              >
                                {primary.event}
                              </button>
                            </div>
                            <span className="text-[11px] font-mono text-slate-600 tabular-nums">
                              {isZh
                                ? `命中 ${primary.coTriggerCount}/${trendAnalysisModel.triggerSampleCount} 触发步 · 均增 +${primary.avgTriggerSpikeDelta.toFixed(2)} · 峰值 +${primary.maxDelta.toFixed(2)} pts`
                                : `${primary.coTriggerCount}/${trendAnalysisModel.triggerSampleCount} trigger steps · avg +${primary.avgTriggerSpikeDelta.toFixed(2)} · peak +${primary.maxDelta.toFixed(2)} pts`}
                            </span>
                          </div>

                          {topDrivers.length > 1 && (
                            <div className="flex flex-wrap items-center gap-1.5 pt-1 border-t border-indigo-100/80 text-[10px] font-mono">
                              <span className="text-slate-500 shrink-0">
                                {isZh ? '事件系数对比:' : 'By event:'}
                              </span>
                              {topDrivers.map((item) => {
                                const isActiveFilter = trendAnalysisEventFilter === item.event;
                                const rText = item.hasValidR
                                  ? `${item.pearsonR >= 0 ? '+' : ''}${item.pearsonR.toFixed(2)}`
                                  : '—';
                                return (
                                  <button
                                    key={item.event}
                                    type="button"
                                    onClick={() =>
                                      setTrendAnalysisEventFilter((prev) =>
                                        prev === item.event ? 'ALL' : item.event
                                      )
                                    }
                                    aria-pressed={isActiveFilter}
                                    title={
                                      isZh
                                        ? `${item.event}: Pearson r = ${rText} (${item.coTriggerCount}/${item.sampleCount} 样本处于触发态, 峰值 +${item.maxDelta.toFixed(2)} pts)`
                                        : `${item.event}: Pearson r = ${rText} (${item.coTriggerCount}/${item.sampleCount} samples in trigger spikes, peak +${item.maxDelta.toFixed(2)} pts)`
                                    }
                                    className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border transition-colors tabular-nums cursor-pointer ${
                                      isActiveFilter
                                        ? 'bg-indigo-600 border-indigo-600 text-white font-semibold'
                                        : item.hasValidR && item.pearsonR >= 0.5
                                          ? 'bg-rose-50 border-rose-200 text-rose-800 hover:bg-rose-100'
                                          : item.hasValidR && item.pearsonR >= 0.25
                                            ? 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
                                            : 'bg-white border-slate-200 text-slate-600 hover:bg-slate-100'
                                    }`}
                                  >
                                    <span className="truncate max-w-[130px]">{item.event}</span>
                                    <span className="font-bold">r={rText}</span>
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </>
                      ) : (
                        <div className="flex flex-wrap items-baseline justify-between gap-2 pt-0.5">
                          <span className="text-xl font-bold font-mono text-slate-400 tabular-nums">
                            r = —
                          </span>
                          <span className="text-[11px] font-mono text-slate-500">
                            {isZh
                              ? '需至少 1 次 High Usage Trend 触发及多类应用事件采样后计算 Pearson 相关系数'
                              : 'Requires >=1 active High Usage Trend trigger and multiple distinct app events to compute Pearson r'}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })()}
              </div>

              {/* Trend Analysis Detection Settings & Quick Presets */}
              <div className="rounded-xl border border-slate-200 bg-white px-4 py-3.5 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <TrendingUp className="w-4 h-4 text-rose-600 shrink-0" />
                    <span className="font-bold text-slate-900">
                      {isZh
                        ? '趋势分析检测设置 · 快速灵敏度预设'
                        : 'Trend Analysis Settings · Detection Presets'}
                    </span>
                    <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                      {isZh
                        ? '一键切换激进 / 标准 / 均衡阈值方案，实时同步连升次数与最小增量并持久化'
                        : 'Quick-set Aggressive, Standard, or Balanced thresholds for streak count and minimum delta'}
                    </span>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <span
                      className={`px-2 py-0.5 rounded border font-semibold tabular-nums ${
                        activeTrendPresetId === 'aggressive'
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : activeTrendPresetId === 'standard'
                            ? 'bg-sky-50 border-sky-300 text-sky-800'
                            : activeTrendPresetId === 'balanced'
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                              : 'bg-slate-100 border-slate-300 text-slate-700'
                      }`}
                    >
                      {activeTrendPresetId
                        ? isZh
                          ? `当前预设: ${TREND_THRESHOLD_PRESETS.find((p) => p.id === activeTrendPresetId)?.labelZh}`
                          : `Preset: ${TREND_THRESHOLD_PRESETS.find((p) => p.id === activeTrendPresetId)?.labelEn}`
                        : isZh
                          ? '当前模式: 自定义 (Custom)'
                          : 'Preset: Custom'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setHighUsageTrendEnabled((v) => !v)}
                      aria-pressed={highUsageTrendEnabled}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded border font-semibold transition-colors cursor-pointer ${
                        highUsageTrendEnabled
                          ? 'bg-rose-600 border-rose-600 text-white hover:bg-rose-500'
                          : 'bg-slate-100 border-slate-300 text-slate-600 hover:bg-slate-200'
                      }`}
                    >
                      <span
                        className={`w-1.5 h-1.5 rounded-full ${
                          highUsageTrendEnabled ? 'bg-white' : 'bg-slate-400'
                        }`}
                      />
                      <span>
                        {highUsageTrendEnabled
                          ? isZh ? '趋势检测: 开' : 'Detection: ON'
                          : isZh ? '趋势检测: 关' : 'Detection: OFF'}
                      </span>
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
                  {TREND_THRESHOLD_PRESETS.map((preset) => {
                    const isActive = activeTrendPresetId === preset.id;
                    const activeCardClasses =
                      preset.id === 'aggressive'
                        ? 'border-rose-400 bg-rose-50/75 ring-1 ring-rose-300/60'
                        : preset.id === 'balanced'
                          ? 'border-emerald-400 bg-emerald-50/75 ring-1 ring-emerald-300/60'
                          : 'border-sky-400 bg-sky-50/75 ring-1 ring-sky-300/60';
                    const activeBadgeClasses =
                      preset.id === 'aggressive'
                        ? 'bg-rose-600 text-white'
                        : preset.id === 'balanced'
                          ? 'bg-emerald-600 text-white'
                          : 'bg-sky-600 text-white';

                    return (
                      <button
                        key={preset.id}
                        type="button"
                        onClick={() => handleApplyTrendPreset(preset)}
                        aria-pressed={isActive}
                        className={`rounded-lg border p-3 text-left transition-colors cursor-pointer space-y-1.5 ${
                          isActive
                            ? activeCardClasses
                            : 'border-slate-200 bg-slate-50/60 hover:bg-slate-100/80 hover:border-slate-300'
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-bold text-slate-900">
                            {isZh ? preset.labelZh : preset.labelEn}
                          </span>
                          {isActive ? (
                            <span
                              className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded text-[9.5px] font-mono font-bold ${activeBadgeClasses}`}
                            >
                              <Check className="w-2.5 h-2.5" />
                              <span>{isZh ? '已激活' : 'ACTIVE'}</span>
                            </span>
                          ) : (
                            <span className="text-[10px] font-mono text-slate-400">
                              {isZh ? '点击应用' : 'Apply'}
                            </span>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono tabular-nums">
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-slate-800 font-semibold">
                            {isZh
                              ? `连升 >= ${preset.streakThreshold}x`
                              : `Streak >= ${preset.streakThreshold}x`}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-rose-700 font-semibold">
                            Min Δ &gt;= +{preset.minDelta.toFixed(2)} pts
                          </span>
                        </div>

                        <p className="text-[11px] text-slate-600 leading-snug">
                          {isZh ? preset.descZh : preset.descEn}
                        </p>
                      </button>
                    );
                  })}
                </div>

                <div className="pt-2.5 border-t border-slate-100 grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {isZh ? '连升次数阈值 (Streak Threshold)' : 'Streak Count Threshold'}
                      </span>
                      <span className="font-mono font-bold text-rose-600 tabular-nums">
                        &gt;= {trendConsecutiveThreshold}x / 5m
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {TREND_CONSECUTIVE_MIN}
                      </span>
                      <input
                        type="range"
                        min={TREND_CONSECUTIVE_MIN}
                        max={TREND_CONSECUTIVE_MAX}
                        step={1}
                        value={trendConsecutiveThreshold}
                        onChange={(e) => {
                          setTrendConsecutiveThreshold(
                            clampTrendConsecutiveThreshold(Number(e.target.value))
                          );
                          setSelectedTrendTriggerId(null);
                        }}
                        aria-label="Trend Analysis Streak Count Threshold"
                        className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none accent-rose-600 cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        {TREND_CONSECUTIVE_MAX}
                      </span>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2 text-[11px]">
                      <span className="font-semibold text-slate-700">
                        {isZh ? '最小得分增量 (Minimum Delta)' : 'Minimum Delta (Noise Floor)'}
                      </span>
                      <span className="font-mono font-bold text-rose-600 tabular-nums">
                        &gt;= +{trendMinDelta.toFixed(2)} pts
                      </span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        +{TREND_MIN_DELTA_MIN.toFixed(2)}
                      </span>
                      <input
                        type="range"
                        min={TREND_MIN_DELTA_MIN}
                        max={TREND_MIN_DELTA_MAX}
                        step={TREND_MIN_DELTA_STEP}
                        value={trendMinDelta}
                        onChange={(e) => {
                          setTrendMinDelta(clampTrendMinDelta(Number(e.target.value)));
                          setSelectedTrendTriggerId(null);
                        }}
                        aria-label="Trend Analysis Minimum Delta Threshold"
                        className="w-full h-1.5 bg-slate-200 rounded-lg appearance-none accent-rose-600 cursor-pointer"
                      />
                      <span className="text-[10px] font-mono text-slate-400 shrink-0">
                        +{TREND_MIN_DELTA_MAX.toFixed(1)}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              {/* Confidence Level & Streak Duration Filter Bar */}
              {(() => {
                const allConfSelected =
                  trendConfidenceFilter.high &&
                  trendConfidenceFilter.medium &&
                  trendConfidenceFilter.low;
                const allDurationSelected =
                  trendStreakDurationFilter.short &&
                  trendStreakDurationFilter.medium &&
                  trendStreakDurationFilter.long;
                const toggleConfidenceLevel = (level: 'high' | 'medium' | 'low') => {
                  setTrendConfidenceFilter((prev) => ({
                    ...prev,
                    [level]: !prev[level],
                  }));
                  setSelectedTrendTriggerId(null);
                };
                const toggleStreakDurationTier = (tier: 'short' | 'medium' | 'long') => {
                  setTrendStreakDurationFilter((prev) => ({
                    ...prev,
                    [tier]: !prev[tier],
                  }));
                  setSelectedTrendTriggerId(null);
                };
                return (
                  <div className="rounded-xl border border-slate-200 bg-white px-4 py-2.5 shadow-sm space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <ShieldCheck className="w-4 h-4 text-slate-700 shrink-0" />
                        <span className="font-semibold text-slate-900">
                          {isZh ? '置信度筛选 (Confidence)' : 'Confidence Filter'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                          {isZh
                            ? '按置信度过滤高 (>=80%) / 中 (55-79%) / 低 (<55%) 趋势触发'
                            : 'Toggle High (>=80%), Medium (55-79%), and Low (<55%) confidence triggers'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => {
                            setTrendConfidenceFilter({ high: true, medium: true, low: true });
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={allConfSelected}
                          className={`px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            allConfSelected
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '全部' : 'All'} ({trendAnalysisModel.statusFilteredCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleConfidenceLevel('high')}
                          aria-pressed={trendConfidenceFilter.high}
                          title={
                            isZh
                              ? '切换显示高置信度触发 (>=80%)'
                              : 'Toggle High Confidence triggers (>=80%)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendConfidenceFilter.high
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-800 hover:bg-emerald-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              trendConfidenceFilter.high ? 'bg-emerald-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '高 (>=80%)' : 'High (>=80%)'} (
                            {trendAnalysisModel.confidenceCounts.high})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleConfidenceLevel('medium')}
                          aria-pressed={trendConfidenceFilter.medium}
                          title={
                            isZh
                              ? '切换显示中等置信度触发 (55-79%)'
                              : 'Toggle Medium Confidence triggers (55-79%)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendConfidenceFilter.medium
                              ? 'bg-yellow-50 border-yellow-400 text-yellow-800 hover:bg-yellow-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              trendConfidenceFilter.medium ? 'bg-yellow-400' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '中 (55-79%)' : 'Medium (55-79%)'} (
                            {trendAnalysisModel.confidenceCounts.medium})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleConfidenceLevel('low')}
                          aria-pressed={trendConfidenceFilter.low}
                          title={
                            isZh
                              ? '切换显示低置信度触发 (<55%)'
                              : 'Toggle Low Confidence triggers (<55%)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendConfidenceFilter.low
                              ? 'bg-red-50 border-red-400 text-red-800 hover:bg-red-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-2 h-2 rounded-full shrink-0 ${
                              trendConfidenceFilter.low ? 'bg-red-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '低 (<55%)' : 'Low (<55%)'} (
                            {trendAnalysisModel.confidenceCounts.low})
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Clock className="w-4 h-4 text-indigo-600 shrink-0" />
                        <span className="font-semibold text-slate-900">
                          {isZh ? '连升持续时长筛选 (Streak Duration)' : 'Streak Duration Filter'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                          {isZh
                            ? '按 streakDurationMs 区分瞬时突增 (<10s) 与持续升温 (>=60s)'
                            : 'Focus on transient (<10s) vs. sustained (>=60s) trends'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => {
                            setTrendStreakDurationFilter({
                              short: true,
                              medium: true,
                              long: true,
                            });
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={allDurationSelected}
                          className={`px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            allDurationSelected
                              ? 'bg-slate-900 border-slate-900 text-white'
                              : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '全部' : 'All'} ({trendAnalysisModel.confidenceFilteredCount})
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStreakDurationTier('short')}
                          aria-pressed={trendStreakDurationFilter.short}
                          title={
                            isZh
                              ? '切换显示瞬时短连升 (<10s, streakDurationMs < 10,000)'
                              : 'Toggle Short / transient streaks (<10s)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendStreakDurationFilter.short
                              ? 'bg-sky-50 border-sky-400 text-sky-800 hover:bg-sky-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-3 rounded-xs shrink-0 ${
                              trendStreakDurationFilter.short ? 'bg-sky-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '短时 <10s' : 'Short <10s'} (
                            {trendAnalysisModel.streakDurationCounts.short})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStreakDurationTier('medium')}
                          aria-pressed={trendStreakDurationFilter.medium}
                          title={
                            isZh
                              ? '切换显示中等持续时长 (10s–60s)'
                              : 'Toggle Medium streaks (10s–60s)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendStreakDurationFilter.medium
                              ? 'bg-indigo-50 border-indigo-400 text-indigo-800 hover:bg-indigo-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-3 rounded-xs shrink-0 ${
                              trendStreakDurationFilter.medium ? 'bg-indigo-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '中时 10–60s' : 'Medium 10–60s'} (
                            {trendAnalysisModel.streakDurationCounts.medium})
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => toggleStreakDurationTier('long')}
                          aria-pressed={trendStreakDurationFilter.long}
                          title={
                            isZh
                              ? '切换显示长时持续趋势 (>=60s)'
                              : 'Toggle Long / sustained streaks (>=60s)'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendStreakDurationFilter.long
                              ? 'bg-rose-50 border-rose-400 text-rose-800 hover:bg-rose-100'
                              : 'bg-slate-50 border-slate-200 text-slate-400 line-through hover:text-slate-600'
                          }`}
                        >
                          <span
                            className={`w-1.5 h-3 rounded-xs shrink-0 ${
                              trendStreakDurationFilter.long ? 'bg-rose-500' : 'bg-slate-300'
                            }`}
                          />
                          <span>
                            {isZh ? '长时 >=60s' : 'Long >=60s'} (
                            {trendAnalysisModel.streakDurationCounts.long})
                          </span>
                        </button>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
                      <div className="flex flex-wrap items-center gap-2 text-xs">
                        <Archive className="w-4 h-4 text-slate-700 shrink-0" />
                        <span className="font-semibold text-slate-900">
                          {isZh ? '历史归档过滤 (>24h Archived)' : 'Archived Entries Filter (>24h)'}
                        </span>
                        <span className="text-[11px] font-mono text-slate-500 hidden sm:inline">
                          {isZh
                            ? '超过 24 小时自动转为 archived 留存审计，切换在趋势分析视图中显示或隐藏'
                            : 'Entries >24h auto-archive for audit; toggle to show or hide across Trend Analysis'}
                        </span>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono">
                        <button
                          type="button"
                          onClick={() => {
                            setTrendAuditStatusFilter((prev) =>
                              prev === 'active' ? 'ALL' : 'active'
                            );
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={trendAuditStatusFilter === 'active'}
                          title={
                            trendAuditStatusFilter === 'active'
                              ? isZh
                                ? '当前已隐藏 >24h 归档条目；点击恢复显示全部归档记录'
                                : 'Archived (>24h) entries are hidden; click to view them'
                              : isZh
                                ? '点击隐藏 >24h 已归档条目，仅查看活跃触发记录'
                                : 'Click to hide archived (>24h) entries and show only active triggers'
                          }
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendAuditStatusFilter === 'active'
                              ? 'bg-amber-50 border-amber-400 text-amber-900 hover:bg-amber-100'
                              : 'bg-slate-100 border-slate-300 text-slate-800 hover:bg-slate-200'
                          }`}
                        >
                          {trendAuditStatusFilter === 'active' ? (
                            <EyeOff className="w-3.5 h-3.5 text-amber-700 shrink-0" />
                          ) : (
                            <Eye className="w-3.5 h-3.5 text-slate-700 shrink-0" />
                          )}
                          <span>
                            {trendAuditStatusFilter === 'active'
                              ? isZh
                                ? `已隐藏归档 (${trendAnalysisModel.archiveAuditCounts.archived})`
                                : `Hide Archived: ON (${trendAnalysisModel.archiveAuditCounts.archived})`
                              : isZh
                                ? `显示归档 (${trendAnalysisModel.archiveAuditCounts.archived})`
                                : `Show Archived (${trendAnalysisModel.archiveAuditCounts.archived})`}
                          </span>
                        </button>

                        <div className="inline-flex items-center rounded-md border border-slate-200 bg-slate-50 p-0.5">
                          <button
                            type="button"
                            onClick={() => {
                              setTrendAuditStatusFilter('ALL');
                              setSelectedTrendTriggerId(null);
                            }}
                            aria-pressed={trendAuditStatusFilter === 'ALL'}
                            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                              trendAuditStatusFilter === 'ALL'
                                ? 'bg-slate-900 text-white font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {isZh ? '全部' : 'All'} ({trendAnalysisModel.archiveAuditCounts.total})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTrendAuditStatusFilter('active');
                              setSelectedTrendTriggerId(null);
                            }}
                            aria-pressed={trendAuditStatusFilter === 'active'}
                            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                              trendAuditStatusFilter === 'active'
                                ? 'bg-emerald-600 text-white font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {isZh ? '仅活跃' : 'Active'} ({trendAnalysisModel.archiveAuditCounts.active})
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setTrendAuditStatusFilter('archived');
                              setSelectedTrendTriggerId(null);
                            }}
                            aria-pressed={trendAuditStatusFilter === 'archived'}
                            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                              trendAuditStatusFilter === 'archived'
                                ? 'bg-slate-700 text-white font-semibold'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {isZh ? '仅归档' : 'Archived Only'} ({trendAnalysisModel.archiveAuditCounts.archived})
                          </button>
                        </div>

                        <button
                          type="button"
                          disabled={highUsageTrendOccurrences.length === 0}
                          onClick={() => syncTrendOccurrenceArchiveStatuses('manual')}
                          title={
                            isZh
                              ? '立即检查并同步状态：将超过 24 小时的记录自动移入 archived 审计保留状态'
                              : 'Run archive status sync now: move entries older than 24h to archived status for audit retention'
                          }
                          className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-md border font-semibold transition-colors whitespace-nowrap shrink-0 ${
                            highUsageTrendOccurrences.length === 0
                              ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                              : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 cursor-pointer'
                          }`}
                        >
                          <Archive className="w-3 h-3 text-slate-600 shrink-0" />
                          <span>{isZh ? '同步归档状态' : 'Sync Archive'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Main Overlaid Timeline Chart Card */}
              <div className="rounded-xl border border-slate-800 bg-slate-950 text-slate-100 p-4 shadow-sm space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-xs font-mono font-bold text-rose-300">
                        {isZh
                          ? 'Energy Timeline × High Usage Trend 触发叠加曲线'
                          : 'Energy Timeline × High Usage Trend Overlay'}
                      </span>
                      {trendAnalysisDateRange !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setTrendAnalysisDateRange('ALL')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-teal-500/20 border border-teal-400/40 text-teal-200 text-[10px] font-mono hover:bg-teal-500/30 cursor-pointer"
                        >
                          <span>
                            {trendAnalysisDateRange === '1H'
                              ? isZh
                                ? '时间范围: 最近 1 小时'
                                : 'Range: Last 1H'
                              : trendAnalysisDateRange === '6H'
                                ? isZh
                                  ? '时间范围: 最近 6 小时'
                                  : 'Range: Last 6H'
                                : isZh
                                  ? '时间范围: 最近 24 小时'
                                  : 'Range: Last 24H'}
                          </span>
                          <span>×</span>
                        </button>
                      )}
                      {(!trendConfidenceFilter.high ||
                        !trendConfidenceFilter.medium ||
                        !trendConfidenceFilter.low) && (
                        <button
                          type="button"
                          onClick={() =>
                            setTrendConfidenceFilter({ high: true, medium: true, low: true })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-200 text-[10px] font-mono hover:bg-emerald-500/30 cursor-pointer"
                        >
                          <span>
                            {isZh ? '置信度: ' : 'Confidence: '}
                            {[
                              trendConfidenceFilter.high ? (isZh ? '高' : 'High') : null,
                              trendConfidenceFilter.medium ? (isZh ? '中' : 'Med') : null,
                              trendConfidenceFilter.low ? (isZh ? '低' : 'Low') : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || (isZh ? '无' : 'None')}
                          </span>
                          <span>×</span>
                        </button>
                      )}
                      {(!trendStreakDurationFilter.short ||
                        !trendStreakDurationFilter.medium ||
                        !trendStreakDurationFilter.long) && (
                        <button
                          type="button"
                          onClick={() =>
                            setTrendStreakDurationFilter({
                              short: true,
                              medium: true,
                              long: true,
                            })
                          }
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-indigo-500/20 border border-indigo-400/40 text-indigo-200 text-[10px] font-mono hover:bg-indigo-500/30 cursor-pointer"
                        >
                          <span>
                            {isZh ? '时长: ' : 'Duration: '}
                            {[
                              trendStreakDurationFilter.short ? (isZh ? '短' : 'Short') : null,
                              trendStreakDurationFilter.medium ? (isZh ? '中' : 'Med') : null,
                              trendStreakDurationFilter.long ? (isZh ? '长' : 'Long') : null,
                            ]
                              .filter(Boolean)
                              .join(' · ') || (isZh ? '无' : 'None')}
                          </span>
                          <span>×</span>
                        </button>
                      )}
                      {trendAnalysisEventFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setTrendAnalysisEventFilter('ALL')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-500/20 border border-sky-400/40 text-sky-200 text-[10px] font-mono hover:bg-sky-500/30 cursor-pointer"
                        >
                          <span>
                            {isZh ? `聚焦事件: ${trendAnalysisEventFilter}` : `Focus: ${trendAnalysisEventFilter}`}
                          </span>
                          <span>×</span>
                        </button>
                      )}
                      {selectedTrendTriggerId && (
                        <button
                          type="button"
                          onClick={() => setSelectedTrendTriggerId(null)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-500/20 border border-rose-400/40 text-rose-200 text-[10px] font-mono hover:bg-rose-500/30 cursor-pointer"
                        >
                          <span>{isZh ? '清除选中触发区间' : 'Clear Selected Trigger'}</span>
                          <span>×</span>
                        </button>
                      )}
                    </div>
                    <div className="text-[11px] font-mono text-slate-400">
                      {isZh
                        ? '玫瑰红垂直虚线与阴影带标示触发的 High Usage Trend 连升区间；将鼠标悬停到样本点可查看对应 App Event 与增量。'
                        : 'Rose vertical markers and shaded corridors pinpoint High Usage Trend streaks; hover any sample to inspect the triggering app event and delta.'}
                    </div>
                  </div>

                  {/* Overlay Layer Toggles, Date Range & App Event Filter */}
                  <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
                    <label className="inline-flex items-center gap-1.5 text-slate-300">
                      <Clock className="w-3.5 h-3.5 text-teal-400" />
                      <select
                        aria-label={isZh ? '趋势分析时间范围筛选' : 'Trend Analysis Date Range Filter'}
                        value={trendAnalysisDateRange}
                        onChange={(e) => {
                          setTrendAnalysisDateRange(
                            e.target.value as '1H' | '6H' | '24H' | 'ALL'
                          );
                          setSelectedTrendTriggerId(null);
                          setSelectedHeatmapHour(null);
                        }}
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-teal-400 cursor-pointer"
                      >
                        <option value="1H">{isZh ? '最近 1H (Last 1H)' : 'Last 1H'}</option>
                        <option value="6H">{isZh ? '最近 6H (Last 6H)' : 'Last 6H'}</option>
                        <option value="24H">{isZh ? '最近 24H (Last 24H)' : 'Last 24H'}</option>
                        <option value="ALL">{isZh ? '全部时间 (All Time)' : 'All Time'}</option>
                      </select>
                    </label>

                    <label className="inline-flex items-center gap-1.5 text-slate-300">
                      <Filter className="w-3.5 h-3.5 text-sky-400" />
                      <select
                        aria-label={isZh ? '筛选关联应用事件' : 'Filter App Event Overlay'}
                        value={trendAnalysisEventFilter}
                        onChange={(e) => setTrendAnalysisEventFilter(e.target.value)}
                        className="rounded border border-slate-700 bg-slate-900 px-2 py-1 text-[11px] text-slate-100 focus:outline-none focus:border-sky-400 cursor-pointer"
                      >
                        <option value="ALL">
                          {isZh ? '全部应用事件 (All Events)' : 'All App Events'}
                        </option>
                        {trendAnalysisModel.distinctEvents.map((ev) => (
                          <option key={ev} value={ev}>
                            {ev}
                          </option>
                        ))}
                        {trendAnalysisEventFilter !== 'ALL' &&
                          !trendAnalysisModel.distinctEvents.includes(trendAnalysisEventFilter) && (
                            <option value={trendAnalysisEventFilter}>
                              {trendAnalysisEventFilter}
                            </option>
                          )}
                      </select>
                    </label>

                    <button
                      type="button"
                      onClick={() => setTrendAnalysisShowRaw((v) => !v)}
                      className={`px-2 py-1 rounded border transition-colors cursor-pointer ${
                        trendAnalysisShowRaw
                          ? 'bg-sky-500/20 border-sky-400/50 text-sky-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      Raw Score
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendAnalysisShowStreak((v) => !v)}
                      className={`px-2 py-1 rounded border transition-colors cursor-pointer ${
                        trendAnalysisShowStreak
                          ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {isZh ? '连升曲线' : 'Streak Axis'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendAnalysisShowCorridors((v) => !v)}
                      className={`px-2 py-1 rounded border transition-colors cursor-pointer ${
                        trendAnalysisShowCorridors
                          ? 'bg-amber-500/20 border-amber-400/50 text-amber-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {isZh ? '触发阴影带' : 'Trigger Corridors'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTrendAnalysisShowFreqMa((v) => !v)}
                      title={
                        isZh
                          ? '叠加显示 High Usage Trend 触发频率移动平均趋势线，用于识别尖峰聚类区间'
                          : 'Toggle moving-average frequency trend line of High Usage Trend triggers to visualize spike clustering'
                      }
                      className={`px-2 py-1 rounded border transition-colors cursor-pointer ${
                        trendAnalysisShowFreqMa
                          ? 'bg-violet-500/20 border-violet-400/50 text-violet-200'
                          : 'bg-slate-900 border-slate-700 text-slate-400'
                      }`}
                    >
                      {isZh ? '触发频率均线' : 'Trigger Freq MA'}
                    </button>
                  </div>
                </div>

                {/* Legend */}
                <div className="flex flex-wrap items-center gap-4 text-[10.5px] font-mono text-slate-400 border-b border-slate-800/80 pb-2">
                  <span className="inline-flex items-center gap-1.5">
                    <span className="w-3 h-0.5 bg-teal-400" />
                    {isZh ? `MA(${ENERGY_MA_WINDOW_SIZE}) 滤波分` : `MA(${ENERGY_MA_WINDOW_SIZE}) Filtered`}
                  </span>
                  {trendAnalysisShowRaw && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0 border-t border-dashed border-sky-400" />
                      {isZh ? '原始功耗分 (Raw)' : 'Raw Energy Score'}
                    </span>
                  )}
                  {trendAnalysisShowStreak && (
                    <span className="inline-flex items-center gap-1.5">
                      <span className="w-3 h-0.5 bg-rose-400" />
                      {isZh ? '连升计数 (Streak)' : 'Consecutive Streak'}
                    </span>
                  )}
                  {trendAnalysisShowFreqMa && (
                    <span className="inline-flex items-center gap-1.5 text-violet-300">
                      <span className="w-3.5 h-0 border-t-2 border-dashed border-violet-400" />
                      {isZh
                        ? `触发频率 MA(5) 聚类趋势${trendAnalysisModel.peakTriggerFreqMaPct > 0 ? ` (峰值 ${trendAnalysisModel.peakTriggerFreqMaPct.toFixed(1)}%)` : ''}`
                        : `Trigger Freq MA(5) Cluster${trendAnalysisModel.peakTriggerFreqMaPct > 0 ? ` (Peak ${trendAnalysisModel.peakTriggerFreqMaPct.toFixed(1)}%)` : ''}`}
                    </span>
                  )}
                  <span className="inline-flex items-center gap-1.5 text-rose-300">
                    <span className="w-3.5 h-0 border-t-2 border-dashed border-rose-400" />
                    {isZh
                      ? `连升触发基准线 (>=${trendConsecutiveThreshold}x)`
                      : `Streak Threshold (>=${trendConsecutiveThreshold}x)`}
                  </span>
                  <span className="inline-flex items-center gap-1.5">
                    <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-rose-600 text-white border border-rose-300/70 text-[9px] font-bold leading-none">
                      <AlertTriangle className="w-2.5 h-2.5 text-amber-200 shrink-0" />
                      <span>!</span>
                    </span>
                    {isZh
                      ? 'High Usage Trend 触发数据点（点击可定位事件链路）'
                      : 'Alert Triggered Point Badge (click to highlight trail)'}
                  </span>
                  {trendAnalysisEventFilter !== 'ALL' && (
                    <span className="inline-flex items-center gap-1.5 text-sky-300">
                      <span className="w-2.5 h-2.5 rounded-full bg-sky-400 border border-slate-950" />
                      {isZh ? `匹配事件: ${trendAnalysisEventFilter}` : `Matched: ${trendAnalysisEventFilter}`}
                    </span>
                  )}
                </div>

                {/* Main ComposedChart */}
                {trendAnalysisModel.points.length === 0 ? (
                  <div className="w-full h-80 flex flex-col items-center justify-center rounded-lg border border-dashed border-slate-800 bg-slate-900/50 text-center p-6 space-y-2">
                    <div className="text-xs font-mono font-semibold text-slate-200">
                      {isZh
                        ? '所选时间范围内暂无能耗采样数据'
                        : 'No energy timeline samples in the selected date range'}
                    </div>
                    <p className="text-[11px] font-mono text-slate-400">
                      {isZh
                        ? '可切换回 All Time 查看全量历史，或点击顶部模拟按钮生成新的实时数据。'
                        : 'Switch back to All Time or trigger a simulation above to populate samples in this window.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setTrendAnalysisDateRange('ALL')}
                      className="px-3 py-1 rounded bg-teal-600 hover:bg-teal-500 text-white text-[11px] font-mono cursor-pointer"
                    >
                      {isZh ? '切换为 All Time' : 'Reset to All Time'}
                    </button>
                  </div>
                ) : (
                <div className="w-full h-80">
                  <ResponsiveContainer width="100%" height="100%">
                    <ComposedChart
                      data={trendAnalysisModel.points}
                      margin={{ top: 24, right: 14, left: -10, bottom: 4 }}
                    >
                      <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                      <XAxis
                        dataKey="index"
                        tickFormatter={(val) =>
                          trendAnalysisModel.timeLabelByIndex.get(Number(val)) ?? `#${val}`
                        }
                        tick={{ fill: '#94a3b8', fontSize: 10 }}
                        stroke="#334155"
                      />
                      <YAxis
                        yAxisId="score"
                        domain={[
                          0,
                          (dataMax: number) =>
                            Math.max(highBatteryImpactThreshold + 5, 20, Math.ceil(dataMax * 1.15)),
                        ]}
                        tick={{ fill: '#5eead4', fontSize: 10 }}
                        stroke="#134e4a"
                      />
                      <YAxis
                        yAxisId="streak"
                        orientation="right"
                        hide={!trendAnalysisShowStreak}
                        allowDecimals={false}
                        domain={[
                          0,
                          (dataMax: number) =>
                            Math.max(
                              trendConsecutiveThreshold + 1,
                              4,
                              Number.isFinite(dataMax) ? Math.ceil(dataMax + 1) : trendConsecutiveThreshold + 1
                            ),
                        ]}
                        tick={{ fill: '#fda4af', fontSize: 10 }}
                        stroke="#4c0519"
                      />
                      <YAxis
                        yAxisId="freq"
                        orientation="right"
                        hide={!trendAnalysisShowFreqMa}
                        domain={[
                          0,
                          (dataMax: number) =>
                            Math.max(
                              40,
                              Math.min(100, Math.ceil((Math.max(0, dataMax) * 1.25) / 10) * 10)
                            ),
                        ]}
                        tickFormatter={(val) => `${val}%`}
                        tick={{ fill: '#c4b5fd', fontSize: 10 }}
                        stroke="#4c1d95"
                        width={38}
                      />
                      <Tooltip
                        content={({ active, payload }) => {
                          if (!active || !payload || payload.length === 0) return null;
                          const pt = payload[0]?.payload as
                            | (typeof trendAnalysisModel.points)[number]
                            | undefined;
                          if (!pt) return null;
                          return (
                            <div className="rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-[11px] font-mono shadow-xl space-y-1 max-w-xs">
                              <div className="flex items-center justify-between gap-3 text-slate-400">
                                <span>
                                  #{pt.index} · {pt.timeHms}
                                </span>
                                <span className="text-slate-500">{pt.sessionTag}</span>
                              </div>
                              <div className="flex items-center gap-1.5">
                                <span className="text-slate-400">Event:</span>
                                <span
                                  className={`px-1.5 py-0.5 rounded font-semibold ${
                                    pt.isTriggerPoint
                                      ? 'bg-rose-500/25 text-rose-200 border border-rose-400/40'
                                      : pt.isStreakStep
                                        ? 'bg-amber-500/20 text-amber-200 border border-amber-400/40'
                                        : 'bg-slate-800 text-sky-200 border border-slate-700'
                                  }`}
                                >
                                  {pt.event}
                                </span>
                              </div>
                              <div className="text-teal-300">
                                MA({ENERGY_MA_WINDOW_SIZE}): <strong>{pt.filteredScore}</strong> · Raw:{' '}
                                <strong>{pt.rawScore}</strong> ({pt.stepDelta >= 0 ? '+' : ''}
                                {pt.stepDelta.toFixed(2)} pts)
                              </div>
                              <div className="text-rose-300">
                                Streak: <strong>{pt.streak}/{trendConsecutiveThreshold}x</strong> · CPU:{' '}
                                {pt.cpuMs.toFixed(1)} ms · Net: {pt.netReqs}r
                              </div>
                              <div className="text-violet-300">
                                Trigger Freq MA(5): <strong>{pt.triggerFreqMaPct.toFixed(1)}%</strong> ({pt.triggerWindowCount}/5 · {pt.triggerClusterPerMin.toFixed(2)}/min)
                              </div>
                              {pt.matchedOccurrence && (
                                <div className="mt-1 pt-1 border-t border-rose-500/30 text-rose-200 space-y-0.5">
                                  <div className="font-bold">
                                    HIGH USAGE TREND TRIGGER ({pt.matchedOccurrence.consecutiveIncreases}x · +
                                    {pt.matchedOccurrence.delta.toFixed(2)} pts / {pt.matchedOccurrence.windowSec}s)
                                  </div>
                                  <div className="text-[10px] text-rose-300/90 break-words">
                                    Trail: [{pt.matchedOccurrence.events.join(' -> ')}]
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        }}
                      />

                      <ReferenceLine
                        yAxisId="score"
                        y={highBatteryImpactThreshold}
                        stroke="#f59e0b"
                        strokeDasharray="4 4"
                        label={{
                          value: `High >= ${highBatteryImpactThreshold}`,
                          position: 'insideTopRight',
                          fill: '#fbbf24',
                          fontSize: 10,
                        }}
                      />

                      <ReferenceLine
                        yAxisId="streak"
                        y={trendConsecutiveThreshold}
                        stroke="#fb7185"
                        strokeWidth={1.75}
                        strokeOpacity={highUsageTrendEnabled ? 0.95 : 0.45}
                        strokeDasharray="6 3"
                        label={{
                          value: isZh
                            ? `High Usage Trend 连升阈值 >= ${trendConsecutiveThreshold}x${highUsageTrendEnabled ? '' : ' (已关闭)'}`
                            : `Streak Threshold >= ${trendConsecutiveThreshold}x${highUsageTrendEnabled ? '' : ' (Disabled)'}`,
                          position: 'insideTopLeft',
                          fill: highUsageTrendEnabled ? '#fda4af' : '#94a3b8',
                          fontSize: 10,
                          fontWeight: 600,
                        }}
                      />

                      {trendAnalysisShowCorridors &&
                        trendAnalysisModel.corridors.map((c) => {
                          const isSelected = selectedTrendTriggerId === c.id;
                          return (
                            <ReferenceArea
                              key={`corridor-${c.id}`}
                              yAxisId="score"
                              x1={c.x1}
                              x2={c.x2}
                              fill="#f43f5e"
                              fillOpacity={isSelected ? 0.24 : 0.11}
                              stroke={isSelected ? '#fda4af' : '#fb7185'}
                              strokeOpacity={isSelected ? 0.8 : 0.25}
                              className="animate-trend-corridor-entrance"
                            />
                          );
                        })}

                      {trendAnalysisModel.points
                        .filter((p) => p.isTriggerPoint)
                        .map((p) => {
                          const isSelected =
                            selectedTrendTriggerId !== null &&
                            p.matchedOccurrence?.id === selectedTrendTriggerId;
                          return (
                            <ReferenceLine
                              key={`trig-line-${p.index}`}
                              yAxisId="score"
                              x={p.index}
                              stroke={isSelected ? '#fda4af' : '#f43f5e'}
                              strokeWidth={isSelected ? 2 : 1.25}
                              strokeDasharray="3 3"
                              className="animate-trend-refline-entrance"
                              label={{
                                value: p.matchedOccurrence
                                  ? `${p.matchedOccurrence.consecutiveIncreases}x · ${p.event}`
                                  : `Trend · ${p.event}`,
                                position: 'top',
                                fill: isSelected ? '#fde68a' : '#fda4af',
                                fontSize: 9.5,
                              }}
                            />
                          );
                        })}

                      {trendAnalysisShowRaw && (
                        <Line
                          yAxisId="score"
                          type="monotone"
                          dataKey="rawScore"
                          name={isZh ? '原始功耗分' : 'Raw Energy Score'}
                          stroke="#38bdf8"
                          strokeWidth={1.6}
                          strokeDasharray="3 3"
                          isAnimationActive={false}
                          activeDot={{ r: 5.5, fill: '#38bdf8', stroke: '#ffffff', strokeWidth: 1.6 }}
                          dot={(dotProps) => {
                            const { cx, cy, index, payload } = dotProps;
                            if (typeof cx !== 'number' || typeof cy !== 'number') {
                              return <g key={`ta-raw-empty-${index ?? 0}`} />;
                            }
                            const pt = payload as
                              | (typeof trendAnalysisModel.points)[number]
                              | undefined;
                            if (!pt) return <g key={`ta-raw-none-${index ?? 0}`} />;
                            const isFilteredHighlight =
                              trendAnalysisEventFilter !== 'ALL' && pt.matchesEventFilter;
                            if (!pt.isTriggerPoint && !isFilteredHighlight) {
                              return <g key={`ta-raw-skip-${pt.index}`} />;
                            }
                            if (pt.isTriggerPoint) {
                              const isSelected =
                                selectedTrendTriggerId !== null &&
                                pt.matchedOccurrence?.id === selectedTrendTriggerId;
                              return (
                                <g
                                  key={`ta-raw-trig-${pt.index}`}
                                  className="animate-trend-raw-entrance"
                                >
                                  <circle
                                    cx={cx}
                                    cy={cy}
                                    r={8}
                                    fill="none"
                                    stroke={isSelected ? '#fbbf24' : '#fda4af'}
                                    strokeWidth={1.4}
                                    className="animate-trend-marker-beacon"
                                  />
                                  <polygon
                                    points={`${cx},${cy - 6.5} ${cx + 6.5},${cy} ${cx},${cy + 6.5} ${cx - 6.5},${cy}`}
                                    fill={isSelected ? '#f59e0b' : '#f43f5e'}
                                    stroke="#ffffff"
                                    strokeWidth={1.4}
                                  />
                                  <circle cx={cx} cy={cy} r={1.8} fill="#ffffff" />
                                </g>
                              );
                            }
                            return (
                              <circle
                                key={`ta-raw-dot-${pt.index}`}
                                cx={cx}
                                cy={cy}
                                r={4.5}
                                fill="#38bdf8"
                                stroke="#ffffff"
                                strokeWidth={1.5}
                              />
                            );
                          }}
                        />
                      )}

                      <Area
                        yAxisId="score"
                        type="monotone"
                        dataKey="filteredScore"
                        name={isZh ? `移动平均 MA(${ENERGY_MA_WINDOW_SIZE})` : `MA(${ENERGY_MA_WINDOW_SIZE}) Score`}
                        stroke="#2dd4bf"
                        fill="#14b8a6"
                        fillOpacity={0.14}
                        strokeWidth={2.4}
                        isAnimationActive={false}
                        activeDot={{ r: 5.5, fill: '#2dd4bf', stroke: '#ffffff', strokeWidth: 1.6 }}
                        dot={(dotProps) => {
                          const { cx, cy, index, payload } = dotProps;
                          if (typeof cx !== 'number' || typeof cy !== 'number') {
                            return <g key={`ta-ma-empty-${index ?? 0}`} />;
                          }
                          const pt = payload as
                            | (typeof trendAnalysisModel.points)[number]
                            | undefined;
                          if (!pt) return <g key={`ta-ma-none-${index ?? 0}`} />;
                          const isFocused =
                            trendAnalysisEventFilter !== 'ALL' && pt.matchesEventFilter;
                          if (pt.isTriggerPoint) {
                            const occ = pt.matchedOccurrence;
                            const isSelected =
                              selectedTrendTriggerId !== null &&
                              occ?.id === selectedTrendTriggerId;
                            const isLiveAlertTrigger = Boolean(
                              occ &&
                                ((highUsageTrendAlert &&
                                  (occ.triggeredAtMs === highUsageTrendAlert.triggeredAtMs ||
                                    occ.id === highUsageTrendOccurrences[0]?.id)) ||
                                  Date.now() - occ.triggeredAtMs <= 20_000)
                            );
                            const placeBelow = cy < 48;
                            const badgeY = placeBelow ? cy + 13 : cy - 29;
                            const badgeLabel = occ
                              ? `${occ.consecutiveIncreases}x`
                              : `${pt.streak}x`;
                            const badgeW = badgeLabel.length >= 3 ? 40 : 34;
                            const badgeX = cx - badgeW / 2;
                            const triCenterX = badgeX + 8.5;
                            const triTopY = badgeY + 3.5;
                            const fillHex = isSelected ? '#d97706' : '#e11d48';
                            const strokeHex = isSelected ? '#fde68a' : '#fecdd3';

                            return (
                              <g
                                key={`ta-ma-trig-${pt.index}`}
                                className={occ ? 'cursor-pointer' : undefined}
                                onClick={
                                  occ
                                    ? (e) => {
                                        e.stopPropagation();
                                        setSelectedTrendTriggerId((prev) =>
                                          prev === occ.id ? null : occ.id
                                        );
                                        if (selectedHeatmapHour !== null) {
                                          const occHour = new Date(occ.triggeredAtMs).getHours();
                                          if (occHour !== selectedHeatmapHour) {
                                            setSelectedHeatmapHour(null);
                                          }
                                        }
                                      }
                                    : undefined
                                }
                              >
                                <title>
                                  {occ
                                    ? `Alert Triggered (${occ.consecutiveIncreases}x · ${pt.event} · +${occ.delta.toFixed(2)} pts)`
                                    : `Alert Triggered (${pt.streak}x · ${pt.event})`}
                                </title>
                                {/* Expanding sonar beacon ripple on marker entrance */}
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={10}
                                  fill="none"
                                  stroke={strokeHex}
                                  strokeWidth={1.6}
                                  className={
                                    isLiveAlertTrigger
                                      ? 'animate-trend-marker-beacon-live'
                                      : 'animate-trend-marker-beacon'
                                  }
                                />
                                {isLiveAlertTrigger && (
                                  <circle
                                    cx={cx}
                                    cy={cy}
                                    r={11.5}
                                    fill="none"
                                    stroke="#fda4af"
                                    strokeWidth={1.25}
                                    className="animate-trend-marker-beacon-secondary"
                                  />
                                )}
                                {/* Halo ring highlighting the exact triggered sample */}
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={isSelected ? 11 : 8.5}
                                  fill={fillHex}
                                  fillOpacity={isSelected ? 0.28 : 0.18}
                                  stroke={strokeHex}
                                  strokeWidth={1}
                                  strokeOpacity={0.85}
                                  className={
                                    isLiveAlertTrigger
                                      ? 'animate-trend-marker-halo-live'
                                      : 'animate-trend-anchor-entrance'
                                  }
                                />
                                {/* Anchor dot pinned directly on the curve */}
                                <circle
                                  cx={cx}
                                  cy={cy}
                                  r={5}
                                  fill={fillHex}
                                  stroke="#ffffff"
                                  strokeWidth={1.6}
                                  className="animate-trend-anchor-entrance"
                                />
                                {/* Staggered connector stem + floating Alert Icon & Streak Badge */}
                                <g className="animate-trend-badge-entrance">
                                  <line
                                    x1={cx}
                                    y1={placeBelow ? cy + 5 : cy - 5}
                                    x2={cx}
                                    y2={placeBelow ? badgeY : badgeY + 16}
                                    stroke={strokeHex}
                                    strokeWidth={1.25}
                                  />
                                  <rect
                                    x={badgeX}
                                    y={badgeY}
                                    width={badgeW}
                                    height={16}
                                    rx={4}
                                    fill={fillHex}
                                    stroke={strokeHex}
                                    strokeWidth={1.1}
                                  />
                                  {/* Warning triangle alert icon inside badge */}
                                  <polygon
                                    points={`${triCenterX},${triTopY} ${triCenterX + 4.5},${triTopY + 8.5} ${triCenterX - 4.5},${triTopY + 8.5}`}
                                    fill="#fef08a"
                                  />
                                  <rect
                                    x={triCenterX - 0.65}
                                    y={triTopY + 2.7}
                                    width={1.3}
                                    height={3.2}
                                    rx={0.5}
                                    fill="#991b1b"
                                  />
                                  <circle
                                    cx={triCenterX}
                                    cy={triTopY + 7.1}
                                    r={0.7}
                                    fill="#991b1b"
                                  />
                                  <text
                                    x={badgeX + 15.5}
                                    y={badgeY + 11.2}
                                    fill="#ffffff"
                                    fontSize={9}
                                    fontWeight={700}
                                    fontFamily="ui-monospace, SFMono-Regular, Menlo, monospace"
                                  >
                                    {badgeLabel}
                                  </text>
                                </g>
                              </g>
                            );
                          }
                          const radius = isFocused ? 4.5 : pt.isStreakStep ? 3.5 : 2.5;
                          const fill = isFocused
                            ? '#38bdf8'
                            : pt.isStreakStep
                              ? '#f59e0b'
                              : '#2dd4bf';
                          return (
                            <circle
                              key={`ta-ma-dot-${pt.index}`}
                              cx={cx}
                              cy={cy}
                              r={radius}
                              fill={fill}
                              stroke="#0f172a"
                              strokeWidth={1.2}
                            />
                          );
                        }}
                      />

                      {trendAnalysisShowStreak && (
                        <Line
                          yAxisId="streak"
                          type="stepAfter"
                          dataKey="streak"
                          name={isZh ? '连续上升计数' : 'Consecutive Streak'}
                          stroke="#fb7185"
                          strokeWidth={1.8}
                          dot={false}
                          isAnimationActive={false}
                        />
                      )}

                      {trendAnalysisShowFreqMa && (
                        <Line
                          yAxisId="freq"
                          type="monotone"
                          dataKey="triggerFreqMaPct"
                          name={isZh ? '触发频率 MA(5) (%)' : 'Trigger Freq MA(5) (%)'}
                          stroke="#a855f7"
                          strokeWidth={2.2}
                          strokeDasharray="5 2"
                          dot={false}
                          activeDot={{ r: 4.5, fill: '#c4b5fd', stroke: '#ffffff', strokeWidth: 1.5 }}
                          isAnimationActive={false}
                        />
                      )}
                    </ComposedChart>
                  </ResponsiveContainer>
                </div>
                )}
              </div>

              {/* Hourly Trigger Frequency Heatmap */}
              {(() => {
                const currentHour = new Date().getHours();
                const inspectedHour = hoveredHeatmapHour ?? selectedHeatmapHour;
                const inspectedBucket =
                  inspectedHour !== null ? trendAnalysisModel.hourlyDensity[inspectedHour] : null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h2 className="text-xs font-bold text-slate-900">
                          {isZh
                            ? '按时段触发频次热力分布 (24 小时触发密度)'
                            : 'Hourly Alert Trigger Density (24-Hour Heatmap)'}
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                          {inspectedBucket ? (
                            <>
                              <span className="font-semibold text-slate-800">
                                {inspectedBucket.rangeLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span className="text-rose-700 font-semibold">
                                {inspectedBucket.count}{' '}
                                {isZh
                                  ? '次触发'
                                  : `trigger${inspectedBucket.count === 1 ? '' : 's'}`}
                              </span>
                              {inspectedBucket.count > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {inspectedBucket.highImpactCount}{' '}
                                    {isZh ? '高负载' : 'High-Impact'}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isZh
                                      ? `均值置信度 ${inspectedBucket.avgConfidencePct}%`
                                      : `Avg Conf ${inspectedBucket.avgConfidencePct}%`}
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            <>
                              <span>
                                {isZh
                                  ? `活跃时段 ${trendAnalysisModel.activeHourCount}/24`
                                  : `${trendAnalysisModel.activeHourCount}/24 active hours`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {trendAnalysisModel.peakHourBucket
                                  ? isZh
                                    ? `峰值时段 ${trendAnalysisModel.peakHourBucket.label} (${trendAnalysisModel.peakHourBucket.count} 次)`
                                    : `Peak ${trendAnalysisModel.peakHourBucket.label} (${trendAnalysisModel.peakHourBucket.count})`
                                  : isZh
                                    ? '点击任意时段方块可筛选对应触发记录'
                                    : 'Click any hour block to filter trigger trails'}
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-500">
                        {selectedHeatmapHour !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedHeatmapHour(null)}
                            className="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition-colors cursor-pointer"
                          >
                            {isZh
                              ? `时段筛选: ${String(selectedHeatmapHour).padStart(2, '0')}:00 ×`
                              : `Hour ${String(selectedHeatmapHour).padStart(2, '0')}:00 ×`}
                          </button>
                        )}
                        <div
                          className="inline-flex items-center gap-1"
                          aria-label={isZh ? '触发密度图例' : 'Trigger density scale'}
                        >
                          <span>{isZh ? '无 (0)' : '0'}</span>
                          <span className="w-3 h-3 rounded-sm border border-slate-200 bg-slate-100" />
                          <span className="w-3 h-3 rounded-sm border border-rose-200 bg-rose-100" />
                          <span className="w-3 h-3 rounded-sm border border-rose-400 bg-rose-300" />
                          <span className="w-3 h-3 rounded-sm border border-rose-600 bg-rose-500" />
                          <span className="w-3 h-3 rounded-sm border border-rose-800 bg-rose-700" />
                          <span>
                            {trendAnalysisModel.maxHourlyCount > 0
                              ? `${isZh ? '峰值' : 'Peak'} (${trendAnalysisModel.maxHourlyCount})`
                              : isZh
                                ? '高'
                                : 'Peak'}
                          </span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-12 lg:grid-cols-[repeat(24,minmax(0,1fr))] gap-1.5">
                      {trendAnalysisModel.hourlyDensity.map((bucket) => {
                        const isHourSelected = selectedHeatmapHour === bucket.hour;
                        const isCurrentHour = currentHour === bucket.hour;
                        const cellToneClasses =
                          bucket.intensityLevel === 0
                            ? 'border-slate-200 bg-slate-100 text-slate-400 hover:border-slate-300 hover:bg-slate-200/70'
                            : bucket.intensityLevel === 1
                              ? 'border-rose-200 bg-rose-100 text-rose-900 hover:border-rose-300'
                              : bucket.intensityLevel === 2
                                ? 'border-rose-400 bg-rose-300 text-rose-950 hover:border-rose-500'
                                : bucket.intensityLevel === 3
                                  ? 'border-rose-600 bg-rose-500 text-white hover:border-rose-700'
                                  : 'border-rose-800 bg-rose-700 text-white hover:border-rose-900';

                        return (
                          <div key={bucket.hour} className="flex flex-col items-center gap-1 min-w-0">
                            <button
                              type="button"
                              onClick={() => {
                                const nextHour = isHourSelected ? null : bucket.hour;
                                setSelectedHeatmapHour(nextHour);
                                if (nextHour !== null && bucket.latestOccId) {
                                  setSelectedTrendTriggerId(bucket.latestOccId);
                                }
                              }}
                              onMouseEnter={() => setHoveredHeatmapHour(bucket.hour)}
                              onMouseLeave={() =>
                                setHoveredHeatmapHour((prev) =>
                                  prev === bucket.hour ? null : prev
                                )
                              }
                              onFocus={() => setHoveredHeatmapHour(bucket.hour)}
                              onBlur={() =>
                                setHoveredHeatmapHour((prev) =>
                                  prev === bucket.hour ? null : prev
                                )
                              }
                              aria-pressed={isHourSelected}
                              title={
                                bucket.count > 0
                                  ? `${bucket.rangeLabel} · ${bucket.count} trigger${bucket.count === 1 ? '' : 's'} (${bucket.highImpactCount} High-Impact · Avg Conf ${bucket.avgConfidencePct}%)`
                                  : `${bucket.rangeLabel} · 0 triggers`
                              }
                              className={`w-full h-9 rounded-md border flex items-center justify-center font-mono text-[11px] font-bold tabular-nums transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${cellToneClasses} ${
                                isHourSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                              }`}
                            >
                              {bucket.count > 0 ? bucket.count : '·'}
                            </button>
                            <span
                              className={`text-[9.5px] font-mono tabular-nums leading-none ${
                                isHourSelected
                                  ? 'font-bold text-rose-700'
                                  : isCurrentHour
                                    ? 'font-bold text-teal-700 underline decoration-teal-500 decoration-2 underline-offset-2'
                                    : 'text-slate-400'
                              }`}
                            >
                              {bucket.shortLabel}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                );
              })()}

              {/* Streak Count vs. Score Delta Correlation Heatmap */}
              {(() => {
                const corr = trendAnalysisModel.streakDeltaCorrelation;
                const activeCellKey = hoveredCorrelationCell ?? selectedCorrelationCell;
                const inspectedCell = activeCellKey
                  ? corr.cellMap.get(activeCellKey) ?? null
                  : null;
                const selectedCellObj = selectedCorrelationCell
                  ? corr.cellMap.get(selectedCorrelationCell) ?? null
                  : null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <h2 className="text-xs font-bold text-slate-900">
                          {isZh
                            ? '连升次数 × 功耗增量 高负载相关性热力图 (Streak Count vs. Score Delta)'
                            : 'Streak Count vs. Score Delta Correlation Heatmap'}
                        </h2>
                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                          {inspectedCell ? (
                            <>
                              <span className="font-semibold text-slate-800">
                                {inspectedCell.streakLabel} · Δ {inspectedCell.deltaLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span
                                className={
                                  inspectedCell.highLoadCount > 0
                                    ? 'text-rose-700 font-semibold'
                                    : 'text-slate-700 font-semibold'
                                }
                              >
                                {inspectedCell.highLoadCount}/{inspectedCell.totalCount}{' '}
                                {isZh ? '高负载触发' : 'High-Load'} ({inspectedCell.highLoadRatePct}%)
                              </span>
                              {inspectedCell.totalCount > 0 && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isZh ? '均值 Δ' : 'Avg Δ'} +
                                    {inspectedCell.avgDelta.toFixed(2)}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isZh
                                      ? `均值置信度 ${inspectedCell.avgConfidencePct}%`
                                      : `Avg Conf ${inspectedCell.avgConfidencePct}%`}
                                  </span>
                                </>
                              )}
                            </>
                          ) : corr.hotspotCell ? (
                            <>
                              <span className="text-rose-700 font-semibold">
                                {isZh ? '最强高负载组合:' : 'Peak High-Load Hotspot:'}{' '}
                                {corr.hotspotCell.streakLabel} × {corr.hotspotCell.deltaLabel}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {corr.hotspotCell.highLoadCount}/{corr.hotspotCell.totalCount}{' '}
                                {isZh ? '高负载' : 'High-Load'} ({corr.hotspotCell.highLoadRatePct}%)
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {isZh
                                  ? '点击任意有数据单元格可筛选触发记录'
                                  : 'Click any populated cell to filter trigger trails'}
                              </span>
                            </>
                          ) : (
                            <span>
                              {isZh
                                ? `当前筛选共 ${corr.totalTriggers} 条触发 (${corr.totalHighLoadCount} 次高负载 · ${corr.overallHighLoadRatePct}%)`
                                : `${corr.totalTriggers} triggers in scope (${corr.totalHighLoadCount} High-Load · ${corr.overallHighLoadRatePct}%)`}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[10px] font-mono text-slate-500">
                        {selectedCellObj && (
                          <button
                            type="button"
                            onClick={() => setSelectedCorrelationCell(null)}
                            className="px-2 py-1 rounded border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold transition-colors cursor-pointer"
                          >
                            {isZh
                              ? `组合筛选: ${selectedCellObj.streakLabel} · ${selectedCellObj.deltaShortLabel} ×`
                              : `Cell: ${selectedCellObj.streakLabel} · ${selectedCellObj.deltaShortLabel} ×`}
                          </button>
                        )}
                        <div
                          className="inline-flex items-center gap-1"
                          aria-label={
                            isZh ? '高负载相关性强度图例' : 'High-load correlation intensity scale'
                          }
                        >
                          <span>{isZh ? '无/0%' : '0%'}</span>
                          <span className="w-3 h-3 rounded-sm border border-slate-200 bg-slate-50" />
                          <span className="w-3 h-3 rounded-sm border border-slate-300 bg-slate-100" />
                          <span className="w-3 h-3 rounded-sm border border-amber-200 bg-amber-100" />
                          <span className="w-3 h-3 rounded-sm border border-orange-300 bg-orange-300" />
                          <span className="w-3 h-3 rounded-sm border border-rose-500 bg-rose-500" />
                          <span className="w-3 h-3 rounded-sm border border-rose-800 bg-rose-700" />
                          <span>{isZh ? '强关联' : 'Peak'}</span>
                        </div>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 lg:grid-cols-[minmax(0,1fr)_250px] gap-4 items-stretch">
                      {/* 2D Matrix Grid */}
                      <div className="overflow-x-auto">
                        <div className="min-w-[460px] space-y-1.5">
                          <div className="grid grid-cols-[64px_repeat(5,minmax(0,1fr))_68px] gap-1.5 items-center text-[10px] font-mono text-slate-500">
                            <div className="text-right pr-1 font-semibold text-slate-600">
                              {isZh ? '连升 \\ Δ' : 'Streak \\ Δ'}
                            </div>
                            {SCORE_DELTA_HEATMAP_BUCKETS.map((dBucket) => (
                              <div
                                key={dBucket.key}
                                className="text-center font-semibold text-slate-600 whitespace-nowrap"
                              >
                                {dBucket.label}
                              </div>
                            ))}
                            <div className="text-right pl-1 font-semibold text-slate-600 whitespace-nowrap">
                              {isZh ? '行高负载率' : 'Row Rate'}
                            </div>
                          </div>

                          {corr.rows.map((row) => (
                            <div
                              key={row.key}
                              className="grid grid-cols-[64px_repeat(5,minmax(0,1fr))_68px] gap-1.5 items-center"
                            >
                              <div className="text-right pr-1 font-mono text-[11px] font-bold text-slate-700 tabular-nums whitespace-nowrap">
                                {row.label}
                              </div>
                              {row.cells.map((cell) => {
                                const isCellSelected = selectedCorrelationCell === cell.key;
                                const cellToneClasses =
                                  cell.totalCount === 0
                                    ? 'border-slate-200 bg-slate-50 text-slate-300 cursor-default'
                                    : cell.highLoadCount === 0
                                      ? 'border-slate-300 bg-slate-100 text-slate-700 hover:border-slate-400 cursor-pointer'
                                      : cell.intensityLevel === 1
                                        ? 'border-amber-200 bg-amber-100 text-amber-950 hover:border-amber-400 cursor-pointer'
                                        : cell.intensityLevel === 2
                                          ? 'border-orange-300 bg-orange-300/85 text-orange-950 hover:border-orange-500 cursor-pointer'
                                          : cell.intensityLevel === 3
                                            ? 'border-rose-500 bg-rose-500 text-white hover:border-rose-700 cursor-pointer'
                                            : 'border-rose-800 bg-rose-700 text-white hover:border-rose-950 cursor-pointer';
                                return (
                                  <button
                                    key={cell.key}
                                    type="button"
                                    disabled={cell.totalCount === 0}
                                    onClick={() => {
                                      if (cell.totalCount === 0) return;
                                      const nextKey = isCellSelected ? null : cell.key;
                                      setSelectedCorrelationCell(nextKey);
                                      if (nextKey !== null && cell.latestOccId) {
                                        setSelectedTrendTriggerId(cell.latestOccId);
                                      }
                                    }}
                                    onMouseEnter={() => setHoveredCorrelationCell(cell.key)}
                                    onMouseLeave={() =>
                                      setHoveredCorrelationCell((prev) =>
                                        prev === cell.key ? null : prev
                                      )
                                    }
                                    onFocus={() => setHoveredCorrelationCell(cell.key)}
                                    onBlur={() =>
                                      setHoveredCorrelationCell((prev) =>
                                        prev === cell.key ? null : prev
                                      )
                                    }
                                    aria-pressed={isCellSelected}
                                    title={
                                      cell.totalCount > 0
                                        ? `${cell.streakLabel} × ${cell.deltaLabel}: ${cell.highLoadCount}/${cell.totalCount} High-Load (${cell.highLoadRatePct}%) · Avg Conf ${cell.avgConfidencePct}%`
                                        : `${cell.streakLabel} × ${cell.deltaLabel}: 0 triggers`
                                    }
                                    className={`h-11 rounded-md border flex flex-col items-center justify-center font-mono tabular-nums transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 ${cellToneClasses} ${
                                      isCellSelected ? 'ring-2 ring-slate-900 ring-offset-1' : ''
                                    }`}
                                  >
                                    {cell.totalCount > 0 ? (
                                      <>
                                        <span className="text-[11px] font-bold leading-tight">
                                          {cell.highLoadRatePct}%
                                        </span>
                                        <span className="text-[9.5px] opacity-85 leading-tight">
                                          {cell.highLoadCount}/{cell.totalCount}
                                        </span>
                                      </>
                                    ) : (
                                      <span className="text-xs">·</span>
                                    )}
                                  </button>
                                );
                              })}
                              <div className="text-right pl-1 font-mono text-[10.5px] tabular-nums whitespace-nowrap">
                                {row.marginal.totalCount > 0 ? (
                                  <span
                                    className={
                                      row.marginal.highLoadCount > 0
                                        ? 'font-bold text-rose-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {row.marginal.highLoadRatePct}%{' '}
                                    <span className="text-[9.5px] font-normal text-slate-400">
                                      ({row.marginal.highLoadCount}/{row.marginal.totalCount})
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </div>
                            </div>
                          ))}

                          {/* Column Marginal Summary Row */}
                          <div className="pt-1 border-t border-slate-100 grid grid-cols-[64px_repeat(5,minmax(0,1fr))_68px] gap-1.5 items-center text-[10px] font-mono tabular-nums">
                            <div className="text-right pr-1 font-semibold text-slate-500 whitespace-nowrap">
                              {isZh ? '列高负载率' : 'Col Rate'}
                            </div>
                            {corr.deltaMarginals.map((col) => (
                              <div key={col.key} className="text-center whitespace-nowrap">
                                {col.totalCount > 0 ? (
                                  <span
                                    className={
                                      col.highLoadCount > 0
                                        ? 'font-semibold text-rose-700'
                                        : 'text-slate-500'
                                    }
                                  >
                                    {col.highLoadRatePct}%{' '}
                                    <span className="text-[9px] font-normal text-slate-400">
                                      ({col.highLoadCount}/{col.totalCount})
                                    </span>
                                  </span>
                                ) : (
                                  <span className="text-slate-300">—</span>
                                )}
                              </div>
                            ))}
                            <div className="text-right pl-1 font-bold text-slate-800 whitespace-nowrap">
                              {corr.overallHighLoadRatePct}%
                            </div>
                          </div>
                        </div>
                      </div>

                      {/* Marginal Correlation Driver Insights */}
                      <div className="border-t lg:border-t-0 lg:border-l border-slate-100 pt-3 lg:pt-0 lg:pl-4 flex flex-col justify-between gap-2 text-xs">
                        <div className="space-y-2.5">
                          <div className="text-[11px] font-bold text-slate-900">
                            {isZh ? '高负载关联特征摘要' : 'High-Load Driver Summary'}
                          </div>

                          <div className="space-y-2 divide-y divide-slate-100 text-[11px] font-mono">
                            <div className="pt-0.5 flex items-baseline justify-between gap-2">
                              <span className="text-slate-500">
                                {isZh ? '整体高负载占比' : 'High-Load Share'}
                              </span>
                              <span className="font-bold text-slate-900 tabular-nums">
                                {corr.overallHighLoadRatePct}% ({corr.totalHighLoadCount}/
                                {corr.totalTriggers})
                              </span>
                            </div>

                            <div className="pt-2 flex items-baseline justify-between gap-2">
                              <span className="text-slate-500">
                                {isZh ? '最高危连升档' : 'Peak Streak Tier'}
                              </span>
                              <span className="font-bold text-rose-700 tabular-nums">
                                {corr.peakStreakMarginal
                                  ? `${corr.peakStreakMarginal.label} (${corr.peakStreakMarginal.highLoadRatePct}%)`
                                  : '—'}
                              </span>
                            </div>

                            <div className="pt-2 flex items-baseline justify-between gap-2">
                              <span className="text-slate-500">
                                {isZh ? '最高危增量档' : 'Peak Delta Tier'}
                              </span>
                              <span className="font-bold text-rose-700 tabular-nums">
                                {corr.peakDeltaMarginal
                                  ? `${corr.peakDeltaMarginal.shortLabel} pts (${corr.peakDeltaMarginal.highLoadRatePct}%)`
                                  : '—'}
                              </span>
                            </div>

                            <div className="pt-2 space-y-0.5">
                              <div className="text-slate-500">
                                {isZh ? '最强热点组合' : 'Strongest Hotspot'}
                              </div>
                              <div className="font-bold text-slate-900 tabular-nums">
                                {corr.hotspotCell
                                  ? `${corr.hotspotCell.streakLabel} × ${corr.hotspotCell.deltaLabel} · ${corr.hotspotCell.highLoadCount}/${corr.hotspotCell.totalCount} (${corr.hotspotCell.highLoadRatePct}%)`
                                  : isZh
                                    ? '暂无高负载触发组合'
                                    : 'No high-load triggers in range'}
                              </div>
                            </div>
                          </div>
                        </div>

                        <p className="text-[10.5px] text-slate-500 leading-relaxed">
                          {isZh
                            ? '百分比表示该组合触发同时落入 High 负载区间 (>=阈值) 的比例；右下角为高增幅长连升热点区。'
                            : 'Percentages show the share of triggers in each cell that reached the High-Load battery threshold.'}
                        </p>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* Consecutive Increase Streak vs. Energy Score Delta Scatter Plot */}
              {(() => {
                const scatter = trendAnalysisModel.streakDeltaScatter;
                const selectedScatterPt = selectedTrendTriggerId
                  ? scatter.allPoints.find((p) => p.id === selectedTrendTriggerId) ?? null
                  : null;
                return (
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div className="space-y-0.5">
                        <div className="flex flex-wrap items-center gap-2">
                          <h2 className="text-xs font-bold text-slate-900">
                            {isZh
                              ? '连升次数 × 功耗增量 散点分布图 (Consecutive Increase Streak vs. Energy Score Delta)'
                              : 'Consecutive Increase Streak vs. Energy Score Delta Scatter Plot'}
                          </h2>
                          {scatter.highStressClusterCount > 0 && (
                            <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-mono font-semibold tabular-nums">
                              <AlertTriangle className="w-3 h-3 shrink-0" />
                              <span>
                                {isZh
                                  ? `${scatter.highStressClusterCount}/${scatter.allPoints.length} 高压聚类`
                                  : `${scatter.highStressClusterCount}/${scatter.allPoints.length} High-Stress`}
                              </span>
                            </span>
                          )}
                        </div>
                        <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                          {scatter.allPoints.length > 0 ? (
                            <>
                              <span>
                                {isZh
                                  ? `平均连升 ${scatter.avgStreak}x · 平均 Δ +${scatter.avgDelta.toFixed(2)} pts`
                                  : `Mean ${scatter.avgStreak}x streak · Avg Δ +${scatter.avgDelta.toFixed(2)} pts`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {isZh
                                  ? `高压区界线: 连升 >=${trendConsecutiveThreshold}x 且 Δ >=+${scatter.highStressDeltaBoundary} pts`
                                  : `High-Stress Quadrant: >=${trendConsecutiveThreshold}x & Δ >=+${scatter.highStressDeltaBoundary} pts`}
                              </span>
                              {scatter.pearsonR !== null && (
                                <>
                                  <span aria-hidden="true">·</span>
                                  <span className="text-indigo-700 font-semibold">
                                    Streak–Δ r = {scatter.pearsonR >= 0 ? '+' : ''}
                                    {scatter.pearsonR.toFixed(2)}
                                  </span>
                                </>
                              )}
                            </>
                          ) : (
                            <span>
                              {isZh
                                ? '暂无满足当前筛选条件的触发记录，生成触发后将展示连升次数与增量聚类分布。'
                                : 'No triggers match current filters; trigger occurrences to inspect streak vs. delta clusters.'}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-3 text-[10.5px] font-mono text-slate-600">
                        {selectedScatterPt && (
                          <button
                            type="button"
                            onClick={() => setSelectedTrendTriggerId(null)}
                            className="px-2 py-0.5 rounded border border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-900 font-semibold cursor-pointer"
                          >
                            {isZh
                              ? `已选中 ${selectedScatterPt.streak}x · +${selectedScatterPt.delta.toFixed(2)} ×`
                              : `Selected ${selectedScatterPt.streak}x · +${selectedScatterPt.delta.toFixed(2)} ×`}
                          </button>
                        )}
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-rose-500 ring-2 ring-rose-200 inline-block" />
                          <span>
                            {isZh
                              ? `高压触发集群 (${scatter.highStressPoints.length})`
                              : `High-Stress Cluster (${scatter.highStressPoints.length})`}
                          </span>
                        </span>
                        <span className="inline-flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-400 ring-2 ring-sky-200 inline-block" />
                          <span>
                            {isZh
                              ? `常规触发 (${scatter.standardPoints.length})`
                              : `Standard Triggers (${scatter.standardPoints.length})`}
                          </span>
                        </span>
                        <span className="text-slate-400 hidden sm:inline">
                          {isZh ? '气泡大小 = 置信度 %' : 'Size = Confidence %'}
                        </span>
                      </div>
                    </div>

                    {scatter.allPoints.length === 0 ? (
                      <div className="h-56 rounded-lg border border-dashed border-slate-200 bg-slate-50 flex flex-col items-center justify-center text-center p-4 space-y-1.5">
                        <div className="text-xs font-medium text-slate-700">
                          {isZh
                            ? '当前范围内暂无可绘制的散点数据'
                            : 'No scatter plot points in the active filter scope'}
                        </div>
                        <p className="text-[11px] font-mono text-slate-500">
                          {isZh
                            ? '可点击顶部「模拟 5m 趋势触发」或在模拟器触发连续升分以观察高压聚集分布。'
                            : 'Click "Simulate 5m Trend" above or run queries in the simulator to plot streak vs. delta clusters.'}
                        </p>
                      </div>
                    ) : (
                      <div className="w-full h-72 rounded-lg border border-slate-800 bg-slate-950 p-3">
                        <ResponsiveContainer width="100%" height="100%">
                          <ScatterChart margin={{ top: 18, right: 24, left: 0, bottom: 18 }}>
                            <CartesianGrid strokeDasharray="3 3" stroke="#1e293b" />
                            <XAxis
                              type="number"
                              dataKey="plotStreak"
                              name={isZh ? '连升次数' : 'Consecutive Streak'}
                              allowDecimals={false}
                              domain={[
                                1,
                                Math.max(5, Math.ceil(scatter.maxStreak + 1)),
                              ]}
                              tickFormatter={(val) => `${val}x`}
                              tick={{ fill: '#94a3b8', fontSize: 10 }}
                              stroke="#334155"
                              label={{
                                value: isZh
                                  ? '连续上升步数 (Consecutive Increase Streak)'
                                  : 'Consecutive Increase Streak (steps)',
                                position: 'insideBottom',
                                offset: -10,
                                fill: '#94a3b8',
                                fontSize: 10,
                              }}
                            />
                            <YAxis
                              type="number"
                              dataKey="delta"
                              name={isZh ? '得分增量' : 'Score Delta'}
                              domain={[
                                0,
                                Math.max(
                                  scatter.highStressDeltaBoundary + 2,
                                  Math.ceil(scatter.maxDelta * 1.15)
                                ),
                              ]}
                              tickFormatter={(val) => `+${val}`}
                              tick={{ fill: '#94a3b8', fontSize: 10 }}
                              stroke="#334155"
                              width={44}
                              label={{
                                value: 'Delta (pts)',
                                angle: -90,
                                position: 'insideLeft',
                                fill: '#94a3b8',
                                fontSize: 10,
                              }}
                            />
                            <ZAxis
                              type="number"
                              dataKey="confidencePct"
                              range={[70, 240]}
                              name={isZh ? '置信度' : 'Confidence'}
                            />
                            <ReferenceArea
                              x1={trendConsecutiveThreshold}
                              x2={Math.max(5, Math.ceil(scatter.maxStreak + 1))}
                              y1={scatter.highStressDeltaBoundary}
                              y2={Math.max(
                                scatter.highStressDeltaBoundary + 2,
                                Math.ceil(scatter.maxDelta * 1.15)
                              )}
                              fill="#f43f5e"
                              fillOpacity={0.08}
                              stroke="#fb7185"
                              strokeOpacity={0.35}
                              strokeDasharray="4 4"
                            />
                            <ReferenceLine
                              x={trendConsecutiveThreshold}
                              stroke="#fda4af"
                              strokeDasharray="5 3"
                              strokeOpacity={0.7}
                              label={{
                                value: `${isZh ? '连升规则' : 'Streak'} >=${trendConsecutiveThreshold}x`,
                                position: 'top',
                                fill: '#fda4af',
                                fontSize: 9.5,
                              }}
                            />
                            <ReferenceLine
                              y={scatter.highStressDeltaBoundary}
                              stroke="#f59e0b"
                              strokeDasharray="4 4"
                              strokeOpacity={0.75}
                              label={{
                                value: `${isZh ? '高压突变区' : 'High-Stress'} >=+${scatter.highStressDeltaBoundary} pts`,
                                position: 'insideTopRight',
                                fill: '#fbbf24',
                                fontSize: 9.5,
                              }}
                            />
                            <Tooltip
                              cursor={{ strokeDasharray: '3 3', stroke: '#475569' }}
                              content={({ active, payload }) => {
                                if (!active || !payload || payload.length === 0) return null;
                                const pt = payload[0]?.payload as
                                  | (typeof scatter.allPoints)[number]
                                  | undefined;
                                if (!pt) return null;
                                return (
                                  <div className="rounded-lg border border-slate-700 bg-slate-950/95 px-3 py-2 text-[11px] font-mono shadow-xl space-y-1 max-w-xs">
                                    <div className="flex items-center justify-between gap-3 text-slate-400">
                                      <span>{pt.timeMs}</span>
                                      <span className="text-slate-500">{pt.sessionTag}</span>
                                    </div>
                                    <div className="flex flex-wrap items-center gap-1.5">
                                      <span
                                        className={`px-1.5 py-0.5 rounded font-bold text-[10px] ${
                                          pt.isHighStressCluster
                                            ? 'bg-rose-500/25 text-rose-200 border border-rose-400/50'
                                            : 'bg-sky-500/20 text-sky-200 border border-sky-400/40'
                                        }`}
                                      >
                                        {pt.isHighStressCluster
                                          ? isZh ? '高压集群触发' : 'HIGH-STRESS'
                                          : isZh ? '常规触发' : 'STANDARD'}
                                      </span>
                                      <span className="text-slate-200 font-semibold">
                                        {pt.topEvent}
                                      </span>
                                    </div>
                                    <div className="text-rose-300 font-semibold tabular-nums">
                                      Streak: <strong>{pt.streak}x</strong> (&gt;={pt.thresholdAtTrigger}x) ·{' '}
                                      Delta: <strong>+{pt.delta.toFixed(2)} pts</strong>
                                    </div>
                                    <div className="text-teal-300 text-[10.5px] tabular-nums">
                                      Score: {pt.startScore} -&gt; {pt.curScore} · Conf:{' '}
                                      <strong>{pt.confidencePct}%</strong> · {pt.windowSec}s
                                    </div>
                                    <div className="text-[10px] text-slate-400 truncate">
                                      Trail: [{pt.events.join(' -> ')}]
                                    </div>
                                    <div className="text-[9.5px] text-amber-300/90 pt-0.5 border-t border-slate-800">
                                      {isZh
                                        ? '点击散点可在时间线与下方列表高亮此触发记录'
                                        : 'Click point to highlight on timeline & trail list'}
                                    </div>
                                  </div>
                                );
                              }}
                            />
                            <Scatter
                              name={isZh ? '常规触发' : 'Standard Triggers'}
                              data={scatter.standardPoints}
                              fill="#38bdf8"
                              isAnimationActive={false}
                              onClick={(pointData) => {
                                const pt = pointData as unknown as
                                  | (typeof scatter.allPoints)[number]
                                  | undefined;
                                if (!pt?.id) return;
                                setSelectedTrendTriggerId((prev) =>
                                  prev === pt.id ? null : pt.id
                                );
                              }}
                              className="cursor-pointer"
                            >
                              {scatter.standardPoints.map((pt) => {
                                const isSel = selectedTrendTriggerId === pt.id;
                                return (
                                  <Cell
                                    key={`sc-std-${pt.id}`}
                                    fill={isSel ? '#fbbf24' : '#38bdf8'}
                                    fillOpacity={isSel ? 1 : 0.82}
                                    stroke={isSel ? '#ffffff' : '#0284c7'}
                                    strokeWidth={isSel ? 2.5 : 1.4}
                                  />
                                );
                              })}
                            </Scatter>
                            <Scatter
                              name={isZh ? '高压触发集群' : 'High-Stress Cluster'}
                              data={scatter.highStressPoints}
                              fill="#f43f5e"
                              isAnimationActive={false}
                              onClick={(pointData) => {
                                const pt = pointData as unknown as
                                  | (typeof scatter.allPoints)[number]
                                  | undefined;
                                if (!pt?.id) return;
                                setSelectedTrendTriggerId((prev) =>
                                  prev === pt.id ? null : pt.id
                                );
                              }}
                              className="cursor-pointer"
                            >
                              {scatter.highStressPoints.map((pt) => {
                                const isSel = selectedTrendTriggerId === pt.id;
                                return (
                                  <Cell
                                    key={`sc-hi-${pt.id}`}
                                    fill={isSel ? '#fbbf24' : '#f43f5e'}
                                    fillOpacity={isSel ? 1 : 0.9}
                                    stroke={isSel ? '#ffffff' : '#fecdd3'}
                                    strokeWidth={isSel ? 2.5 : 1.6}
                                  />
                                );
                              })}
                            </Scatter>
                          </ScatterChart>
                        </ResponsiveContainer>
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* Event Correlation & Streak Duration Breakdown + Trigger Occurrences Grid */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4 items-start">
                <div className="space-y-4">
                  {/* App Event Correlation Table */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-xs font-bold text-slate-900">
                          {isZh
                            ? '应用事件与连升趋势关联统计 (Event Correlation)'
                            : 'App Event Correlation Breakdown'}
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          {isZh
                            ? '点击任意事件行可在上方时间线图表中高亮对应的样本点。'
                            : 'Click any event row to highlight matching samples on the timeline chart above.'}
                        </p>
                      </div>
                      {trendAnalysisEventFilter !== 'ALL' && (
                        <button
                          type="button"
                          onClick={() => setTrendAnalysisEventFilter('ALL')}
                          className="px-2 py-1 rounded text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 cursor-pointer"
                        >
                          {isZh ? '显示全部' : 'Show All'}
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs font-mono">
                        <thead>
                          <tr className="border-b border-slate-200 text-[10.5px] text-slate-500">
                            <th className="py-1.5 pr-2 font-semibold">App Event</th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '样本数' : 'Samples'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '达标连升步' : 'Streak Steps'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '关联触发' : 'In Triggers'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '平均持续' : 'Avg Duration'}
                            </th>
                            <th className="py-1.5 pl-2 font-semibold text-right">
                              {isZh ? '峰值 Δ' : 'Peak Δ'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {trendAnalysisModel.eventStats.map((stat) => {
                            const isSelected = trendAnalysisEventFilter === stat.event;
                            return (
                              <tr
                                key={stat.event}
                                onClick={() =>
                                  setTrendAnalysisEventFilter((prev) =>
                                    prev === stat.event ? 'ALL' : stat.event
                                  )
                                }
                                className={`cursor-pointer transition-colors ${
                                  isSelected
                                    ? 'bg-sky-50 text-sky-900'
                                    : 'hover:bg-slate-50 text-slate-700'
                                }`}
                              >
                                <td className="py-2 pr-2 font-semibold flex items-center gap-1.5">
                                  <span
                                    className={`inline-block w-2 h-2 rounded-full shrink-0 ${
                                      stat.triggerInvolvementCount > 0
                                        ? 'bg-rose-500'
                                        : stat.streakStepCount > 0
                                          ? 'bg-amber-500'
                                          : 'bg-slate-300'
                                    }`}
                                  />
                                  <span className="truncate">{stat.event}</span>
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums">{stat.totalCount}</td>
                                <td className="py-2 px-2 text-right tabular-nums text-amber-700 font-semibold">
                                  {stat.streakStepCount}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums">
                                  <span
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-semibold ${
                                      stat.triggerInvolvementCount > 0
                                        ? 'bg-rose-100 text-rose-700'
                                        : 'bg-slate-100 text-slate-500'
                                    }`}
                                  >
                                    {stat.triggerInvolvementCount}
                                  </span>
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums text-indigo-700 font-semibold whitespace-nowrap">
                                  {stat.triggerDurationCount > 0
                                    ? formatStreakDuration(stat.avgStreakDurationMs)
                                    : '—'}
                                </td>
                                <td className="py-2 pl-2 text-right tabular-nums">
                                  {stat.maxDelta >= 0 ? '+' : ''}
                                  {stat.maxDelta.toFixed(2)}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr
                            title={
                              isZh
                                ? '汇总全部连升时长层级 (Short / Medium / Long) 的平均持续时间，直观反映整体高负载持续趋势'
                                : 'Aggregated streak duration averages across Short (<10s), Medium (10-60s), and Long (>=60s) tiers'
                            }
                            className="border-t border-slate-200 bg-slate-50/80 text-[11px] font-semibold text-slate-800"
                          >
                            <td className="py-2 pr-2">
                              <div>{isZh ? '全层级汇总 (All Tiers)' : 'All Tiers Summary'}</div>
                              <div className="text-[9.5px] font-normal text-slate-500 tabular-nums whitespace-nowrap">
                                {trendAnalysisModel.streakDurationBreakdown
                                  .map((row) => {
                                    const prefix =
                                      row.tier === 'short'
                                        ? isZh
                                          ? '短'
                                          : 'S'
                                        : row.tier === 'medium'
                                          ? isZh
                                            ? '中'
                                            : 'M'
                                          : isZh
                                            ? '长'
                                            : 'L';
                                    const val =
                                      row.count > 0
                                        ? formatStreakDuration(row.avgDurationMs)
                                        : '—';
                                    return `${prefix}: ${val}`;
                                  })
                                  .join(' · ')}
                              </div>
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {trendAnalysisModel.eventStatsSummary.totalSamples}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-amber-800 whitespace-nowrap">
                              {trendAnalysisModel.eventStatsSummary.totalStreakSteps}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-rose-700 whitespace-nowrap">
                              {trendAnalysisModel.eventStatsSummary.totalTriggers}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums text-indigo-800 font-bold whitespace-nowrap">
                              {trendAnalysisModel.eventStatsSummary.totalTriggers > 0
                                ? formatStreakDuration(
                                    trendAnalysisModel.eventStatsSummary.overallAvgDurationMs
                                  )
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">
                              {trendAnalysisModel.eventStatsSummary.peakDelta >= 0 ? '+' : ''}
                              {trendAnalysisModel.eventStatsSummary.peakDelta.toFixed(2)}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>

                  {/* Streak Duration Tier Breakdown Table */}
                  <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <h2 className="text-xs font-bold text-slate-900">
                          {isZh
                            ? '连升持续时长分级对比 (Streak Duration Breakdown)'
                            : 'Streak Duration Breakdown'}
                        </h2>
                        <p className="text-[11px] text-slate-500">
                          {isZh
                            ? '对比短时 (<10s)、中时 (10–60s) 与长时 (>=60s) 触发的平均持续时长与负载特征；点击行可聚焦对应层级。'
                            : 'Compare average streak duration across Short (<10s), Medium (10–60s), and Long (>=60s) tiers; click a row to isolate.'}
                        </p>
                      </div>
                      {(!trendStreakDurationFilter.short ||
                        !trendStreakDurationFilter.medium ||
                        !trendStreakDurationFilter.long) && (
                        <button
                          type="button"
                          onClick={() => {
                            setTrendStreakDurationFilter({
                              short: true,
                              medium: true,
                              long: true,
                            });
                            setSelectedTrendTriggerId(null);
                          }}
                          className="px-2 py-1 rounded text-[11px] font-mono bg-slate-100 hover:bg-slate-200 text-slate-700 border border-slate-200 whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          {isZh ? '显示全部' : 'Show All'}
                        </button>
                      )}
                    </div>

                    <div className="overflow-x-auto">
                      <table className="w-full text-left border-collapse text-xs font-mono">
                        <thead>
                          <tr className="border-b border-slate-200 text-[10.5px] text-slate-500">
                            <th className="py-1.5 pr-2 font-semibold">
                              {isZh ? '时长分级' : 'Duration Tier'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '触发数' : 'Triggers'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '平均持续' : 'Avg Duration'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '最长持续' : 'Max Duration'}
                            </th>
                            <th className="py-1.5 px-2 font-semibold text-right">
                              {isZh ? '均值 Δ' : 'Avg Δ'}
                            </th>
                            <th className="py-1.5 pl-2 font-semibold text-right">
                              {isZh ? '均值置信度' : 'Avg Conf'}
                            </th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-slate-100">
                          {trendAnalysisModel.streakDurationBreakdown.map((row) => {
                            const isTierActive = trendStreakDurationFilter[row.tier];
                            const isIsolated =
                              isTierActive &&
                              (['short', 'medium', 'long'] as const).every((t) =>
                                t === row.tier
                                  ? trendStreakDurationFilter[t]
                                  : !trendStreakDurationFilter[t]
                              );
                            const barColor =
                              row.tier === 'short'
                                ? 'bg-sky-500'
                                : row.tier === 'medium'
                                  ? 'bg-indigo-500'
                                  : 'bg-rose-500';
                            const tierLabel =
                              row.tier === 'short'
                                ? isZh
                                  ? '短时 <10s'
                                  : 'Short (<10s)'
                                : row.tier === 'medium'
                                  ? isZh
                                    ? '中时 10–60s'
                                    : 'Medium (10–60s)'
                                  : isZh
                                    ? '长时 >=60s'
                                    : 'Long (>=60s)';
                            const avgDurBadgeClass =
                              row.count === 0
                                ? 'text-slate-400'
                                : row.tier === 'short'
                                  ? 'text-sky-700 font-bold'
                                  : row.tier === 'medium'
                                    ? 'text-indigo-700 font-bold'
                                    : 'text-rose-700 font-bold';
                            return (
                              <tr
                                key={row.tier}
                                onClick={() => {
                                  if (isIsolated) {
                                    setTrendStreakDurationFilter({
                                      short: true,
                                      medium: true,
                                      long: true,
                                    });
                                  } else {
                                    setTrendStreakDurationFilter({
                                      short: row.tier === 'short',
                                      medium: row.tier === 'medium',
                                      long: row.tier === 'long',
                                    });
                                  }
                                  setSelectedTrendTriggerId(null);
                                }}
                                title={
                                  isIsolated
                                    ? isZh
                                      ? '点击恢复显示所有持续时长层级'
                                      : 'Click to show all duration tiers'
                                    : isZh
                                      ? `点击仅筛选 ${tierLabel} 触发记录`
                                      : `Click to filter only ${tierLabel} triggers`
                                }
                                className={`cursor-pointer transition-colors ${
                                  isIsolated
                                    ? 'bg-indigo-50/80 text-slate-900'
                                    : isTierActive
                                      ? 'hover:bg-slate-50 text-slate-700'
                                      : 'opacity-45 hover:opacity-75 text-slate-500'
                                }`}
                              >
                                <td className="py-2 pr-2 font-semibold whitespace-nowrap">
                                  <div className="inline-flex items-center gap-2">
                                    <span
                                      className={`inline-block w-1.5 h-3.5 rounded-xs shrink-0 ${barColor}`}
                                    />
                                    <span>{tierLabel}</span>
                                  </div>
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                                  <span className="font-semibold text-slate-800">{row.count}</span>
                                  <span className="text-[10px] text-slate-400 ml-1">
                                    ({row.sharePct}%)
                                  </span>
                                </td>
                                <td className={`py-2 px-2 text-right tabular-nums whitespace-nowrap ${avgDurBadgeClass}`}>
                                  {row.count > 0 ? formatStreakDuration(row.avgDurationMs) : '—'}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap text-slate-600">
                                  {row.count > 0 ? formatStreakDuration(row.maxDurationMs) : '—'}
                                </td>
                                <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                                  {row.count > 0
                                    ? `${row.avgDelta >= 0 ? '+' : ''}${row.avgDelta.toFixed(2)}`
                                    : '—'}
                                </td>
                                <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">
                                  {row.count > 0 ? `${row.avgConfidencePct}%` : '—'}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                        <tfoot>
                          <tr className="border-t border-slate-200 bg-slate-50/70 text-[11px] font-semibold text-slate-800">
                            <td className="py-2 pr-2 whitespace-nowrap">
                              {isZh ? '全部层级均值' : 'All Tiers Avg'}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {trendAnalysisModel.streakDurationOverall.count}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap text-slate-900">
                              {trendAnalysisModel.streakDurationOverall.count > 0
                                ? formatStreakDuration(
                                    trendAnalysisModel.streakDurationOverall.avgDurationMs
                                  )
                                : '—'}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap text-slate-700">
                              {trendAnalysisModel.streakDurationOverall.count > 0
                                ? formatStreakDuration(
                                    trendAnalysisModel.streakDurationOverall.maxDurationMs
                                  )
                                : '—'}
                            </td>
                            <td className="py-2 px-2 text-right tabular-nums whitespace-nowrap">
                              {trendAnalysisModel.streakDurationOverall.count > 0
                                ? `${
                                    trendAnalysisModel.streakDurationOverall.avgDelta >= 0 ? '+' : ''
                                  }${trendAnalysisModel.streakDurationOverall.avgDelta.toFixed(2)}`
                                : '—'}
                            </td>
                            <td className="py-2 pl-2 text-right tabular-nums whitespace-nowrap">
                              {trendAnalysisModel.streakDurationOverall.count > 0
                                ? `${trendAnalysisModel.streakDurationOverall.avgConfidencePct}%`
                                : '—'}
                            </td>
                          </tr>
                        </tfoot>
                      </table>
                    </div>
                  </div>
                </div>

                {/* Trigger-to-Event Trail List */}
                {(() => {
                  const trimmedTrailQuery = trendEventTrailQuery.trim();
                  const trailQueryTokens = parseEventTrailSearchTokens(trimmedTrailQuery);
                  const cutoffMsForTrailList =
                    trendAnalysisDateRange === 'ALL'
                      ? null
                      : Date.now() -
                        (trendAnalysisDateRange === '1H'
                          ? 60 * 60 * 1000
                          : trendAnalysisDateRange === '6H'
                            ? 6 * 60 * 60 * 1000
                            : 24 * 60 * 60 * 1000);
                  const preStatusOccurrences = highUsageTrendOccurrences.filter((occ) => {
                    if (cutoffMsForTrailList !== null && occ.triggeredAtMs < cutoffMsForTrailList) {
                      return false;
                    }
                    const matchesConfidence =
                      occ.triggerConfidencePct >= 80
                        ? trendConfidenceFilter.high
                        : occ.triggerConfidencePct >= 55
                          ? trendConfidenceFilter.medium
                          : trendConfidenceFilter.low;
                    if (!matchesConfidence) return false;
                    const durationTier = classifyStreakDurationTier(occ.streakDurationMs);
                    const matchesDuration =
                      durationTier === 'short'
                        ? trendStreakDurationFilter.short
                        : durationTier === 'medium'
                          ? trendStreakDurationFilter.medium
                          : trendStreakDurationFilter.long;
                    if (!matchesDuration) return false;
                    const matchesHour =
                      selectedHeatmapHour === null ||
                      new Date(occ.triggeredAtMs).getHours() === selectedHeatmapHour;
                    const matchesCorrCell =
                      selectedCorrelationCell === null ||
                      `${classifyStreakCountBucket(occ.consecutiveIncreases)}:${classifyScoreDeltaBucket(occ.delta)}` ===
                        selectedCorrelationCell;
                    return matchesHour && matchesCorrCell;
                  });
                  const auditStatusCounts = preStatusOccurrences.reduce(
                    (acc, occ) => {
                      if (occ.status === 'archived') {
                        acc.archived += 1;
                      } else {
                        acc.active += 1;
                      }
                      return acc;
                    },
                    { active: 0, archived: 0 }
                  );
                  const preTrailOccurrences = trendAnalysisModel.rangeOccurrences.filter((occ) => {
                    const matchesHour =
                      selectedHeatmapHour === null ||
                      new Date(occ.triggeredAtMs).getHours() === selectedHeatmapHour;
                    const matchesCorrCell =
                      selectedCorrelationCell === null ||
                      `${classifyStreakCountBucket(occ.consecutiveIncreases)}:${classifyScoreDeltaBucket(occ.delta)}` ===
                        selectedCorrelationCell;
                    return matchesHour && matchesCorrCell;
                  });
                  const visibleRangeOccurrences = trimmedTrailQuery
                    ? preTrailOccurrences.filter((occ) =>
                        matchesEventTrailQuery(occ.events, trimmedTrailQuery)
                      )
                    : preTrailOccurrences;

                  // Derive top recurring 2-step sequences for quick filtering
                  const topTrailSequences = (() => {
                    const pairCounts = new Map<string, number>();
                    for (const occ of preTrailOccurrences) {
                      const seenInOcc = new Set<string>();
                      for (let i = 0; i < occ.events.length - 1; i++) {
                        const pair = `${occ.events[i]} -> ${occ.events[i + 1]}`;
                        if (!seenInOcc.has(pair)) {
                          seenInOcc.add(pair);
                          pairCounts.set(pair, (pairCounts.get(pair) ?? 0) + 1);
                        }
                      }
                    }
                    return Array.from(pairCounts.entries())
                      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                      .slice(0, 4)
                      .map(([seq, count]) => ({ seq, count }));
                  })();

                  const selectedCorrCellInfo = selectedCorrelationCell
                    ? trendAnalysisModel.streakDeltaCorrelation.cellMap.get(
                        selectedCorrelationCell
                      ) ?? null
                    : null;
                  const occurrenceById = new Map(
                    highUsageTrendOccurrences.map((item) => [item.id, item])
                  );
                  const compareOccA = trendCompareIds[0]
                    ? occurrenceById.get(trendCompareIds[0]) ?? null
                    : null;
                  const compareOccB =
                    trendCompareIds[1] && trendCompareIds[1] !== trendCompareIds[0]
                      ? occurrenceById.get(trendCompareIds[1]) ?? null
                      : null;
                  const compareSelectedCount =
                    (compareOccA ? 1 : 0) + (compareOccB ? 1 : 0);
                  return (
                    <>
                <div className="rounded-xl border border-slate-200 bg-white p-4 shadow-sm space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div>
                      <h2 className="text-xs font-bold text-slate-900">
                        {isZh
                          ? '触发记录与完整事件链路 (Trigger Event Trails)'
                          : 'High Usage Trend Trigger Trails'}
                      </h2>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-slate-500">
                        <span>
                          {isZh
                            ? '点击触发条目可高亮对应阴影区间，点击事件标签可筛选同类事件。'
                            : 'Select a trigger card to emphasize its shaded corridor, or click an event pill to filter the chart.'}
                        </span>
                        <span className="inline-flex items-center gap-2 text-[10px] font-mono text-slate-500">
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-emerald-500 inline-block" />
                            <span>{isZh ? '边框 >=80% 高置信' : '>=80% High'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-yellow-400 inline-block" />
                            <span>{isZh ? '>=55% 中等' : '>=55% Med'}</span>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <span className="w-2 h-2 rounded-full bg-red-500 inline-block" />
                            <span>{isZh ? '<55% 低置信' : '<55% Low'}</span>
                          </span>
                        </span>
                      </div>
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {selectedHeatmapHour !== null && (
                        <button
                          type="button"
                          onClick={() => setSelectedHeatmapHour(null)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-rose-50 hover:bg-rose-100 text-rose-700 border border-rose-200 text-[10px] font-mono font-semibold cursor-pointer"
                        >
                          {isZh
                            ? `${String(selectedHeatmapHour).padStart(2, '0')}:00 时段 ×`
                            : `Hour ${String(selectedHeatmapHour).padStart(2, '0')}:00 ×`}
                        </button>
                      )}
                      {selectedCorrCellInfo && (
                        <button
                          type="button"
                          onClick={() => setSelectedCorrelationCell(null)}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-50 hover:bg-amber-100 text-amber-800 border border-amber-200 text-[10px] font-mono font-semibold cursor-pointer"
                        >
                          {isZh
                            ? `矩阵 ${selectedCorrCellInfo.streakLabel} · ${selectedCorrCellInfo.deltaShortLabel} ×`
                            : `Matrix ${selectedCorrCellInfo.streakLabel} · ${selectedCorrCellInfo.deltaShortLabel} ×`}
                        </button>
                      )}
                      {trimmedTrailQuery && (
                        <button
                          type="button"
                          onClick={() => setTrendEventTrailQuery('')}
                          className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-sky-50 hover:bg-sky-100 text-sky-800 border border-sky-200 text-[10px] font-mono font-semibold cursor-pointer"
                        >
                          {isZh
                            ? `事件链: ${trimmedTrailQuery} ×`
                            : `Trail: ${trimmedTrailQuery} ×`}
                        </button>
                      )}
                      {(() => {
                        const compoundedHighCount = visibleRangeOccurrences.filter(
                          (o) =>
                            o.wasHighBatteryImpact ?? o.curScore >= highBatteryImpactThreshold
                        ).length;
                        if (compoundedHighCount === 0) return null;
                        return (
                          <span
                            title={
                              isZh
                                ? '触发时 Battery Impact 同时处于 High 区间的复合压力事件数量'
                                : 'Trend alerts triggered while Battery Impact was in the High range'
                            }
                            className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-800 border border-amber-300 text-[10px] font-mono font-semibold"
                          >
                            <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                            <span>
                              {isZh
                                ? `${compoundedHighCount} 次复合高负载`
                                : `${compoundedHighCount} High-Impact`}
                            </span>
                          </span>
                        );
                      })()}
                      <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                        {trendAnalysisDateRange === 'ALL' &&
                        trendAuditStatusFilter === 'ALL' &&
                        selectedHeatmapHour === null &&
                        selectedCorrelationCell === null &&
                        !trimmedTrailQuery &&
                        trendConfidenceFilter.high &&
                        trendConfidenceFilter.medium &&
                        trendConfidenceFilter.low &&
                        trendStreakDurationFilter.short &&
                        trendStreakDurationFilter.medium &&
                        trendStreakDurationFilter.long
                          ? `${highUsageTrendOccurrences.length} ${isZh ? '条触发' : 'triggers'}`
                          : `${visibleRangeOccurrences.length}/${highUsageTrendOccurrences.length} ${isZh ? '条触发' : 'triggers'}`}
                      </span>
                      <button
                        type="button"
                        disabled={highUsageTrendOccurrences.length < 2}
                        onClick={() => handleOpenCompareModal(visibleRangeOccurrences)}
                        title={
                          highUsageTrendOccurrences.length < 2
                            ? isZh
                              ? '至少需要 2 条不同的 High Usage Trend 触发记录才能开启并排对比'
                              : 'Requires at least 2 recorded occurrences to launch side-by-side comparison'
                            : isZh
                              ? '打开并排对比工具（对比两条不同趋势触发的事件链与分数轨迹）'
                              : 'Open side-by-side Comparison Tool for two trend occurrences'
                        }
                        className={`inline-flex items-center gap-1 px-2.5 py-1 rounded border text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
                          highUsageTrendOccurrences.length < 2
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : compareSelectedCount === 2
                              ? 'bg-indigo-600 hover:bg-indigo-500 border-indigo-600 text-white font-semibold cursor-pointer'
                              : 'bg-indigo-50 hover:bg-indigo-100 border-indigo-200 text-indigo-800 font-semibold cursor-pointer'
                        }`}
                      >
                        <GitCompareArrows className="w-3 h-3 shrink-0" />
                        <span className="tabular-nums">
                          {isZh
                            ? compareSelectedCount > 0
                              ? `对比 (${compareSelectedCount}/2)`
                              : '并排对比'
                            : compareSelectedCount > 0
                              ? `Compare (${compareSelectedCount}/2)`
                              : 'Compare'}
                        </span>
                      </button>
                      <div className="inline-flex items-center rounded border border-slate-200 bg-slate-50 p-0.5 text-[10.5px] font-mono shrink-0">
                        <button
                          type="button"
                          onClick={() => {
                            setTrendAuditStatusFilter('ALL');
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={trendAuditStatusFilter === 'ALL'}
                          className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendAuditStatusFilter === 'ALL'
                              ? 'bg-slate-900 text-white font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '全部审计' : 'All'} ({preStatusOccurrences.length})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTrendAuditStatusFilter('active');
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={trendAuditStatusFilter === 'active'}
                          className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendAuditStatusFilter === 'active'
                              ? 'bg-emerald-600 text-white font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '活跃' : 'Active'} ({auditStatusCounts.active})
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setTrendAuditStatusFilter('archived');
                            setSelectedTrendTriggerId(null);
                          }}
                          aria-pressed={trendAuditStatusFilter === 'archived'}
                          className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                            trendAuditStatusFilter === 'archived'
                              ? 'bg-slate-700 text-white font-semibold'
                              : 'text-slate-600 hover:text-slate-900'
                          }`}
                        >
                          {isZh ? '已归档 >24h' : 'Archived >24h'} ({auditStatusCounts.archived})
                        </button>
                      </div>
                      <button
                        type="button"
                        disabled={highUsageTrendOccurrences.length === 0}
                        onClick={() => syncTrendOccurrenceArchiveStatuses('manual')}
                        title={
                          isZh
                            ? '批量检查并同步状态：将超过 24 小时的记录标记为 archived，并保留用于审计'
                            : 'Run batch status sync: mark occurrences older than 24h as archived while retaining them for audit'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-mono transition-colors whitespace-nowrap shrink-0 ${
                          highUsageTrendOccurrences.length === 0
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 cursor-pointer'
                        }`}
                      >
                        <Archive className="w-3 h-3 text-slate-600 shrink-0" />
                        <span>{isZh ? '归档同步' : 'Sync Archive'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={visibleRangeOccurrences.length === 0}
                        onClick={() => setTrendCsvPreviewOpen(true)}
                        title={
                          isZh
                            ? '下载前预览即将导出的 CSV 表格与原始内容'
                            : 'Preview CSV rows and columns before downloading'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-mono transition-colors ${
                          visibleRangeOccurrences.length === 0
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : 'bg-white hover:bg-slate-100 border-slate-200 text-slate-700 cursor-pointer'
                        }`}
                      >
                        <Eye className="w-3 h-3 text-slate-600" />
                        <span>{isZh ? '预览' : 'Preview'}</span>
                      </button>
                      <button
                        type="button"
                        disabled={visibleRangeOccurrences.length === 0}
                        onClick={() =>
                          handleExportTrendOccurrencesCsv(visibleRangeOccurrences)
                        }
                        title={
                          isZh
                            ? '导出当前触发记录、事件链与连升数据为 CSV'
                            : 'Export displayed High Usage Trend occurrences (with event trails and streak data) as CSV'
                        }
                        className={`inline-flex items-center gap-1 px-2 py-1 rounded border text-[11px] font-mono transition-colors ${
                          visibleRangeOccurrences.length === 0
                            ? 'bg-slate-100 border-slate-200 text-slate-400 cursor-not-allowed'
                            : trendCsvExported
                              ? 'bg-emerald-50 border-emerald-300 text-emerald-700 cursor-pointer'
                              : 'bg-slate-50 hover:bg-slate-100 border-slate-200 text-slate-700 cursor-pointer'
                        }`}
                      >
                        {trendCsvExported ? (
                          <Check className="w-3 h-3 text-emerald-600" />
                        ) : (
                          <Download className="w-3 h-3 text-sky-600" />
                        )}
                        <span>
                          {trendCsvExported
                            ? isZh ? '已导出 CSV' : 'CSV Exported'
                            : isZh ? '导出 CSV' : 'Export CSV'}
                        </span>
                      </button>
                    </div>
                  </div>

                  {/* Event Trail Sequence Filter Bar */}
                  <div className="pt-2.5 border-t border-slate-100 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <div className="relative flex-1 min-w-[220px]">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                        <input
                          type="text"
                          value={trendEventTrailQuery}
                          onChange={(e) => setTrendEventTrailQuery(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape' && trendEventTrailQuery) {
                              e.preventDefault();
                              setTrendEventTrailQuery('');
                            }
                          }}
                          aria-label={
                            isZh
                              ? '按事件序列筛选触发记录 (Event Trail Filter)'
                              : 'Event Trail Filter: search app event sequences'
                          }
                          placeholder={
                            isZh
                              ? '按事件序列检索触发记录（如 APP_OPEN -> QUERY_SENT 或 TREND_STEP）...'
                              : 'Filter by event trail sequence (e.g. APP_OPEN -> QUERY_SENT or TREND_STEP)...'
                          }
                          className="w-full rounded-md border border-slate-200 bg-slate-50/70 pl-8 pr-8 py-1.5 text-[11.5px] font-mono text-slate-900 placeholder:text-slate-400 focus:bg-white focus:border-sky-500 focus:outline-none transition-colors"
                        />
                        {trendEventTrailQuery && (
                          <button
                            type="button"
                            onClick={() => setTrendEventTrailQuery('')}
                            aria-label={isZh ? '清空事件链筛选' : 'Clear event trail filter'}
                            className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 hover:bg-slate-200/70 cursor-pointer"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                      <div className="flex items-center gap-1.5 text-[10.5px] font-mono text-slate-500 tabular-nums whitespace-nowrap shrink-0">
                        <Filter className="w-3 h-3 text-slate-400 shrink-0" />
                        <span>
                          {trimmedTrailQuery
                            ? isZh
                              ? `序列匹配 ${visibleRangeOccurrences.length}/${preTrailOccurrences.length}`
                              : `Matched ${visibleRangeOccurrences.length}/${preTrailOccurrences.length}`
                            : isZh
                              ? '支持 -> 或空格分隔有序匹配'
                              : 'Supports -> or space-ordered sequences'}
                        </span>
                      </div>
                    </div>

                    {topTrailSequences.length > 0 && (
                      <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono">
                        <span className="text-slate-400 whitespace-nowrap shrink-0">
                          {isZh ? '常见序列:' : 'Frequent sequences:'}
                        </span>
                        {topTrailSequences.map(({ seq, count }) => {
                          const isSeqActive =
                            trimmedTrailQuery.toUpperCase() === seq.toUpperCase();
                          return (
                            <button
                              key={seq}
                              type="button"
                              onClick={() =>
                                setTrendEventTrailQuery(isSeqActive ? '' : seq)
                              }
                              aria-pressed={isSeqActive}
                              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border transition-colors whitespace-nowrap shrink-0 tabular-nums cursor-pointer ${
                                isSeqActive
                                  ? 'bg-sky-600 border-sky-600 text-white font-semibold'
                                  : 'bg-slate-50 border-slate-200 text-slate-600 hover:bg-slate-100 hover:border-slate-300 hover:text-slate-900'
                              }`}
                            >
                              <span>{seq}</span>
                              <span className={isSeqActive ? 'text-sky-100' : 'text-slate-400'}>
                                ({count})
                              </span>
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Side-by-Side Comparison Selection Dock */}
                  {compareSelectedCount > 0 && (
                    <div className="rounded-lg border border-indigo-200 bg-indigo-50/50 px-3 py-2 flex flex-wrap items-center justify-between gap-2.5 text-[11px] font-mono">
                      <div className="flex flex-wrap items-center gap-2 min-w-0">
                        <GitCompareArrows className="w-3.5 h-3.5 text-indigo-600 shrink-0" />
                        <span className="font-semibold text-slate-900 whitespace-nowrap">
                          {isZh ? '并排对比槽位' : 'Comparison Tray'}
                        </span>
                        <span aria-hidden="true" className="text-slate-300">
                          ·
                        </span>
                        {compareOccA ? (
                          <span className="inline-flex items-center gap-1.5 text-indigo-800 tabular-nums">
                            <span className="font-bold">A:</span>
                            <span>{compareOccA.timeMs}</span>
                            <span className="text-slate-500">
                              ({compareOccA.consecutiveIncreases}x, +{compareOccA.delta.toFixed(2)})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleCompareOccurrence(compareOccA.id)}
                              aria-label={isZh ? '移除对比槽位 A' : 'Remove Occurrence A'}
                              className="text-slate-400 hover:text-slate-800 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {isZh ? 'A: 请从下方列表选择' : 'A: Pick from list below'}
                          </span>
                        )}

                        <button
                          type="button"
                          disabled={!compareOccA && !compareOccB}
                          onClick={handleSwapCompareOccurrences}
                          title={isZh ? '交换 A / B 槽位' : 'Swap A and B'}
                          className="p-1 rounded border border-indigo-200 bg-white hover:bg-indigo-100 text-indigo-700 disabled:opacity-40 cursor-pointer"
                        >
                          <ArrowLeftRight className="w-3 h-3" />
                        </button>

                        {compareOccB ? (
                          <span className="inline-flex items-center gap-1.5 text-rose-700 tabular-nums">
                            <span className="font-bold">B:</span>
                            <span>{compareOccB.timeMs}</span>
                            <span className="text-slate-500">
                              ({compareOccB.consecutiveIncreases}x, +{compareOccB.delta.toFixed(2)})
                            </span>
                            <button
                              type="button"
                              onClick={() => handleToggleCompareOccurrence(compareOccB.id)}
                              aria-label={isZh ? '移除对比槽位 B' : 'Remove Occurrence B'}
                              className="text-slate-400 hover:text-slate-800 cursor-pointer"
                            >
                              <X className="w-3 h-3" />
                            </button>
                          </span>
                        ) : (
                          <span className="text-slate-500">
                            {isZh ? 'B: 再选 1 条记录以启用对比' : 'B: Pick 2nd occurrence below'}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={handleClearCompareOccurrences}
                          className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-600 text-[10.5px] cursor-pointer whitespace-nowrap"
                        >
                          {isZh ? '清空' : 'Clear'}
                        </button>
                        <button
                          type="button"
                          disabled={!compareOccA || !compareOccB}
                          onClick={() => setTrendCompareModalOpen(true)}
                          className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded text-[11px] font-semibold transition-colors whitespace-nowrap ${
                            compareOccA && compareOccB
                              ? 'bg-indigo-600 hover:bg-indigo-500 text-white cursor-pointer'
                              : 'bg-slate-200 text-slate-400 cursor-not-allowed'
                          }`}
                        >
                          <GitCompareArrows className="w-3 h-3" />
                          <span>{isZh ? '打开并排对比' : 'Compare Side-by-Side'}</span>
                        </button>
                      </div>
                    </div>
                  )}

                  {visibleRangeOccurrences.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-5 text-center space-y-2">
                      <div className="text-xs font-medium text-slate-700">
                        {trimmedTrailQuery
                          ? isZh
                            ? `事件链中不包含序列 "${trimmedTrailQuery}"`
                            : `No occurrence trails match sequence "${trimmedTrailQuery}"`
                          : selectedHeatmapHour !== null || selectedCorrelationCell !== null
                            ? isZh
                              ? '当前所选热力图网格或时段内暂无匹配的触发记录'
                              : 'No matching triggers for the selected heatmap cell or hour filter'
                            : trendAuditStatusFilter === 'active' &&
                                trendAnalysisModel.archiveAuditCounts.archived > 0 &&
                                trendAnalysisModel.archiveAuditCounts.active === 0
                              ? isZh
                                ? '已隐藏超过 24 小时的归档记录（当前无活跃记录）'
                                : 'Archived (>24h) entries are hidden (no active triggers in range)'
                              : trendAuditStatusFilter === 'archived' &&
                                  trendAnalysisModel.archiveAuditCounts.archived === 0 &&
                                  trendAnalysisModel.dateRangeOccurrenceCount > 0
                                ? isZh
                                  ? '当前时间范围内暂无超过 24 小时的已归档触发记录'
                                  : 'No archived (>24h) triggers in the selected date range'
                                : (!trendConfidenceFilter.high ||
                                      !trendConfidenceFilter.medium ||
                                      !trendConfidenceFilter.low ||
                                      !trendStreakDurationFilter.short ||
                                      !trendStreakDurationFilter.medium ||
                                      !trendStreakDurationFilter.long) &&
                                    trendAnalysisModel.dateRangeOccurrenceCount > 0
                                  ? isZh
                                    ? '当前筛选条件下暂无匹配的触发记录'
                                    : 'No High Usage Trend triggers match the active filters'
                                  : trendAnalysisDateRange === 'ALL' || highUsageTrendOccurrences.length === 0
                                    ? isZh
                                      ? '当前暂无 High Usage Trend 触发记录'
                                      : 'No High Usage Trend triggers recorded yet'
                                    : isZh
                                      ? '所选时间范围内暂无 High Usage Trend 触发记录'
                                      : 'No High Usage Trend triggers recorded in the selected date range'}
                      </div>
                      <p className="text-[11px] text-slate-500">
                        {trimmedTrailQuery
                          ? isZh
                            ? '可尝试简化关键词（如仅输入单一事件名或用 -> 连接两个关键事件），或点击下方按钮清空序列过滤。'
                            : 'Try shortening the sequence query (e.g. a single event or A -> B) or clear the Event Trail Filter below.'
                          : selectedHeatmapHour !== null || selectedCorrelationCell !== null
                            ? isZh
                              ? '点击下方按钮清除热力图选中条件，恢复查看触发记录。'
                              : 'Clear the active heatmap selection below to view all triggers in range.'
                            : trendAuditStatusFilter === 'active' &&
                                trendAnalysisModel.archiveAuditCounts.archived > 0 &&
                                trendAnalysisModel.archiveAuditCounts.active === 0
                              ? isZh
                                ? `当前时间范围内有 ${trendAnalysisModel.archiveAuditCounts.archived} 条超过 24 小时的记录已被归档隐藏，点击下方按钮可查看全部归档审计记录。`
                                : `${trendAnalysisModel.archiveAuditCounts.archived} archived (>24h) occurrence${trendAnalysisModel.archiveAuditCounts.archived === 1 ? '' : 's'} retained for audit ${trendAnalysisModel.archiveAuditCounts.archived === 1 ? 'is' : 'are'} currently hidden. Click below to show archived entries.`
                              : trendAuditStatusFilter === 'archived' &&
                                  trendAnalysisModel.archiveAuditCounts.archived === 0 &&
                                  trendAnalysisModel.dateRangeOccurrenceCount > 0
                                ? isZh
                                  ? '触发记录将在超过 24 小时后由批量状态同步自动移入 archived 状态。点击下方按钮查看活跃记录。'
                                  : 'Occurrences automatically move to archived status 24 hours after triggering. Click below to view active entries.'
                                : (!trendConfidenceFilter.high ||
                                      !trendConfidenceFilter.medium ||
                                      !trendConfidenceFilter.low ||
                                      !trendStreakDurationFilter.short ||
                                      !trendStreakDurationFilter.medium ||
                                      !trendStreakDurationFilter.long) &&
                                    trendAnalysisModel.dateRangeOccurrenceCount > 0
                                  ? isZh
                                    ? `当前时间范围内共有 ${trendAnalysisModel.dateRangeOccurrenceCount} 条记录被置信度或持续时长筛选器隐藏，可点击下方按钮恢复显示。`
                                    : `${trendAnalysisModel.dateRangeOccurrenceCount} trigger${trendAnalysisModel.dateRangeOccurrenceCount === 1 ? '' : 's'} hidden by active Confidence or Streak Duration filters.`
                                  : trendAnalysisDateRange !== 'ALL' && highUsageTrendOccurrences.length > 0
                                    ? isZh
                                      ? '尝试将图表右上角时间范围切换为更长窗口（如 All Time）查看历史触发。'
                                      : 'Try expanding the date-range selector above (e.g. All Time) to inspect earlier triggers.'
                                    : isZh
                                      ? '点击上方「模拟 5m 趋势触发」或在模拟器连续发送提问，即可在时间线上叠加触发标记与事件链路。'
                                      : 'Click "Simulate 5m Trend" above or send consecutive queries in the simulator to overlay triggers onto the timeline.'}
                      </p>
                      <div className="flex flex-wrap items-center justify-center gap-2">
                        {trimmedTrailQuery && (
                          <button
                            type="button"
                            onClick={() => setTrendEventTrailQuery('')}
                            className="px-3 py-1 rounded bg-sky-700 hover:bg-sky-600 text-white text-[11px] font-mono cursor-pointer"
                          >
                            {isZh ? '清空事件链筛选' : 'Clear Event Trail Filter'}
                          </button>
                        )}
                        {selectedHeatmapHour !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedHeatmapHour(null)}
                            className="px-3 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-mono cursor-pointer"
                          >
                            {isZh ? '显示全部时段' : 'Show All Hours'}
                          </button>
                        )}
                        {selectedCorrelationCell !== null && (
                          <button
                            type="button"
                            onClick={() => setSelectedCorrelationCell(null)}
                            className="px-3 py-1 rounded bg-amber-700 hover:bg-amber-600 text-white text-[11px] font-mono cursor-pointer"
                          >
                            {isZh ? '清除矩阵组合筛选' : 'Clear Matrix Cell Filter'}
                          </button>
                        )}
                        {trendAuditStatusFilter !== 'ALL' &&
                          trendAnalysisModel.dateRangeOccurrenceCount > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                setTrendAuditStatusFilter('ALL');
                                setSelectedTrendTriggerId(null);
                              }}
                              className="px-3 py-1 rounded bg-slate-800 hover:bg-slate-700 text-white text-[11px] font-mono cursor-pointer"
                            >
                              {trendAuditStatusFilter === 'active'
                                ? isZh
                                  ? '显示已归档 (>24h) 记录'
                                  : 'Show Archived (>24h) Entries'
                                : isZh
                                  ? '查看全部审计记录'
                                  : 'Show All Audit Entries'}
                            </button>
                          )}
                        {(!trendConfidenceFilter.high ||
                          !trendConfidenceFilter.medium ||
                          !trendConfidenceFilter.low) &&
                          trendAnalysisModel.dateRangeOccurrenceCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setTrendConfidenceFilter({ high: true, medium: true, low: true })
                              }
                              className="px-3 py-1 rounded bg-emerald-700 hover:bg-emerald-600 text-white text-[11px] font-mono cursor-pointer"
                            >
                              {isZh ? '重置置信度筛选' : 'Show All Confidence Levels'}
                            </button>
                          )}
                        {(!trendStreakDurationFilter.short ||
                          !trendStreakDurationFilter.medium ||
                          !trendStreakDurationFilter.long) &&
                          trendAnalysisModel.dateRangeOccurrenceCount > 0 && (
                            <button
                              type="button"
                              onClick={() =>
                                setTrendStreakDurationFilter({
                                  short: true,
                                  medium: true,
                                  long: true,
                                })
                              }
                              className="px-3 py-1 rounded bg-indigo-700 hover:bg-indigo-600 text-white text-[11px] font-mono cursor-pointer"
                            >
                              {isZh ? '重置持续时长筛选' : 'Show All Durations'}
                            </button>
                          )}
                      </div>
                    </div>
                  ) : (
                    <div className="space-y-2 max-h-80 overflow-y-auto pr-1">
                      {visibleRangeOccurrences.map((occ) => {
                        const isSelected = selectedTrendTriggerId === occ.id;
                        const compareSlot =
                          compareOccA?.id === occ.id
                            ? 'A'
                            : compareOccB?.id === occ.id
                              ? 'B'
                              : null;
                        const isHighRangeStress =
                          occ.wasHighBatteryImpact ?? occ.curScore >= highBatteryImpactThreshold;
                        const highThresholdLabel =
                          occ.highBatteryThresholdAtTrigger ?? highBatteryImpactThreshold;
                        const confidenceLevel =
                          occ.triggerConfidencePct >= 80
                            ? 'high'
                            : occ.triggerConfidencePct >= 55
                              ? 'medium'
                              : 'low';
                        const confidenceBorderClasses =
                          confidenceLevel === 'high'
                            ? isSelected
                              ? 'border-emerald-600 border-l-emerald-600 ring-2 ring-emerald-400/50 shadow-sm'
                              : 'border-emerald-500 border-l-emerald-600 hover:border-emerald-600'
                            : confidenceLevel === 'medium'
                              ? isSelected
                                ? 'border-yellow-500 border-l-yellow-500 ring-2 ring-yellow-400/55 shadow-sm'
                                : 'border-yellow-400 border-l-yellow-500 hover:border-yellow-500'
                              : isSelected
                                ? 'border-red-600 border-l-red-600 ring-2 ring-red-400/50 shadow-sm'
                                : 'border-red-500 border-l-red-600 hover:border-red-600';
                        const cardSurfaceClasses = isHighRangeStress
                          ? isSelected
                            ? 'bg-gradient-to-r from-amber-50 via-orange-50/90 to-rose-50/85'
                            : 'bg-gradient-to-r from-amber-50/75 via-orange-50/45 to-rose-50/35'
                          : isSelected
                            ? 'bg-rose-50/60'
                            : 'bg-slate-50/60 hover:bg-slate-50';
                        return (
                          <div
                            key={occ.id}
                            onClick={() =>
                              setSelectedTrendTriggerId((prev) => (prev === occ.id ? null : occ.id))
                            }
                            className={`rounded-lg border border-l-4 p-3 space-y-2 cursor-pointer transition-colors ${confidenceBorderClasses} ${cardSurfaceClasses}`}
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="px-1.5 py-0.5 rounded bg-rose-600 text-white font-semibold">
                                  {occ.consecutiveIncreases}x &gt;= {occ.thresholdAtTrigger}x
                                </span>
                                <span
                                  title={
                                    isZh
                                      ? `连升持续时长 (Streak Duration): 从起点 (${occ.streakStartTimeMs}) 到触发告警 (${occ.timeMs}) 共耗时 ${formatStreakDuration(occ.streakDurationMs)}`
                                      : `Streak Duration: ${formatStreakDuration(occ.streakDurationMs)} elapsed from streak start (${occ.streakStartTimeMs}) to trigger (${occ.timeMs})`
                                  }
                                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-indigo-50 text-indigo-800 border border-indigo-200 font-semibold tabular-nums"
                                >
                                  <Clock className="w-3 h-3 text-indigo-600 shrink-0" />
                                  <span>
                                    {isZh
                                      ? `持续时长 ${formatStreakDuration(occ.streakDurationMs)}`
                                      : `Streak Duration: ${formatStreakDuration(occ.streakDurationMs)}`}
                                  </span>
                                </span>
                                {isHighRangeStress && (
                                  <span
                                    title={
                                      isZh
                                        ? `复合高负载事件：触发时 Battery Impact (${occ.curScore}) 处于 High 区间 (>=${highThresholdLabel} pts)`
                                        : `Compounded Stress Event: triggered while Battery Impact (${occ.curScore}) was in High range (>=${highThresholdLabel} pts)`
                                    }
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300 font-semibold"
                                  >
                                    <AlertTriangle className="w-3 h-3 text-amber-600 shrink-0" />
                                    <span>
                                      {isZh
                                        ? `HIGH 负载 (>=${highThresholdLabel})`
                                        : `HIGH IMPACT (>=${highThresholdLabel})`}
                                    </span>
                                  </span>
                                )}
                                {occ.status === 'archived' && (
                                  <span
                                    title={
                                      occ.archivedAtMs
                                        ? isZh
                                          ? `已超过 24 小时并在状态批量同步时归档留存审计 (${new Date(occ.archivedAtMs).toLocaleString()})`
                                          : `Archived (>24h old) by batch status sync for audit retention (${new Date(occ.archivedAtMs).toLocaleString()})`
                                        : isZh
                                          ? '已超过 24 小时并归档留存审计'
                                          : 'Archived (>24h) · Retained for audit'
                                    }
                                    className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-slate-200/80 text-slate-700 border border-slate-300 font-semibold"
                                  >
                                    <Archive className="w-3 h-3 text-slate-600 shrink-0" />
                                    <span>
                                      {isZh ? '已归档 · 审计保留' : 'ARCHIVED · AUDIT'}
                                    </span>
                                  </span>
                                )}
                                <span
                                  className={`font-semibold ${
                                    isHighRangeStress ? 'text-amber-900' : 'text-slate-800'
                                  }`}
                                >
                                  {occ.startScore} -&gt; {occ.curScore} (+{occ.delta.toFixed(2)} pts)
                                </span>
                                <span className="text-slate-500">{occ.timeMs}</span>
                              </div>
                              <div className="flex items-center gap-2 shrink-0">
                                {occ.scores.length > 0 && (
                                  <TrendScoreSparkline
                                    points={occ.scores}
                                    compact
                                    active={isSelected}
                                    isZh={isZh}
                                  />
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleToggleCompareOccurrence(occ.id);
                                  }}
                                  aria-pressed={compareSlot !== null}
                                  title={
                                    compareSlot
                                      ? isZh
                                        ? `已选为对比项 ${compareSlot}（点击取消选中）`
                                        : `Selected as Occurrence ${compareSlot} (click to remove)`
                                      : isZh
                                        ? '加入并排对比槽位'
                                        : 'Select for side-by-side comparison'
                                  }
                                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded border text-[10px] font-mono font-semibold transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                                    compareSlot === 'A'
                                      ? 'bg-indigo-600 border-indigo-600 text-white'
                                      : compareSlot === 'B'
                                        ? 'bg-rose-600 border-rose-600 text-white'
                                        : 'bg-white border-slate-200 text-slate-600 hover:border-indigo-400 hover:text-indigo-700'
                                  }`}
                                >
                                  <GitCompareArrows className="w-3 h-3 shrink-0" />
                                  <span>
                                    {compareSlot
                                      ? isZh
                                        ? `对比项 ${compareSlot}`
                                        : `Compare ${compareSlot}`
                                      : isZh
                                        ? '加入对比'
                                        : 'Compare'}
                                  </span>
                                </button>
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center justify-between gap-2 text-[10.5px] font-mono">
                              <div className="inline-flex flex-wrap items-center gap-1.5">
                                <span
                                  title={
                                    isZh
                                      ? `基于告警前 30 秒滑动窗口内事件密度 (${occ.preceding30sEvents} 次事件 / ${occ.preceding30sDensityPerSec.toFixed(2)} 次/秒) 计算的真阳性概率`
                                      : `True-positive probability derived from event density in the 30s window preceding the alert (${occ.preceding30sEvents} events / ${occ.preceding30sDensityPerSec.toFixed(2)}/s)`
                                  }
                                  className={`inline-flex items-center gap-1 px-1.5 py-0.5 rounded border font-semibold tabular-nums ${
                                    occ.triggerConfidencePct >= 80
                                      ? 'bg-emerald-100 text-emerald-800 border-emerald-300'
                                      : occ.triggerConfidencePct >= 55
                                        ? 'bg-yellow-100 text-yellow-800 border-yellow-300'
                                        : 'bg-red-100 text-red-800 border-red-300'
                                  }`}
                                >
                                  <ShieldCheck className="w-3 h-3 shrink-0" />
                                  <span>
                                    {isZh
                                      ? `触发置信度 Trigger Confidence: ${occ.triggerConfidencePct}%`
                                      : `Trigger Confidence: ${occ.triggerConfidencePct}%`}
                                  </span>
                                </span>
                                <span className="text-[10px] text-slate-500 tabular-nums">
                                  {isZh
                                    ? `前30s密度: ${occ.preceding30sEvents} 事件 (${occ.preceding30sDensityPerSec.toFixed(2)}/s)`
                                    : `${occ.preceding30sEvents} events in prior 30s (${occ.preceding30sDensityPerSec.toFixed(2)}/s)`}
                                </span>
                              </div>
                              <span
                                className={`text-[10px] font-semibold ${
                                  occ.triggerConfidencePct >= 80
                                    ? 'text-emerald-700'
                                    : occ.triggerConfidencePct >= 55
                                      ? 'text-yellow-700'
                                      : 'text-red-700'
                                }`}
                              >
                                {occ.triggerConfidencePct >= 80
                                  ? isZh ? '高真阳性概率' : 'High True-Positive Likelihood'
                                  : occ.triggerConfidencePct >= 55
                                    ? isZh ? '中等真阳性概率' : 'Moderate Likelihood'
                                    : isZh ? '低密度 · 疑似误报' : 'Low Confidence · Possible False Positive'}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-1.5">
                              <span className="text-[10px] font-mono text-slate-500">
                                {isZh ? '关联事件链:' : 'Event Trail:'}
                              </span>
                              {occ.events.map((ev, evIdx) => {
                                const matchesTrailSearch =
                                  trailQueryTokens.length > 0 &&
                                  trailQueryTokens.some((tok) => ev.toUpperCase().includes(tok));
                                return (
                                  <button
                                    key={`${occ.id}-ev-${evIdx}`}
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setTrendAnalysisEventFilter((prev) =>
                                        prev === ev ? 'ALL' : ev
                                      );
                                    }}
                                    className={`px-1.5 py-0.5 rounded text-[10px] font-mono border transition-colors cursor-pointer ${
                                      trendAnalysisEventFilter === ev
                                        ? 'bg-sky-600 text-white border-sky-600'
                                        : matchesTrailSearch
                                          ? 'bg-amber-100 text-amber-950 border-amber-400 font-bold'
                                          : 'bg-white text-slate-700 border-slate-200 hover:border-sky-400'
                                    }`}
                                  >
                                    {ev}
                                  </button>
                                );
                              })}
                            </div>

                            {/* Investigation Note (Persisted in state & localStorage) */}
                            {editingTrendNoteId === occ.id ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="pt-2 border-t border-slate-200/80 space-y-1.5"
                              >
                                <textarea
                                  rows={2}
                                  maxLength={400}
                                  autoFocus
                                  value={trendNoteDraft}
                                  onChange={(e) => setTrendNoteDraft(e.target.value)}
                                  onKeyDown={(e) => {
                                    if ((e.metaKey || e.ctrlKey) && e.key === 'Enter') {
                                      e.preventDefault();
                                      handleSaveTrendOccurrenceNote(occ.id);
                                    } else if (e.key === 'Escape') {
                                      e.preventDefault();
                                      handleCancelTrendNoteEdit();
                                    }
                                  }}
                                  placeholder={
                                    isZh
                                      ? '添加自定义排查备注（如根因分析、会话环境或后续处理建议）...'
                                      : 'Add custom investigation note (root cause, device state, or follow-up findings)...'
                                  }
                                  className="w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11.5px] text-slate-900 placeholder:text-slate-400 focus:outline-none focus:border-slate-500"
                                />
                                <div className="flex flex-wrap items-center justify-between gap-2 text-[10px] font-mono">
                                  <span className="text-slate-500 tabular-nums">
                                    {trendNoteDraft.length}/400 ·{' '}
                                    {isZh ? 'Ctrl+Enter 保存 · Esc 取消' : 'Ctrl+Enter to save · Esc to cancel'}
                                  </span>
                                  <div className="flex items-center gap-1.5">
                                    {occ.note && (
                                      <button
                                        type="button"
                                        onClick={() => handleDeleteTrendOccurrenceNote(occ.id)}
                                        className="px-2 py-1 rounded border border-red-200 bg-red-50 hover:bg-red-100 text-red-700 font-semibold cursor-pointer"
                                      >
                                        {isZh ? '删除备注' : 'Delete'}
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={handleCancelTrendNoteEdit}
                                      className="px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-100 text-slate-700 cursor-pointer"
                                    >
                                      {isZh ? '取消' : 'Cancel'}
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleSaveTrendOccurrenceNote(occ.id)}
                                      className="px-2.5 py-1 rounded bg-slate-900 hover:bg-slate-800 text-white font-semibold cursor-pointer"
                                    >
                                      {isZh ? '保存备注' : 'Save Note'}
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ) : occ.note ? (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="pt-2 border-t border-slate-200/80 space-y-1 cursor-default"
                              >
                                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500">
                                  <div className="inline-flex items-center gap-1.5">
                                    <StickyNote className="w-3 h-3 text-amber-600 shrink-0" />
                                    <span className="font-semibold text-slate-700">
                                      {isZh ? '调查备注' : 'Review Note'}
                                    </span>
                                    {occ.noteUpdatedAtMs && (
                                      <>
                                        <span aria-hidden="true">·</span>
                                        <span className="tabular-nums">
                                          {formatFullTimestampMs(new Date(occ.noteUpdatedAtMs))}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  <div className="inline-flex items-center gap-2">
                                    <button
                                      type="button"
                                      onClick={() => handleStartEditTrendNote(occ.id, occ.note)}
                                      className="text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                                    >
                                      {isZh ? '编辑' : 'Edit'}
                                    </button>
                                    <span aria-hidden="true" className="text-slate-300">
                                      /
                                    </span>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteTrendOccurrenceNote(occ.id)}
                                      className="text-red-600 hover:text-red-800 font-semibold cursor-pointer"
                                    >
                                      {isZh ? '删除' : 'Remove'}
                                    </button>
                                  </div>
                                </div>
                                <p className="text-[11.5px] leading-relaxed text-slate-800 whitespace-pre-wrap break-words">
                                  {occ.note}
                                </p>
                              </div>
                            ) : (
                              <div
                                onClick={(e) => e.stopPropagation()}
                                className="pt-1.5 border-t border-slate-200/60 flex items-center justify-between gap-2 text-[10px] font-mono text-slate-500"
                              >
                                <span>
                                  {occ.sessionTag} · {occ.windowSec}s
                                </span>
                                <button
                                  type="button"
                                  onClick={() => handleStartEditTrendNote(occ.id)}
                                  className="inline-flex items-center gap-1 text-slate-600 hover:text-slate-900 font-semibold cursor-pointer"
                                >
                                  <Pencil className="w-3 h-3 shrink-0" />
                                  <span>{isZh ? '添加调查备注' : 'Add Note'}</span>
                                </button>
                              </div>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                </div>
                {trendCsvPreviewOpen && (() => {
                  const previewPayload =
                    buildTrendOccurrencesCsvPayload(visibleRangeOccurrences);
                  const triggerConfidenceColIdx =
                    previewPayload.headers.indexOf('Trigger Confidence');
                  return (
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-labelledby="trend-csv-preview-title"
                      onClick={() => setTrendCsvPreviewOpen(false)}
                      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className="w-full max-w-5xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[85vh]"
                      >
                        {/* Modal Header */}
                        <div className="px-5 py-3.5 border-b border-slate-200 flex flex-wrap items-center justify-between gap-3 bg-slate-50">
                          <div className="min-w-0">
                            <h3
                              id="trend-csv-preview-title"
                              className="text-sm font-bold text-slate-900"
                            >
                              {isZh
                                ? 'High Usage Trend CSV 导出预览'
                                : 'CSV Export Preview'}
                            </h3>
                            <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                              <span className="truncate">{previewPayload.filename}</span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {previewPayload.rows.length}{' '}
                                {isZh
                                  ? '行数据'
                                  : `row${previewPayload.rows.length === 1 ? '' : 's'}`}
                              </span>
                              <span aria-hidden="true">·</span>
                              <span>
                                {previewPayload.headers.length}{' '}
                                {isZh ? '列字段' : 'columns'}
                              </span>
                            </div>
                          </div>

                          <div className="flex items-center gap-2 shrink-0">
                            <div className="inline-flex items-center gap-1 p-0.5 rounded-lg bg-slate-200/80 text-[11px] font-mono">
                              <button
                                type="button"
                                onClick={() => setTrendCsvPreviewViewMode('table')}
                                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                  trendCsvPreviewViewMode === 'table'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {isZh ? '表格视图' : 'Table View'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setTrendCsvPreviewViewMode('raw')}
                                className={`px-2.5 py-1 rounded-md font-semibold transition-colors whitespace-nowrap cursor-pointer ${
                                  trendCsvPreviewViewMode === 'raw'
                                    ? 'bg-white text-slate-900 shadow-xs'
                                    : 'text-slate-600 hover:text-slate-900'
                                }`}
                              >
                                {isZh ? '原始 CSV' : 'Raw CSV'}
                              </button>
                            </div>
                            <button
                              type="button"
                              onClick={() => setTrendCsvPreviewOpen(false)}
                              aria-label={isZh ? '关闭预览弹窗' : 'Close preview modal'}
                              className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
                            >
                              <X className="w-4 h-4" />
                            </button>
                          </div>
                        </div>

                        {/* Modal Body */}
                        <div className="p-4 overflow-hidden flex-1 min-h-0 flex flex-col">
                          {previewPayload.rows.length === 0 ? (
                            <div className="rounded-lg border border-dashed border-slate-200 bg-slate-50 p-8 text-center text-xs text-slate-500">
                              {isZh
                                ? '当前筛选条件下没有可预览的触发记录。'
                                : 'No High Usage Trend occurrences match the active filter.'}
                            </div>
                          ) : trendCsvPreviewViewMode === 'table' ? (
                            <div className="overflow-auto border border-slate-200 rounded-lg max-h-[54vh]">
                              <table className="w-full text-left border-collapse text-[11px] font-mono">
                                <thead className="sticky top-0 bg-slate-100 border-b border-slate-200 text-slate-700 z-10">
                                  <tr>
                                    <th className="py-2 px-2.5 font-semibold text-right whitespace-nowrap border-r border-slate-200">
                                      #
                                    </th>
                                    {previewPayload.headers.map((header) => (
                                      <th
                                        key={header}
                                        className="py-2 px-2.5 font-semibold whitespace-nowrap border-r border-slate-200 last:border-r-0"
                                      >
                                        {header}
                                      </th>
                                    ))}
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {previewPayload.rows.map((row, rowIdx) => (
                                    <tr key={row[0] || rowIdx} className="hover:bg-slate-50">
                                      <td className="py-1.5 px-2.5 text-right text-slate-400 tabular-nums border-r border-slate-100">
                                        {rowIdx + 1}
                                      </td>
                                      {row.map((cell, cellIdx) => {
                                        const isConfidenceCol =
                                          cellIdx === triggerConfidenceColIdx;
                                        return (
                                          <td
                                            key={`${rowIdx}-${cellIdx}`}
                                            className={`py-1.5 px-2.5 tabular-nums whitespace-nowrap max-w-[280px] truncate border-r border-slate-100 last:border-r-0 ${
                                              isConfidenceCol
                                                ? 'font-semibold text-slate-900'
                                                : 'text-slate-700'
                                            }`}
                                            title={cell}
                                          >
                                            {cell || '—'}
                                          </td>
                                        );
                                      })}
                                    </tr>
                                  ))}
                                </tbody>
                              </table>
                            </div>
                          ) : (
                            <div className="space-y-2 flex flex-col min-h-0">
                              <div className="flex items-center justify-between text-[11px] font-mono text-slate-500">
                                <span>
                                  {isZh
                                    ? 'UTF-8 CSV 原始文本（RFC-4180 转义）'
                                    : 'UTF-8 CSV text (RFC-4180 escaped)'}
                                </span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleCopyRawTrendCsv(previewPayload.csvRawText)
                                  }
                                  className="inline-flex items-center gap-1 px-2 py-1 rounded border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 cursor-pointer"
                                >
                                  {trendCsvPreviewCopied ? (
                                    <Check className="w-3 h-3 text-emerald-600" />
                                  ) : (
                                    <Copy className="w-3 h-3 text-slate-500" />
                                  )}
                                  <span>
                                    {trendCsvPreviewCopied
                                      ? isZh ? '已复制 CSV' : 'Copied CSV'
                                      : isZh ? '复制原始 CSV' : 'Copy Raw CSV'}
                                  </span>
                                </button>
                              </div>
                              <pre className="overflow-auto max-h-[50vh] rounded-lg bg-slate-950 text-slate-100 p-3.5 text-[11px] font-mono leading-relaxed whitespace-pre">
                                {previewPayload.csvRawText}
                              </pre>
                            </div>
                          )}
                        </div>

                        {/* Modal Footer */}
                        <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                          <span className="text-[11px] font-mono text-slate-500">
                            {isZh
                              ? `UTF-8 BOM · 包含 Trigger Confidence、时间链与调查备注`
                              : `UTF-8 BOM · Includes Trigger Confidence, event trails & review notes`}
                            {selectedHeatmapHour !== null &&
                              ` · ${isZh ? '时段' : 'Hour'} ${String(
                                selectedHeatmapHour
                              ).padStart(2, '0')}:00`}
                          </span>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() => setTrendCsvPreviewOpen(false)}
                              className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                            >
                              {isZh ? '关闭' : 'Close'}
                            </button>
                            <button
                              type="button"
                              disabled={visibleRangeOccurrences.length === 0}
                              onClick={() => {
                                handleExportTrendOccurrencesCsv(
                                  visibleRangeOccurrences
                                );
                                setTrendCsvPreviewOpen(false);
                              }}
                              className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 disabled:bg-slate-300 text-white text-xs font-medium transition-colors cursor-pointer"
                            >
                              <Download className="w-3.5 h-3.5" />
                              <span>{isZh ? '确认下载 CSV' : 'Download CSV'}</span>
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  );
                })()}
                {trendCompareModalOpen &&
                  compareOccA &&
                  compareOccB &&
                  (() => {
                    const chartRows = buildTrendComparisonChartData(
                      compareOccA,
                      compareOccB,
                      trendCompareChartAxis
                    );
                    const trailDiff = computeEventTrailComparison(
                      compareOccA.events,
                      compareOccB.events
                    );
                    const trajA = normalizeOccurrenceTrajectory(compareOccA);
                    const trajB = normalizeOccurrenceTrajectory(compareOccB);
                    const deltaDiff =
                      Math.round((compareOccB.delta - compareOccA.delta) * 100) / 100;
                    const curScoreDiff =
                      Math.round((compareOccB.curScore - compareOccA.curScore) * 100) / 100;
                    const streakDiff =
                      compareOccB.consecutiveIncreases - compareOccA.consecutiveIncreases;
                    const durationDiffMs =
                      compareOccB.streakDurationMs - compareOccA.streakDurationMs;
                    const confidenceDiffPct =
                      compareOccB.triggerConfidencePct - compareOccA.triggerConfidencePct;
                    const timeGapMs = Math.abs(
                      compareOccB.triggeredAtMs - compareOccA.triggeredAtMs
                    );
                    const formatSignedNumber = (val: number, decimals = 2) =>
                      `${val > 0 ? '+' : ''}${val.toFixed(decimals)}`;
                    const formatOccurrenceOption = (
                      occ: HighUsageTrendOccurrence,
                      idx: number
                    ) =>
                      `#${idx + 1} · ${occ.timeMs} · ${occ.consecutiveIncreases}x (+${occ.delta.toFixed(
                        2
                      )} pts, ${occ.triggerConfidencePct}%)`;

                    const renderComparisonColumn = (
                      occ: HighUsageTrendOccurrence,
                      traj: TrendSpikePoint[],
                      slotLabel: 'A' | 'B'
                    ) => {
                      const isSlotA = slotLabel === 'A';
                      const isHighImpact =
                        occ.wasHighBatteryImpact ?? occ.curScore >= highBatteryImpactThreshold;
                      const confidenceLabel =
                        occ.triggerConfidencePct >= 80
                          ? isZh
                            ? '高置信度'
                            : 'High Confidence'
                          : occ.triggerConfidencePct >= 55
                            ? isZh
                              ? '中等置信度'
                              : 'Medium Confidence'
                            : isZh
                              ? '低置信度'
                              : 'Low Confidence';
                      return (
                        <div className="rounded-lg border border-slate-200 bg-white overflow-hidden flex flex-col">
                          {/* Column Header */}
                          <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/80 space-y-1.5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex items-center gap-2 min-w-0">
                                <span
                                  className={`px-2 py-0.5 rounded text-[11px] font-mono font-bold text-white shrink-0 ${
                                    isSlotA ? 'bg-indigo-600' : 'bg-rose-600'
                                  }`}
                                >
                                  {isZh ? `触发 ${slotLabel}` : `Occurrence ${slotLabel}`}
                                </span>
                                <span className="text-xs font-mono font-bold text-slate-900 tabular-nums truncate">
                                  {occ.timeMs}
                                </span>
                              </div>
                              <span
                                className={`text-[11px] font-mono font-semibold tabular-nums ${
                                  occ.triggerConfidencePct >= 80
                                    ? 'text-emerald-700'
                                    : occ.triggerConfidencePct >= 55
                                      ? 'text-amber-700'
                                      : 'text-red-700'
                                }`}
                              >
                                {occ.triggerConfidencePct}% · {confidenceLabel}
                              </span>
                            </div>

                            <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] font-mono text-slate-600 tabular-nums">
                              <span>
                                {occ.startScore} -&gt; {occ.curScore} (+{occ.delta.toFixed(2)} pts)
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span>
                                {occ.consecutiveIncreases}x {isZh ? '连升' : 'streak'}
                              </span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span>{formatStreakDuration(occ.streakDurationMs)}</span>
                              <span aria-hidden="true" className="text-slate-300">
                                ·
                              </span>
                              <span>{occ.sessionTag}</span>
                              {isHighImpact && (
                                <>
                                  <span aria-hidden="true" className="text-slate-300">
                                    ·
                                  </span>
                                  <span className="font-semibold text-amber-700">
                                    {isZh ? 'HIGH 负载' : 'High Battery Impact'}
                                  </span>
                                </>
                              )}
                            </div>
                          </div>

                          {/* Score Trajectory Step Table */}
                          <div className="px-4 py-3 border-b border-slate-200 space-y-2">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span className="font-bold text-slate-800">
                                {isZh ? '分数轨迹序列 (Score Trajectory)' : 'Score Trajectory'}
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {traj.length} {isZh ? '个采样点' : 'samples'}
                              </span>
                            </div>
                            <div className="border border-slate-200 rounded-md overflow-hidden">
                              <table className="w-full text-left border-collapse text-[11px] font-mono">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                  <tr>
                                    <th className="py-1.5 px-2.5 font-semibold w-10">#</th>
                                    <th className="py-1.5 px-2.5 font-semibold">
                                      {isZh ? '时刻' : 'Time'}
                                    </th>
                                    <th className="py-1.5 px-2.5 font-semibold">
                                      {isZh ? '事件' : 'Event'}
                                    </th>
                                    <th className="py-1.5 px-2.5 font-semibold text-right">
                                      {isZh ? '得分' : 'Score'}
                                    </th>
                                    <th className="py-1.5 px-2.5 font-semibold text-right">
                                      Δ
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  {traj.map((pt, idx) => {
                                    const stepDiff =
                                      idx > 0
                                        ? Math.round((pt.score - traj[idx - 1].score) * 100) / 100
                                        : null;
                                    return (
                                      <tr key={`${occ.id}-pt-${idx}`} className="hover:bg-slate-50">
                                        <td className="py-1.5 px-2.5 text-slate-400 tabular-nums">
                                          {idx + 1}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-600 tabular-nums whitespace-nowrap">
                                          {pt.time}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-slate-900 font-semibold truncate max-w-[140px]">
                                          {pt.event}
                                        </td>
                                        <td className="py-1.5 px-2.5 text-right font-bold text-slate-900 tabular-nums">
                                          {pt.score.toFixed(2)}
                                        </td>
                                        <td
                                          className={`py-1.5 px-2.5 text-right tabular-nums whitespace-nowrap ${
                                            stepDiff === null
                                              ? 'text-slate-400'
                                              : stepDiff > 0
                                                ? isSlotA
                                                  ? 'text-indigo-700 font-semibold'
                                                  : 'text-rose-700 font-semibold'
                                                : 'text-slate-500'
                                          }`}
                                        >
                                          {stepDiff === null
                                            ? '—'
                                            : `${stepDiff > 0 ? '+' : ''}${stepDiff.toFixed(2)}`}
                                        </td>
                                      </tr>
                                    );
                                  })}
                                </tbody>
                              </table>
                            </div>
                          </div>

                          {/* Ordered Event Trail Breakdown */}
                          <div className="px-4 py-3 space-y-2 flex-1">
                            <div className="flex items-center justify-between text-[11px] font-mono">
                              <span className="font-bold text-slate-800">
                                {isZh ? '有序事件链路 (Event Trail)' : 'Ordered Event Trail'}
                              </span>
                              <span className="text-slate-500 tabular-nums">
                                {occ.events.length} {isZh ? '步事件' : 'events'}
                              </span>
                            </div>

                            {occ.events.length === 0 ? (
                              <div className="text-[11px] font-mono text-slate-400 py-2">
                                {isZh ? '无事件链记录' : 'No events captured in trail'}
                              </div>
                            ) : (
                              <ol className="divide-y divide-slate-100 border border-slate-200 rounded-md overflow-hidden">
                                {occ.events.map((ev, evIdx) => {
                                  const isShared = trailDiff.sharedSet.has(ev);
                                  const samePosMatch =
                                    (isSlotA ? compareOccB.events[evIdx] : compareOccA.events[evIdx]) ===
                                    ev;
                                  return (
                                    <li
                                      key={`${occ.id}-cmp-ev-${evIdx}`}
                                      className={`px-3 py-1.5 flex items-center justify-between gap-2 text-[11px] font-mono ${
                                        samePosMatch
                                          ? 'bg-emerald-50/60'
                                          : isShared
                                            ? 'bg-slate-50/70'
                                            : 'bg-white'
                                      }`}
                                    >
                                      <div className="flex items-center gap-2 min-w-0">
                                        <span className="text-slate-400 tabular-nums shrink-0">
                                          {String(evIdx + 1).padStart(2, '0')}
                                        </span>
                                        <span className="font-semibold text-slate-900 truncate">
                                          {ev}
                                        </span>
                                      </div>
                                      <span
                                        className={`text-[10px] whitespace-nowrap shrink-0 ${
                                          samePosMatch
                                            ? 'text-emerald-700 font-semibold'
                                            : isShared
                                              ? 'text-slate-500'
                                              : isSlotA
                                                ? 'text-indigo-700 font-semibold'
                                                : 'text-rose-700 font-semibold'
                                        }`}
                                      >
                                        {samePosMatch
                                          ? isZh
                                            ? '同位一致'
                                            : 'Exact step match'
                                          : isShared
                                            ? isZh
                                              ? '双方共有'
                                              : 'Shared'
                                            : isSlotA
                                              ? isZh
                                                ? '仅 A 出现'
                                                : 'Only in A'
                                              : isZh
                                                ? '仅 B 出现'
                                                : 'Only in B'}
                                      </span>
                                    </li>
                                  );
                                })}
                              </ol>
                            )}

                            {occ.note && (
                              <div className="pt-2 text-[11px] text-slate-700">
                                <span className="font-mono font-semibold text-slate-500">
                                  {isZh ? '调查备注: ' : 'Note: '}
                                </span>
                                <span>{occ.note}</span>
                              </div>
                            )}
                          </div>
                        </div>
                      );
                    };

                    return (
                      <div
                        role="dialog"
                        aria-modal="true"
                        aria-labelledby="trend-compare-modal-title"
                        onClick={() => setTrendCompareModalOpen(false)}
                        className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4"
                      >
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="w-full max-w-6xl rounded-xl border border-slate-200 bg-white shadow-xl overflow-hidden flex flex-col max-h-[90vh]"
                        >
                          {/* Modal Header */}
                          <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50 space-y-3">
                            <div className="flex flex-wrap items-center justify-between gap-3">
                              <div className="min-w-0">
                                <h3
                                  id="trend-compare-modal-title"
                                  className="text-sm font-bold text-slate-900"
                                >
                                  {isZh
                                    ? 'High Usage Trend 并排对比分析 (Comparison Tool)'
                                    : 'Side-by-Side Trend Occurrence Comparison'}
                                </h3>
                                <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px] font-mono text-slate-500 tabular-nums">
                                  <span>
                                    {isZh
                                      ? `事件集合相似度 ${trailDiff.similarityPct}%`
                                      : `Event similarity ${trailDiff.similarityPct}%`}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isZh
                                      ? `同位步骤匹配 ${trailDiff.alignedMatches}/${trailDiff.commonLen}`
                                      : `Step alignment ${trailDiff.alignedMatches}/${trailDiff.commonLen}`}
                                  </span>
                                  <span aria-hidden="true">·</span>
                                  <span>
                                    {isZh
                                      ? `触发时间间隔 ${formatStreakDuration(timeGapMs)}`
                                      : `Time gap ${formatStreakDuration(timeGapMs)}`}
                                  </span>
                                </div>
                              </div>

                              <button
                                type="button"
                                onClick={() => setTrendCompareModalOpen(false)}
                                aria-label={
                                  isZh ? '关闭并排对比弹窗' : 'Close comparison modal'
                                }
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-200/70 transition-colors cursor-pointer"
                              >
                                <X className="w-4 h-4" />
                              </button>
                            </div>

                            {/* Occurrence A / B Selector Controls */}
                            <div className="grid grid-cols-1 md:grid-cols-[1fr_auto_1fr] items-center gap-2">
                              <label className="flex items-center gap-2 text-[11px] font-mono min-w-0">
                                <span className="px-2 py-1 rounded bg-indigo-600 text-white font-bold shrink-0">
                                  A
                                </span>
                                <select
                                  aria-label={isZh ? '选择对比触发记录 A' : 'Select Occurrence A'}
                                  value={compareOccA.id}
                                  onChange={(e) =>
                                    setTrendCompareIds([e.target.value, compareOccB.id])
                                  }
                                  className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-mono text-slate-900 focus:border-indigo-500 focus:outline-none"
                                >
                                  {highUsageTrendOccurrences.map((item, idx) => (
                                    <option
                                      key={`cmp-opt-a-${item.id}`}
                                      value={item.id}
                                      disabled={item.id === compareOccB.id}
                                    >
                                      {formatOccurrenceOption(item, idx)}
                                    </option>
                                  ))}
                                </select>
                              </label>

                              <button
                                type="button"
                                onClick={handleSwapCompareOccurrences}
                                title={isZh ? '互换 A 与 B 的位置' : 'Swap Occurrence A and B'}
                                className="inline-flex items-center justify-center gap-1 px-2.5 py-1.5 rounded-md border border-slate-300 bg-white hover:bg-slate-100 text-[11px] font-mono font-semibold text-slate-700 cursor-pointer whitespace-nowrap"
                              >
                                <ArrowLeftRight className="w-3.5 h-3.5 text-slate-600" />
                                <span className="md:hidden">{isZh ? '互换 A/B' : 'Swap'}</span>
                              </button>

                              <label className="flex items-center gap-2 text-[11px] font-mono min-w-0">
                                <span className="px-2 py-1 rounded bg-rose-600 text-white font-bold shrink-0">
                                  B
                                </span>
                                <select
                                  aria-label={isZh ? '选择对比触发记录 B' : 'Select Occurrence B'}
                                  value={compareOccB.id}
                                  onChange={(e) =>
                                    setTrendCompareIds([compareOccA.id, e.target.value])
                                  }
                                  className="w-full min-w-0 rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-[11px] font-mono text-slate-900 focus:border-rose-500 focus:outline-none"
                                >
                                  {highUsageTrendOccurrences.map((item, idx) => (
                                    <option
                                      key={`cmp-opt-b-${item.id}`}
                                      value={item.id}
                                      disabled={item.id === compareOccA.id}
                                    >
                                      {formatOccurrenceOption(item, idx)}
                                    </option>
                                  ))}
                                </select>
                              </label>
                            </div>
                          </div>

                          {/* Modal Scrollable Content */}
                          <div className="p-5 overflow-y-auto space-y-5 flex-1 min-h-0">
                            {/* Differential Metrics Comparison Table */}
                            <div className="border border-slate-200 rounded-lg overflow-hidden">
                              <table className="w-full text-left border-collapse text-[11px] font-mono">
                                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                                  <tr>
                                    <th className="py-2 px-3 font-semibold">
                                      {isZh ? '对比维度' : 'Metric'}
                                    </th>
                                    <th className="py-2 px-3 font-semibold text-right text-indigo-700">
                                      {isZh ? '触发 A' : 'Occurrence A'}
                                    </th>
                                    <th className="py-2 px-3 font-semibold text-right text-rose-700">
                                      {isZh ? '触发 B' : 'Occurrence B'}
                                    </th>
                                    <th className="py-2 px-3 font-semibold text-right">
                                      {isZh ? '差值 (B - A)' : 'Diff (B - A)'}
                                    </th>
                                  </tr>
                                </thead>
                                <tbody className="divide-y divide-slate-100">
                                  <tr>
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {isZh ? '触发峰值分数' : 'Trigger Peak Score'}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccA.startScore.toFixed(2)} -&gt;{' '}
                                      <span className="font-bold">
                                        {compareOccA.curScore.toFixed(2)}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccB.startScore.toFixed(2)} -&gt;{' '}
                                      <span className="font-bold">
                                        {compareOccB.curScore.toFixed(2)}
                                      </span>
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-700">
                                      {formatSignedNumber(curScoreDiff)} pts
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {isZh ? '分数涨幅 (Delta)' : 'Score Delta'}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      +{compareOccA.delta.toFixed(2)} pts
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      +{compareOccB.delta.toFixed(2)} pts
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-700">
                                      {formatSignedNumber(deltaDiff)} pts
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {isZh ? '连升步数' : 'Consecutive Streak'}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccA.consecutiveIncreases}x
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccB.consecutiveIncreases}x
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-700">
                                      {streakDiff > 0 ? `+${streakDiff}` : streakDiff}x
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {isZh ? '连升持续时长' : 'Streak Duration'}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {formatStreakDuration(compareOccA.streakDurationMs)}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {formatStreakDuration(compareOccB.streakDurationMs)}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-700">
                                      {durationDiffMs === 0
                                        ? '0s'
                                        : `${durationDiffMs > 0 ? '+' : '-'}${formatStreakDuration(
                                            Math.abs(durationDiffMs)
                                          )}`}
                                    </td>
                                  </tr>
                                  <tr>
                                    <td className="py-2 px-3 font-semibold text-slate-800">
                                      {isZh ? '触发置信度 & 30s 密度' : 'Confidence & 30s Density'}
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccA.triggerConfidencePct}% (
                                      {compareOccA.preceding30sDensityPerSec.toFixed(2)}/s)
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums text-slate-900">
                                      {compareOccB.triggerConfidencePct}% (
                                      {compareOccB.preceding30sDensityPerSec.toFixed(2)}/s)
                                    </td>
                                    <td className="py-2 px-3 text-right tabular-nums font-semibold text-slate-700">
                                      {confidenceDiffPct > 0
                                        ? `+${confidenceDiffPct}`
                                        : confidenceDiffPct}
                                      %
                                    </td>
                                  </tr>
                                </tbody>
                              </table>
                            </div>

                            {/* Overlaid Score Trajectory Chart */}
                            <div className="rounded-lg border border-slate-200 bg-white p-4 space-y-3">
                              <div className="flex flex-wrap items-center justify-between gap-2">
                                <div>
                                  <h4 className="text-xs font-bold text-slate-900">
                                    {isZh
                                      ? '分数变化轨迹叠加对比 (Score Trajectories)'
                                      : 'Overlaid Score Trajectories'}
                                  </h4>
                                  <div className="mt-0.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-slate-500">
                                    <span className="inline-flex items-center gap-1.5 text-indigo-700 font-semibold">
                                      <span className="w-3 h-0.5 bg-indigo-600 inline-block" />
                                      <span>
                                        {isZh ? 'A 实线' : 'A'} ({compareOccA.timeMs})
                                      </span>
                                    </span>
                                    <span className="inline-flex items-center gap-1.5 text-rose-700 font-semibold">
                                      <span className="w-3 h-0.5 bg-rose-600 inline-block" />
                                      <span>
                                        {isZh ? 'B 虚线' : 'B'} ({compareOccB.timeMs})
                                      </span>
                                    </span>
                                  </div>
                                </div>

                                <div className="relative grid grid-cols-2 p-0.5 rounded-lg bg-slate-100 text-[11px] font-mono border border-slate-200/80">
                                  <span
                                    aria-hidden="true"
                                    className={`pointer-events-none absolute inset-y-0.5 left-0.5 w-[calc(50%-2px)] rounded-md bg-white shadow-xs transition-transform duration-300 ease-out ${
                                      trendCompareChartAxis === 'progress'
                                        ? 'translate-x-full'
                                        : 'translate-x-0'
                                    }`}
                                  />
                                  <button
                                    type="button"
                                    onClick={() => setTrendCompareChartAxis('steps')}
                                    aria-pressed={trendCompareChartAxis === 'steps'}
                                    className={`relative z-10 px-2.5 py-1 rounded-md font-semibold transition-colors duration-200 whitespace-nowrap cursor-pointer ${
                                      trendCompareChartAxis === 'steps'
                                        ? 'text-slate-900'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    {isZh ? '按步序对齐' : 'Aligned Steps'}
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => setTrendCompareChartAxis('progress')}
                                    aria-pressed={trendCompareChartAxis === 'progress'}
                                    className={`relative z-10 px-2.5 py-1 rounded-md font-semibold transition-colors duration-200 whitespace-nowrap cursor-pointer ${
                                      trendCompareChartAxis === 'progress'
                                        ? 'text-slate-900'
                                        : 'text-slate-600 hover:text-slate-900'
                                    }`}
                                  >
                                    {isZh ? '归一化进度 %' : 'Normalized %'}
                                  </button>
                                </div>
                              </div>

                              <div
                                key={`${compareOccA.id}-${compareOccB.id}-${trendCompareChartAxis}`}
                                className="h-56 w-full animate-compare-chart-mode"
                              >
                                <ResponsiveContainer width="100%" height="100%">
                                  <ComposedChart
                                    key={`compare-chart-${trendCompareChartAxis}`}
                                    data={chartRows}
                                    margin={{ top: 10, right: 16, left: -12, bottom: 4 }}
                                  >
                                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                                    <XAxis
                                      dataKey="axisLabel"
                                      tick={{ fontSize: 10, fill: '#64748b' }}
                                      axisLine={{ stroke: '#cbd5e1' }}
                                      tickLine={false}
                                    />
                                    <YAxis
                                      tick={{ fontSize: 10, fill: '#64748b' }}
                                      axisLine={false}
                                      tickLine={false}
                                      domain={['auto', 'auto']}
                                    />
                                    <Tooltip
                                      content={({ active, payload }) => {
                                        if (!active || !payload || payload.length === 0) {
                                          return null;
                                        }
                                        const pt = payload[0]?.payload as
                                          | TrendComparisonPoint
                                          | undefined;
                                        if (!pt) return null;
                                        return (
                                          <div className="rounded-lg border border-slate-200 bg-white/95 px-3 py-2 shadow-lg text-[11px] font-mono space-y-1.5">
                                            <div className="font-bold text-slate-900 border-b border-slate-100 pb-1">
                                              {trendCompareChartAxis === 'steps'
                                                ? `${isZh ? '步骤' : 'Step'} ${pt.stepIndex}`
                                                : `${isZh ? '连升进度' : 'Progress'} ${pt.axisLabel}`}
                                            </div>
                                            {pt.scoreA !== null && (
                                              <div className="space-y-0.5">
                                                <div className="flex items-center justify-between gap-4 text-indigo-700 font-semibold tabular-nums">
                                                  <span>A · {pt.eventA ?? '—'}</span>
                                                  <span>
                                                    {pt.scoreA.toFixed(2)} pts
                                                    {pt.stepDeltaA !== null &&
                                                      ` (${pt.stepDeltaA >= 0 ? '+' : ''}${pt.stepDeltaA.toFixed(2)})`}
                                                  </span>
                                                </div>
                                                {pt.timeA && (
                                                  <div className="text-[10px] text-slate-400 tabular-nums">
                                                    {pt.timeA}
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                            {pt.scoreB !== null && (
                                              <div className="space-y-0.5 pt-1 border-t border-slate-100">
                                                <div className="flex items-center justify-between gap-4 text-rose-700 font-semibold tabular-nums">
                                                  <span>B · {pt.eventB ?? '—'}</span>
                                                  <span>
                                                    {pt.scoreB.toFixed(2)} pts
                                                    {pt.stepDeltaB !== null &&
                                                      ` (${pt.stepDeltaB >= 0 ? '+' : ''}${pt.stepDeltaB.toFixed(2)})`}
                                                  </span>
                                                </div>
                                                {pt.timeB && (
                                                  <div className="text-[10px] text-slate-400 tabular-nums">
                                                    {pt.timeB}
                                                  </div>
                                                )}
                                              </div>
                                            )}
                                          </div>
                                        );
                                      }}
                                    />
                                    <ReferenceLine
                                      y={highBatteryImpactThreshold}
                                      stroke="#d97706"
                                      strokeDasharray="4 4"
                                      label={{
                                        value: `High >= ${highBatteryImpactThreshold}`,
                                        position: 'insideTopRight',
                                        fill: '#b45309',
                                        fontSize: 10,
                                      }}
                                    />
                                    <Line
                                      type="monotone"
                                      dataKey="scoreA"
                                      name={isZh ? '触发 A' : 'Occurrence A'}
                                      stroke="#4f46e5"
                                      strokeWidth={2.5}
                                      dot={{ r: 3.5, fill: '#4f46e5', stroke: '#ffffff', strokeWidth: 1.5 }}
                                      activeDot={{ r: 5 }}
                                      connectNulls={false}
                                      isAnimationActive
                                      animationBegin={0}
                                      animationDuration={460}
                                      animationEasing="ease-out"
                                    />
                                    <Line
                                      type="monotone"
                                      dataKey="scoreB"
                                      name={isZh ? '触发 B' : 'Occurrence B'}
                                      stroke="#e11d48"
                                      strokeWidth={2.5}
                                      strokeDasharray="6 3"
                                      dot={{ r: 3.5, fill: '#e11d48', stroke: '#ffffff', strokeWidth: 1.5 }}
                                      activeDot={{ r: 5 }}
                                      connectNulls={false}
                                      isAnimationActive
                                      animationBegin={40}
                                      animationDuration={460}
                                      animationEasing="ease-out"
                                    />
                                  </ComposedChart>
                                </ResponsiveContainer>
                              </div>
                            </div>

                            {/* Event Trail Overlap Summary */}
                            <div className="rounded-lg border border-slate-200 bg-slate-50 px-4 py-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono">
                              <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                                <span className="font-bold text-slate-800">
                                  {isZh ? '事件链差异概览:' : 'Event Trail Diff:'}
                                </span>
                                <span className="text-emerald-700 font-semibold">
                                  {isZh ? '共有' : 'Shared'}:{' '}
                                  {trailDiff.sharedEvents.length > 0
                                    ? trailDiff.sharedEvents.join(', ')
                                    : isZh
                                      ? '无'
                                      : 'None'}
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="text-indigo-700">
                                  {isZh ? '仅 A' : 'Only A'}:{' '}
                                  {trailDiff.onlyInA.length > 0
                                    ? trailDiff.onlyInA.join(', ')
                                    : '—'}
                                </span>
                                <span aria-hidden="true" className="text-slate-300">
                                  ·
                                </span>
                                <span className="text-rose-700">
                                  {isZh ? '仅 B' : 'Only B'}:{' '}
                                  {trailDiff.onlyInB.length > 0
                                    ? trailDiff.onlyInB.join(', ')
                                    : '—'}
                                </span>
                              </div>
                            </div>

                            {/* Side-by-Side Event Trails & Step Trajectories */}
                            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 items-stretch">
                              {renderComparisonColumn(compareOccA, trajA, 'A')}
                              {renderComparisonColumn(compareOccB, trajB, 'B')}
                            </div>
                          </div>

                          {/* Modal Footer */}
                          <div className="px-5 py-3 border-t border-slate-200 bg-slate-50 flex flex-wrap items-center justify-between gap-3">
                            <span className="text-[11px] font-mono text-slate-500">
                              {isZh
                                ? '支持上方下拉切换任意两条不同的 High Usage Trend 触发记录进行对比'
                                : 'Use the selectors above to compare any two distinct High Usage Trend occurrences'}
                            </span>
                            <div className="flex items-center gap-2">
                              <button
                                type="button"
                                onClick={handleClearCompareOccurrences}
                                className="px-3 py-1.5 rounded-lg border border-slate-200 bg-white hover:bg-slate-100 text-xs font-medium text-slate-700 transition-colors cursor-pointer"
                              >
                                {isZh ? '清空选择并关闭' : 'Clear & Close'}
                              </button>
                              <button
                                type="button"
                                onClick={() => setTrendCompareModalOpen(false)}
                                className="px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-medium transition-colors cursor-pointer"
                              >
                                {isZh ? '完成' : 'Done'}
                              </button>
                            </div>
                          </div>
                        </div>
                      </div>
                    );
                  })()}
                    </>
                  );
                })()}
              </div>
            </div>
          )}

          {activeView === 'files' && (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4">
                <div className="relative w-full sm:w-72">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
                  <input
                    type="text"
                    value={fileQuery}
                    onChange={(e) => setFileQuery(e.target.value)}
                    placeholder={isZh ? '搜索 QuotaCoreEngine / ModernQuotaModule...' : 'Filter files...'}
                    className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:border-slate-400"
                  />
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  {filteredFiles.map((f) => (
                    <button
                      key={f.path}
                      type="button"
                      onClick={() => setSelectedPath(f.path)}
                      className={`px-2.5 py-1.5 text-xs font-mono rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                        currentFile.path === f.path
                          ? 'bg-slate-900 text-white'
                          : 'bg-white border border-slate-200 text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                <div className="px-5 py-3.5 border-b border-slate-200 flex items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="text-xs font-mono font-semibold text-slate-900 truncate">
                      {currentFile.path}
                    </div>
                    <div className="mt-0.5 text-xs text-slate-500">
                      {isZh ? currentFile.descriptionZh : currentFile.descriptionEn}
                    </div>
                  </div>

                  <button
                    type="button"
                    onClick={() => handleCopy(currentFile.content, currentFile.path)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium bg-slate-100 hover:bg-slate-200 text-slate-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                  >
                    {copiedPath === currentFile.path ? (
                      <Check className="w-3.5 h-3.5 text-emerald-600" />
                    ) : (
                      <Copy className="w-3.5 h-3.5" />
                    )}
                    <span>
                      {copiedPath === currentFile.path
                        ? isZh
                          ? '已复制源码'
                          : 'Copied'
                        : isZh
                        ? '复制文件内容'
                        : 'Copy File'}
                    </span>
                  </button>
                </div>

                <pre className="p-5 bg-slate-950 text-slate-100 text-xs font-mono overflow-x-auto max-h-[640px] leading-relaxed">
                  {currentFile.content}
                </pre>
              </div>
            </div>
          )}

          {activeView === 'spec' && (
            <div className="space-y-6">
              <div>
                <h1 className="text-2xl font-bold tracking-tight text-slate-900">
                  {isZh
                    ? 'v2.1.58 零后台生命周期与动态 Authorization/Cookie 会话拦截架构'
                    : 'v2.1.58 Zero-Background Lifecycle & Dynamic Session Interception'}
                </h1>
                <p className="mt-1.5 text-sm text-slate-600 max-w-3xl leading-relaxed">
                  {isZh
                    ? '彻底移除所有常驻后台服务、全局系统悬浮窗、静态广播唤醒与硬编码凭证；APK 声明 0 权限、0 Service、0 Receiver，严格跟随 Gemini 前台生命周期按需运行。'
                    : 'Eliminates all background services, persistent system overlays, manifest wake-up receivers, and static tokens—running with 0 permissions and sleeping completely when Gemini is backgrounded.'}
                </p>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl divide-y divide-slate-200">
                <div className="p-5">
                  <div className="text-sm font-semibold text-slate-900">
                    {isZh
                      ? '01. 动态出站 Authorization / Cookie / X-Goog-AuthUser 实时拦截（无感切号）'
                      : '01. Dynamic Outgoing Authorization & Cookie Interception (Account-Switch Safe)'}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {isZh
                      ? '钩挂 Cronet UrlRequest.Builder.addHeader / BidirectionalStream.Builder.addHeader、gRPC io.grpc.Metadata.put / ClientCall.start 以及 OkHttp Request.Builder，实时提取稳定会话 Cookie（__Secure-1PSID / SAPISID / SID，过滤旋转的 __Secure-1PSIDTS）与 OAuth2 Bearer 指纹（sess_<12hex>）。用户在应用内切换 Google 账号时立即归档旧账号快照并切换至新账号独立槽位，彻底杜绝跨账号额度串号。'
                      : 'Intercepts Cronet UrlRequest.Builder.addHeader, gRPC Metadata.put / ClientCall.start, and OkHttp Request.Builder on the fly to derive stable per-account SHA-256 session tags—automatically isolating and refreshing quota whenever the user switches Google accounts.'}
                  </p>
                </div>

                <div className="p-5">
                  <div className="text-sm font-semibold text-slate-900">
                    {isZh
                      ? '02. 零后台应用内生命周期（前台挂载 · 后台 0 线程完全休眠）'
                      : '02. Zero-Background In-App Lifecycle (Awake on Foreground · 0 Threads on Sleep)'}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {isZh
                      ? 'ModernQuotaModule 入口直接过滤 :interactor、:crash_report、:background 等非 UI 守护进程；QuotaHudView 仅在 Gemini Activity 进入前台时初始化并挂载，当全部 Activity 停止 (startedActivityCount == 0) 或触发 TRIM_MEMORY_UI_HIDDEN 时立即卸载 HUD、注销 ContentObserver、清空内存凭证缓冲，并通过 allowCoreThreadTimeOut(true) 将工作线程彻底归零。'
                      : 'ModernQuotaModule skips non-UI background daemons (:interactor, :background, etc.); QuotaHudView initializes strictly when a Gemini Activity enters foreground and detaches + unregisters observers + spins worker threads down to 0 via allowCoreThreadTimeOut(true) on background.'}
                  </p>
                </div>

                <div className="p-5">
                  <div className="text-sm font-semibold text-slate-900">
                    {isZh
                      ? '03. 严格事件驱动轻量刷新（仅在打开 Gemini 或发送提问时触发）'
                      : '03. Strictly Event-Driven Refresh (Only on App Open or Query Dispatch)'}
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {isZh
                      ? '无任何定时轮询循环；仅在打开 Gemini (APP_OPEN)、出站提问发送 (Cronet UrlRequest.start / gRPC ClientCall.sendMessage -> QUERY_SENT)、账号切换 (ACCOUNT_SWITCH) 或手动点击胶囊刷新图标 (MANUAL_TAP) 时执行轻量级状态采集。'
                      : 'Zero polling timers: lightweight quota refresh runs strictly on APP_OPEN, outgoing query dispatch (Cronet UrlRequest.start / gRPC ClientCall.sendMessage -> QUERY_SENT), ACCOUNT_SWITCH, or manual refresh tap.'}
                  </p>
                </div>

                <div className="p-5">
                  <div className="text-sm font-semibold text-slate-900 flex items-center justify-between">
                    <span>
                      {isZh
                        ? '04. 持久化应用签名保护（保留原始应用签名 · 解决安装覆盖不兼容）'
                        : '04. Persistent App Signature (Keep App Signature & Seamless Overwrite Updates)'}
                    </span>
                    <span className="text-[11px] font-mono text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded border border-emerald-200">
                      v1 + v2 Signing
                    </span>
                  </div>
                  <p className="mt-1.5 text-sm text-slate-600 leading-relaxed">
                    {isZh
                      ? '模块仓库内置并固化持久化 release 签名库，并在 GitHub Actions 中支持自动继承仓库密钥。杜绝 CI 每次运行重新生成随机密钥导致签名不一致（解决 INSTALL_FAILED_UPDATE_INCOMPATIBLE 签名冲突错误）。如需使用您手机上原有安装包的专属签名，只需在 GitHub 仓库 Settings -> Secrets 中添加 RELEASE_KEYSTORE_BASE64，CI 即可无缝沿用您原本的签名证书。'
                      : 'Includes persistent repository signing keystore and supports GitHub Repository Secret RELEASE_KEYSTORE_BASE64 to guarantee that every CI and local build produces APKs with the exact same cryptographic signature, eliminating signature mismatch (INSTALL_FAILED_UPDATE_INCOMPATIBLE) errors on APK updates.'}
                  </p>
                  <div className="mt-3 bg-slate-50 border border-slate-200 rounded-lg p-3 font-mono text-xs text-slate-700 space-y-1">
                    <div><span className="text-slate-400"># GitHub Secrets (Optional Custom Keystore):</span></div>
                    <div><span className="text-indigo-600">RELEASE_KEYSTORE_BASE64</span>: &lt;base64-encoded-keystore&gt;</div>
                    <div><span className="text-indigo-600">RELEASE_KEYSTORE_PASSWORD</span>: android <span className="text-slate-400">(default)</span></div>
                    <div><span className="text-indigo-600">RELEASE_KEY_ALIAS</span>: release <span className="text-slate-400">(default)</span></div>
                  </div>
                </div>
              </div>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
