export interface TrendSpikePoint {
  time: string;
  score: number;
  event: string;
}

export type TrendOccurrenceStatus = 'active' | 'archived';

export const TREND_ARCHIVE_AGE_MS = 24 * 60 * 60 * 1000;

export interface HighUsageTrendOccurrence {
  id: string;
  consecutiveIncreases: number;
  thresholdAtTrigger: number;
  startScore: number;
  curScore: number;
  delta: number;
  windowSec: number;
  timeMs: string;
  sessionTag: string;
  events: string[];
  scores: TrendSpikePoint[];
  triggeredAtMs: number;
  wasHighBatteryImpact: boolean;
  highBatteryThresholdAtTrigger: number;
  triggerConfidencePct: number;
  preceding30sEvents: number;
  preceding30sDensityPerSec: number;
  streakDurationMs: number;
  streakStartTimeMs: string;
  status?: TrendOccurrenceStatus;
  archivedAtMs?: number;
  note?: string;
  noteUpdatedAtMs?: number;
}

export const TREND_OCCURRENCE_MAX_ITEMS = 20;

const TREND_BACKUP_DB_NAME = '_ge_hidden_trend_vault';
const TREND_BACKUP_DB_VERSION = 1;
const TREND_BACKUP_STORE_NAME = 'trend_occurrence_backups';
const TREND_BACKUP_LATEST_SLOT = 'latest';
const TREND_BACKUP_CHECKPOINT_SLOTS = ['checkpoint_0', 'checkpoint_1', 'checkpoint_2'] as const;

interface TrendBackupRecord {
  slot: string;
  updatedAtMs: number;
  schemaVersion: number;
  explicitReset?: boolean;
  occurrences: HighUsageTrendOccurrence[];
}

export interface RecoveredTrendBackup {
  occurrences: HighUsageTrendOccurrence[];
  updatedAtMs: number;
  explicitReset: boolean;
}

export interface TrendArchiveReconciliationResult {
  items: HighUsageTrendOccurrence[];
  newlyArchivedCount: number;
  normalizedCount: number;
  archivedTotalCount: number;
}

export function reconcileTrendOccurrencesArchiveStatus(
  occurrences: HighUsageTrendOccurrence[],
  nowMs: number = Date.now(),
  maxActiveAgeMs: number = TREND_ARCHIVE_AGE_MS
): TrendArchiveReconciliationResult {
  let newlyArchivedCount = 0;
  let normalizedCount = 0;
  let archivedTotalCount = 0;

  const items = occurrences.map((occ) => {
    const isOlderThanThreshold =
      Number.isFinite(occ.triggeredAtMs) && nowMs - occ.triggeredAtMs > maxActiveAgeMs;
    const isAlreadyArchived = occ.status === 'archived';

    if (isAlreadyArchived) {
      archivedTotalCount += 1;
      if (occ.archivedAtMs === undefined) {
        normalizedCount += 1;
        return {
          ...occ,
          status: 'archived' as const,
          archivedAtMs: nowMs,
        };
      }
      return occ;
    }

    if (isOlderThanThreshold) {
      newlyArchivedCount += 1;
      archivedTotalCount += 1;
      return {
        ...occ,
        status: 'archived' as const,
        archivedAtMs: occ.archivedAtMs ?? nowMs,
      };
    }

    if (occ.status !== 'active') {
      normalizedCount += 1;
      return {
        ...occ,
        status: 'active' as const,
      };
    }

    return occ;
  });

  return {
    items,
    newlyArchivedCount,
    normalizedCount,
    archivedTotalCount,
  };
}

export function sanitizeTrendOccurrenceList(raw: unknown): HighUsageTrendOccurrence[] {
  if (!Array.isArray(raw)) return [];
  const valid: HighUsageTrendOccurrence[] = [];
  for (const item of raw) {
    if (
      !item ||
      typeof item !== 'object' ||
      typeof (item as HighUsageTrendOccurrence).id !== 'string' ||
      typeof (item as HighUsageTrendOccurrence).triggeredAtMs !== 'number' ||
      !Number.isFinite((item as HighUsageTrendOccurrence).triggeredAtMs)
    ) {
      continue;
    }
    const candidate = item as HighUsageTrendOccurrence;
    const normalizedStatus: TrendOccurrenceStatus =
      candidate.status === 'archived' ? 'archived' : 'active';
    const hasValidArchivedAtMs =
      typeof candidate.archivedAtMs === 'number' && Number.isFinite(candidate.archivedAtMs);
    valid.push({
      id: candidate.id,
      consecutiveIncreases: Number(candidate.consecutiveIncreases) || 0,
      thresholdAtTrigger: Number(candidate.thresholdAtTrigger) || 3,
      startScore: Number(candidate.startScore) || 0,
      curScore: Number(candidate.curScore) || 0,
      delta: Number(candidate.delta) || 0,
      windowSec: Number(candidate.windowSec) || 0,
      timeMs: typeof candidate.timeMs === 'string' ? candidate.timeMs : '',
      sessionTag: typeof candidate.sessionTag === 'string' ? candidate.sessionTag : 'default',
      events: Array.isArray(candidate.events)
        ? candidate.events.filter((ev: unknown): ev is string => typeof ev === 'string')
        : [],
      scores: Array.isArray(candidate.scores)
        ? candidate.scores.filter(
            (pt: unknown): pt is TrendSpikePoint =>
              Boolean(pt) &&
              typeof pt === 'object' &&
              typeof (pt as TrendSpikePoint).score === 'number' &&
              typeof (pt as TrendSpikePoint).time === 'string'
          )
        : [],
      triggeredAtMs: candidate.triggeredAtMs,
      wasHighBatteryImpact: Boolean(candidate.wasHighBatteryImpact),
      highBatteryThresholdAtTrigger: Number(candidate.highBatteryThresholdAtTrigger) || 75,
      triggerConfidencePct: Number(candidate.triggerConfidencePct) || 0,
      preceding30sEvents: Number(candidate.preceding30sEvents) || 0,
      preceding30sDensityPerSec: Number(candidate.preceding30sDensityPerSec) || 0,
      streakDurationMs: Number(candidate.streakDurationMs) || 0,
      streakStartTimeMs:
        typeof candidate.streakStartTimeMs === 'string' ? candidate.streakStartTimeMs : '',
      status: normalizedStatus,
      ...(normalizedStatus === 'archived' && hasValidArchivedAtMs
        ? { archivedAtMs: candidate.archivedAtMs }
        : {}),
      ...(typeof candidate.note === 'string' && candidate.note.trim().length > 0
        ? { note: candidate.note }
        : {}),
      ...(typeof candidate.noteUpdatedAtMs === 'number' &&
      Number.isFinite(candidate.noteUpdatedAtMs)
        ? { noteUpdatedAtMs: candidate.noteUpdatedAtMs }
        : {}),
    });
    if (valid.length >= TREND_OCCURRENCE_MAX_ITEMS) break;
  }
  return valid;
}

export function computeTrendOccurrencesSignature(occurrences: HighUsageTrendOccurrence[]): string {
  if (occurrences.length === 0) return 'empty';
  return occurrences
    .slice(0, TREND_OCCURRENCE_MAX_ITEMS)
    .map(
      (o) =>
        `${o.id}:${o.triggeredAtMs}:${o.curScore}:${o.consecutiveIncreases}:${o.status ?? 'active'}:${o.archivedAtMs ?? 0}:${o.noteUpdatedAtMs ?? 0}:${o.note ?? ''}`
    )
    .join('|');
}

export function mergeRecoveredTrendOccurrences(
  primary: HighUsageTrendOccurrence[],
  backup: HighUsageTrendOccurrence[]
): HighUsageTrendOccurrence[] {
  const byId = new Map<string, HighUsageTrendOccurrence>();

  for (const item of sanitizeTrendOccurrenceList(backup)) {
    byId.set(item.id, item);
  }

  for (const item of sanitizeTrendOccurrenceList(primary)) {
    const existing = byId.get(item.id);
    if (!existing) {
      byId.set(item.id, item);
      continue;
    }

    const itemNoteTs = item.noteUpdatedAtMs ?? 0;
    const existingNoteTs = existing.noteUpdatedAtMs ?? 0;
    const useExistingNote =
      existingNoteTs > itemNoteTs || (!item.note && typeof existing.note === 'string');
    const resolvedArchived =
      item.status === 'archived' || existing.status === 'archived';
    const resolvedArchivedAtMs =
      item.archivedAtMs ?? existing.archivedAtMs;

    byId.set(item.id, {
      ...existing,
      ...item,
      status: resolvedArchived ? 'archived' : 'active',
      ...(resolvedArchived && resolvedArchivedAtMs !== undefined
        ? { archivedAtMs: resolvedArchivedAtMs }
        : {}),
      ...(useExistingNote && existing.note
        ? {
            note: existing.note,
            ...(existing.noteUpdatedAtMs !== undefined
              ? { noteUpdatedAtMs: existing.noteUpdatedAtMs }
              : {}),
          }
        : {}),
    });
  }

  return Array.from(byId.values())
    .sort((a, b) => b.triggeredAtMs - a.triggeredAtMs)
    .slice(0, TREND_OCCURRENCE_MAX_ITEMS);
}

function getIndexedDbFactory(): IDBFactory | null {
  try {
    if (typeof window === 'undefined' || !('indexedDB' in window) || !window.indexedDB) {
      return null;
    }
    return window.indexedDB;
  } catch {
    return null;
  }
}

function openTrendVaultDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    const idb = getIndexedDbFactory();
    if (!idb) {
      resolve(null);
      return;
    }

    try {
      const request = idb.open(TREND_BACKUP_DB_NAME, TREND_BACKUP_DB_VERSION);
      let settled = false;
      const finish = (db: IDBDatabase | null) => {
        if (settled) return;
        settled = true;
        resolve(db);
      };

      request.onupgradeneeded = () => {
        try {
          const db = request.result;
          if (!db.objectStoreNames.contains(TREND_BACKUP_STORE_NAME)) {
            db.createObjectStore(TREND_BACKUP_STORE_NAME, { keyPath: 'slot' });
          }
        } catch {
          // Ignore upgrade errors inside restricted contexts
        }
      };

      request.onsuccess = () => {
        const db = request.result;
        if (!db.objectStoreNames.contains(TREND_BACKUP_STORE_NAME)) {
          try {
            db.close();
          } catch {
            // Ignore close failure
          }
          finish(null);
          return;
        }
        finish(db);
      };

      request.onerror = () => finish(null);
      request.onblocked = () => finish(null);
    } catch {
      resolve(null);
    }
  });
}

export async function writeTrendOccurrencesIdbBackup(
  occurrences: HighUsageTrendOccurrence[],
  options?: { isCheckpoint?: boolean; allowEmpty?: boolean }
): Promise<boolean> {
  const sanitized = sanitizeTrendOccurrenceList(occurrences);
  if (sanitized.length === 0 && !options?.allowEmpty) {
    return false;
  }

  const db = await openTrendVaultDb();
  if (!db) return false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(ok);
    };

    try {
      const tx = db.transaction(TREND_BACKUP_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TREND_BACKUP_STORE_NAME);
      const now = Date.now();

      const latestRecord: TrendBackupRecord = {
        slot: TREND_BACKUP_LATEST_SLOT,
        updatedAtMs: now,
        schemaVersion: 1,
        explicitReset: false,
        occurrences: sanitized,
      };
      store.put(latestRecord);

      if (options?.isCheckpoint && sanitized.length > 0) {
        const slotIdx = Math.floor(now / 30000) % TREND_BACKUP_CHECKPOINT_SLOTS.length;
        const checkpointRecord: TrendBackupRecord = {
          slot: TREND_BACKUP_CHECKPOINT_SLOTS[slotIdx],
          updatedAtMs: now,
          schemaVersion: 1,
          explicitReset: false,
          occurrences: sanitized,
        };
        store.put(checkpointRecord);
      }

      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}

export async function readLatestTrendOccurrencesIdbBackup(): Promise<RecoveredTrendBackup | null> {
  const db = await openTrendVaultDb();
  if (!db) return null;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (res: RecoveredTrendBackup | null) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(res);
    };

    try {
      const tx = db.transaction(TREND_BACKUP_STORE_NAME, 'readonly');
      const store = tx.objectStore(TREND_BACKUP_STORE_NAME);
      const allSlots = [TREND_BACKUP_LATEST_SLOT, ...TREND_BACKUP_CHECKPOINT_SLOTS];
      const records: TrendBackupRecord[] = [];

      for (const slot of allSlots) {
        const req = store.get(slot);
        req.onsuccess = () => {
          if (req.result && typeof req.result === 'object') {
            records.push(req.result as TrendBackupRecord);
          }
        };
      }

      tx.oncomplete = () => {
        const latest = records.find((r) => r.slot === TREND_BACKUP_LATEST_SLOT);
        if (
          latest &&
          latest.explicitReset === true &&
          sanitizeTrendOccurrenceList(latest.occurrences).length === 0
        ) {
          finish({
            occurrences: [],
            updatedAtMs: Number(latest.updatedAtMs) || 0,
            explicitReset: true,
          });
          return;
        }

        const nonEmptyRecords = records
          .map((r) => ({
            updatedAtMs: Number(r.updatedAtMs) || 0,
            occurrences: sanitizeTrendOccurrenceList(r.occurrences),
            slot: r.slot,
          }))
          .filter((r) => r.occurrences.length > 0)
          .sort((a, b) => {
            if (a.slot === TREND_BACKUP_LATEST_SLOT && b.updatedAtMs <= a.updatedAtMs) return -1;
            if (b.slot === TREND_BACKUP_LATEST_SLOT && a.updatedAtMs <= b.updatedAtMs) return 1;
            return b.updatedAtMs - a.updatedAtMs;
          });

        if (nonEmptyRecords.length === 0) {
          finish(null);
          return;
        }

        const best = nonEmptyRecords[0];
        finish({
          occurrences: best.occurrences,
          updatedAtMs: best.updatedAtMs,
          explicitReset: false,
        });
      };

      tx.onerror = () => finish(null);
      tx.onabort = () => finish(null);
    } catch {
      finish(null);
    }
  });
}

export async function clearTrendOccurrencesIdbBackups(): Promise<boolean> {
  const db = await openTrendVaultDb();
  if (!db) return false;

  return new Promise((resolve) => {
    let settled = false;
    const finish = (ok: boolean) => {
      if (settled) return;
      settled = true;
      try {
        db.close();
      } catch {
        // Ignore close errors
      }
      resolve(ok);
    };

    try {
      const tx = db.transaction(TREND_BACKUP_STORE_NAME, 'readwrite');
      const store = tx.objectStore(TREND_BACKUP_STORE_NAME);

      store.put({
        slot: TREND_BACKUP_LATEST_SLOT,
        updatedAtMs: Date.now(),
        schemaVersion: 1,
        explicitReset: true,
        occurrences: [],
      } satisfies TrendBackupRecord);

      for (const checkpointSlot of TREND_BACKUP_CHECKPOINT_SLOTS) {
        store.delete(checkpointSlot);
      }

      tx.oncomplete = () => finish(true);
      tx.onerror = () => finish(false);
      tx.onabort = () => finish(false);
    } catch {
      finish(false);
    }
  });
}
