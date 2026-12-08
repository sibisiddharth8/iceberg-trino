import { config } from "../config/env.js";
import { AppError } from "../errors/AppError.js";
import {
  assertSafeIdentifier,
  ensureIcebergCatalog,
  queryStarRocks,
  quoteIdentifier,
} from "../db/starrocks.js";

export type ColumnCategory = "numeric" | "categorical" | "boolean" | "temporal";

export interface ClassifiedColumn {
  name: string;
  rawType: string;
  category: ColumnCategory;
}

export interface DashboardTableCard {
  tableName: string;
  rowCount: number;
  columnCount: number;
  snapshotCount: number;
  fileCount: number;
  storageBytes: number;
  lastCommittedAt: string | null;
  numericColumns: string[];
  categoricalColumns: string[];
  temporalColumns: string[];
}

export interface RecentSnapshotActivity {
  tableName: string;
  snapshotId: string;
  operation: string;
  committedAt: string;
}

export interface DashboardOverviewResult {
  engine: {
    name: "StarRocks";
    catalog: string;
    status: "online";
    version: string;
    latencyMs: number;
  };
  namespace: string;
  summary: {
    tableCount: number;
    totalRows: number;
    totalSnapshots: number;
    totalFiles: number;
    totalStorageBytes: number;
  };
  tables: DashboardTableCard[];
  recentActivity: RecentSnapshotActivity[];
}

export interface BreakdownItem {
  label: string;
  count: number;
  percentage: number;
  metricSum: number | null;
  metricAvg: number | null;
}

export interface TableSummaryResult {
  tableName: string;
  namespace: string;
  rowCount: number;
  durationMs: number;
  availableGroupBy: string[];
  availableMetrics: string[];
  selectedGroupBy: string | null;
  selectedMetric: string | null;
  metricTotals: {
    sum: number;
    avg: number;
    min: number;
    max: number;
  } | null;
  breakdown: BreakdownItem[];
}

function classifyStarRocksType(rawType: string): ColumnCategory {
  const upper = rawType.toUpperCase();
  if (
    upper.startsWith("DECIMAL") ||
    upper.startsWith("BIGINT") ||
    upper.startsWith("INT") ||
    upper.startsWith("TINYINT") ||
    upper.startsWith("SMALLINT") ||
    upper.startsWith("LARGEINT") ||
    upper.startsWith("FLOAT") ||
    upper.startsWith("DOUBLE")
  ) {
    return "numeric";
  }
  if (upper === "BOOLEAN" || upper === "BOOL") {
    return "boolean";
  }
  if (
    upper.startsWith("DATE") ||
    upper.startsWith("DATETIME") ||
    upper.startsWith("TIMESTAMP")
  ) {
    return "temporal";
  }
  return "categorical";
}

async function getEngineMetadata(): Promise<{ version: string }> {
  const rows = await queryStarRocks<{ Version?: string; Alive?: string }>(
    "SHOW FRONTENDS"
  );
  const active = rows.find((r) => String(r.Alive).toLowerCase() === "true") ?? rows[0];
  return {
    version: active?.Version ? String(active.Version) : "unknown",
  };
}

async function namespaceExists(catalog: string, namespace: string): Promise<boolean> {
  const rows = await queryStarRocks<Record<string, string>>(
    `SHOW DATABASES FROM ${quoteIdentifier(catalog)} LIKE ?`,
    [namespace]
  );
  return rows.length > 0;
}

async function listTablesInNamespace(
  catalog: string,
  namespace: string
): Promise<string[]> {
  const rows = await queryStarRocks<Record<string, string>>(
    `SHOW TABLES FROM ${quoteIdentifier(catalog)}.${quoteIdentifier(namespace)}`
  );
  return rows
    .map((row) => Object.values(row)[0])
    .filter((name): name is string => Boolean(name))
    .sort((a, b) => a.localeCompare(b));
}

async function describeTableColumns(
  catalog: string,
  namespace: string,
  tableName: string
): Promise<ClassifiedColumn[]> {
  const rows = await queryStarRocks<{ Field: string; Type: string }>(
    `DESCRIBE ${quoteIdentifier(catalog)}.${quoteIdentifier(namespace)}.${quoteIdentifier(tableName)}`
  );
  return rows.map((r) => ({
    name: r.Field,
    rawType: r.Type,
    category: classifyStarRocksType(r.Type),
  }));
}

function fullTableRef(catalog: string, namespace: string, tableName: string): string {
  return `${quoteIdentifier(catalog)}.${quoteIdentifier(namespace)}.${quoteIdentifier(tableName)}`;
}

function metaTableRef(
  catalog: string,
  namespace: string,
  tableName: string,
  metaSuffix: "$snapshots" | "$files"
): string {
  const safeTable = assertSafeIdentifier(tableName, "tableName");
  return `${quoteIdentifier(catalog)}.${quoteIdentifier(namespace)}.\`${safeTable}${metaSuffix}\``;
}

export async function getDashboardOverview(
  rawNamespace?: string
): Promise<DashboardOverviewResult> {
  const start = Date.now();
  const catalog = assertSafeIdentifier(config.starrocks.catalog, "catalog");
  const namespace = assertSafeIdentifier(
    rawNamespace || config.starrocks.defaultNamespace,
    "namespace"
  );

  await ensureIcebergCatalog();
  const engineMeta = await getEngineMetadata();

  const hasNs = await namespaceExists(catalog, namespace);
  if (!hasNs) {
    return {
      engine: {
        name: "StarRocks",
        catalog,
        status: "online",
        version: engineMeta.version,
        latencyMs: Date.now() - start,
      },
      namespace,
      summary: {
        tableCount: 0,
        totalRows: 0,
        totalSnapshots: 0,
        totalFiles: 0,
        totalStorageBytes: 0,
      },
      tables: [],
      recentActivity: [],
    };
  }

  const tableNames = await listTablesInNamespace(catalog, namespace);
  const recentActivityPool: RecentSnapshotActivity[] = [];

  const tableCards = await Promise.all(
    tableNames.map(async (tableName): Promise<DashboardTableCard> => {
      const fqn = fullTableRef(catalog, namespace, tableName);
      const snapshotsFqn = metaTableRef(catalog, namespace, tableName, "$snapshots");
      const filesFqn = metaTableRef(catalog, namespace, tableName, "$files");

      const [columns, countRows, snapshotRows, fileRows] = await Promise.all([
        describeTableColumns(catalog, namespace, tableName),
        queryStarRocks<{ row_count: number | string }>(
          `SELECT COUNT(*) AS row_count FROM ${fqn}`
        ),
        queryStarRocks<{
          snapshot_id: string | number;
          operation: string;
          committed_at: string | Date;
        }>(
          `SELECT CAST(snapshot_id AS VARCHAR) AS snapshot_id, operation, committed_at FROM ${snapshotsFqn} ORDER BY committed_at DESC`
        ).catch(() => []),
        queryStarRocks<{
          file_count: number | string;
          storage_bytes: number | string | null;
        }>(
          `SELECT COUNT(*) AS file_count, COALESCE(SUM(file_size_in_bytes), 0) AS storage_bytes FROM ${filesFqn}`
        ).catch(() => [{ file_count: 0, storage_bytes: 0 }]),
      ]);

      for (const snap of snapshotRows.slice(0, 5)) {
        recentActivityPool.push({
          tableName,
          snapshotId: String(snap.snapshot_id),
          operation: String(snap.operation ?? "unknown").toUpperCase(),
          committedAt:
            snap.committed_at instanceof Date
              ? snap.committed_at.toISOString()
              : String(snap.committed_at),
        });
      }

      const lastSnap = snapshotRows[0];
      const lastCommittedAt = lastSnap
        ? lastSnap.committed_at instanceof Date
          ? lastSnap.committed_at.toISOString()
          : String(lastSnap.committed_at)
        : null;

      return {
        tableName,
        rowCount: Number(countRows[0]?.row_count ?? 0),
        columnCount: columns.length,
        snapshotCount: snapshotRows.length,
        fileCount: Number(fileRows[0]?.file_count ?? 0),
        storageBytes: Number(fileRows[0]?.storage_bytes ?? 0),
        lastCommittedAt,
        numericColumns: columns
          .filter((c) => c.category === "numeric")
          .map((c) => c.name),
        categoricalColumns: columns
          .filter((c) => c.category === "categorical" || c.category === "boolean")
          .map((c) => c.name),
        temporalColumns: columns
          .filter((c) => c.category === "temporal")
          .map((c) => c.name),
      };
    })
  );

  const summary = tableCards.reduce(
    (acc, t) => ({
      tableCount: acc.tableCount + 1,
      totalRows: acc.totalRows + t.rowCount,
      totalSnapshots: acc.totalSnapshots + t.snapshotCount,
      totalFiles: acc.totalFiles + t.fileCount,
      totalStorageBytes: acc.totalStorageBytes + t.storageBytes,
    }),
    {
      tableCount: 0,
      totalRows: 0,
      totalSnapshots: 0,
      totalFiles: 0,
      totalStorageBytes: 0,
    }
  );

  recentActivityPool.sort(
    (a, b) => new Date(b.committedAt).getTime() - new Date(a.committedAt).getTime()
  );

  return {
    engine: {
      name: "StarRocks",
      catalog,
      status: "online",
      version: engineMeta.version,
      latencyMs: Date.now() - start,
    },
    namespace,
    summary,
    tables: tableCards,
    recentActivity: recentActivityPool.slice(0, 8),
  };
}

async function pickSmartDefaultGroupBy(
  fqn: string,
  candidates: ClassifiedColumn[],
  rowCount: number
): Promise<string | null> {
  if (candidates.length === 0 || rowCount === 0) {
    return candidates[0]?.name ?? null;
  }

  // Prefer non-ID columns first when checking cardinality
  const ordered = [...candidates].sort((a, b) => {
    const aIsId = a.name.toLowerCase().endsWith("_id") || a.name.toLowerCase() === "id";
    const bIsId = b.name.toLowerCase().endsWith("_id") || b.name.toLowerCase() === "id";
    return Number(aIsId) - Number(bIsId);
  });

  const sampleCandidates = ordered.slice(0, 8);
  const selectExprs = sampleCandidates
    .map(
      (c, i) =>
        `COUNT(DISTINCT ${quoteIdentifier(c.name, "column")}) AS c_${i}`
    )
    .join(", ");

  const statsRows = await queryStarRocks<Record<string, number | string>>(
    `SELECT ${selectExprs} FROM ${fqn}`
  );
  const stats = statsRows[0] ?? {};

  // Ideal category column has 2..30 distinct values
  for (let i = 0; i < sampleCandidates.length; i++) {
    const distinct = Number(stats[`c_${i}`] ?? 0);
    if (distinct >= 2 && distinct <= 30) {
      return sampleCandidates[i].name;
    }
  }

  // Fallback to first candidate with >1 distinct values, or first candidate
  for (let i = 0; i < sampleCandidates.length; i++) {
    const distinct = Number(stats[`c_${i}`] ?? 0);
    if (distinct > 1) {
      return sampleCandidates[i].name;
    }
  }

  return sampleCandidates[0].name;
}

export async function getTableSummary(options: {
  tableName: string;
  namespace?: string;
  groupBy?: string;
  metricColumn?: string;
  limit?: number;
}): Promise<TableSummaryResult> {
  const start = Date.now();
  const catalog = assertSafeIdentifier(config.starrocks.catalog, "catalog");
  const namespace = assertSafeIdentifier(
    options.namespace || config.starrocks.defaultNamespace,
    "namespace"
  );
  const tableName = assertSafeIdentifier(options.tableName, "tableName");
  const limit = Math.min(Math.max(options.limit ?? 8, 1), 50);

  await ensureIcebergCatalog();

  const hasNs = await namespaceExists(catalog, namespace);
  if (!hasNs) {
    throw new AppError(
      404,
      `Namespace '${namespace}' was not found in StarRocks catalog '${catalog}'.`,
      "NAMESPACE_NOT_FOUND"
    );
  }

  const tables = await listTablesInNamespace(catalog, namespace);
  if (!tables.includes(tableName)) {
    throw new AppError(
      404,
      `Table '${namespace}.${tableName}' does not exist in Iceberg catalog.`,
      "TABLE_NOT_FOUND"
    );
  }

  const fqn = fullTableRef(catalog, namespace, tableName);
  const columns = await describeTableColumns(catalog, namespace, tableName);

  const groupableColumns = columns.filter(
    (c) =>
      c.category === "categorical" ||
      c.category === "boolean" ||
      c.category === "temporal"
  );
  const numericColumns = columns.filter((c) => c.category === "numeric");

  const availableGroupBy = groupableColumns.map((c) => c.name);
  const availableMetrics = numericColumns.map((c) => c.name);

  if (options.groupBy && !availableGroupBy.includes(options.groupBy)) {
    const existsInTable = columns.some((c) => c.name === options.groupBy);
    throw new AppError(
      400,
      existsInTable
        ? `Column '${options.groupBy}' is numeric and cannot be used as groupBy.`
        : `Column '${options.groupBy}' does not exist on table '${tableName}'.`,
      "INVALID_GROUP_BY_COLUMN"
    );
  }

  if (options.metricColumn && !availableMetrics.includes(options.metricColumn)) {
    const existsInTable = columns.some((c) => c.name === options.metricColumn);
    throw new AppError(
      400,
      existsInTable
        ? `Column '${options.metricColumn}' is not numeric and cannot be aggregated as a metric.`
        : `Column '${options.metricColumn}' does not exist on table '${tableName}'.`,
      "INVALID_METRIC_COLUMN"
    );
  }

  const countRes = await queryStarRocks<{ row_count: number | string }>(
    `SELECT COUNT(*) AS row_count FROM ${fqn}`
  );
  const rowCount = Number(countRes[0]?.row_count ?? 0);

  const selectedGroupBy =
    options.groupBy ??
    (await pickSmartDefaultGroupBy(fqn, groupableColumns, rowCount));

  const selectedMetric =
    options.metricColumn ?? (numericColumns[0]?.name ?? null);

  let metricTotals: TableSummaryResult["metricTotals"] = null;
  if (selectedMetric && rowCount > 0) {
    const metricCol = quoteIdentifier(selectedMetric, "metricColumn");
    const totalsRows = await queryStarRocks<{
      m_sum: number | string | null;
      m_avg: number | string | null;
      m_min: number | string | null;
      m_max: number | string | null;
    }>(
      `SELECT COALESCE(SUM(${metricCol}), 0) AS m_sum, COALESCE(ROUND(AVG(${metricCol}), 2), 0) AS m_avg, MIN(${metricCol}) AS m_min, MAX(${metricCol}) AS m_max FROM ${fqn}`
    );
    const t = totalsRows[0];
    if (t) {
      metricTotals = {
        sum: Number(t.m_sum ?? 0),
        avg: Number(t.m_avg ?? 0),
        min: Number(t.m_min ?? 0),
        max: Number(t.m_max ?? 0),
      };
    }
  }

  let breakdown: BreakdownItem[] = [];
  if (selectedGroupBy && rowCount > 0) {
    const groupCol = quoteIdentifier(selectedGroupBy, "groupBy");
    const metricSelect = selectedMetric
      ? `, COALESCE(SUM(${quoteIdentifier(selectedMetric, "metricColumn")}), 0) AS metric_sum, COALESCE(ROUND(AVG(${quoteIdentifier(selectedMetric, "metricColumn")}), 2), 0) AS metric_avg`
      : "";
    const orderByExpr = selectedMetric ? "metric_sum DESC, item_count DESC" : "item_count DESC";

    const rows = await queryStarRocks<{
      label: string | number | boolean | null;
      item_count: number | string;
      metric_sum?: number | string | null;
      metric_avg?: number | string | null;
    }>(
      `SELECT CAST(${groupCol} AS VARCHAR) AS label, COUNT(*) AS item_count${metricSelect} FROM ${fqn} GROUP BY ${groupCol} ORDER BY ${orderByExpr} LIMIT ?`,
      [limit]
    );

    breakdown = rows.map((r) => {
      const count = Number(r.item_count ?? 0);
      return {
        label: r.label === null || r.label === undefined ? "(null)" : String(r.label),
        count,
        percentage: rowCount > 0 ? Number(((count / rowCount) * 100).toFixed(1)) : 0,
        metricSum: selectedMetric ? Number(r.metric_sum ?? 0) : null,
        metricAvg: selectedMetric ? Number(r.metric_avg ?? 0) : null,
      };
    });
  }

  return {
    tableName,
    namespace,
    rowCount,
    durationMs: Date.now() - start,
    availableGroupBy,
    availableMetrics,
    selectedGroupBy,
    selectedMetric,
    metricTotals,
    breakdown,
  };
}

export async function refreshDashboardCache(options?: {
  namespace?: string;
  tableName?: string;
}): Promise<{ refreshedTables: string[]; namespace: string }> {
  const catalog = assertSafeIdentifier(config.starrocks.catalog, "catalog");
  const namespace = assertSafeIdentifier(
    options?.namespace || config.starrocks.defaultNamespace,
    "namespace"
  );

  await ensureIcebergCatalog();

  const hasNs = await namespaceExists(catalog, namespace);
  if (!hasNs) {
    return { refreshedTables: [], namespace };
  }

  const existingTables = await listTablesInNamespace(catalog, namespace);
  const targets = options?.tableName ? [options.tableName] : existingTables;

  if (options?.tableName && !existingTables.includes(options.tableName)) {
    throw new AppError(
      404,
      `Table '${namespace}.${options.tableName}' does not exist in Iceberg catalog.`,
      "TABLE_NOT_FOUND"
    );
  }

  const refreshedTables: string[] = [];
  for (const tbl of targets) {
    await queryStarRocks(
      `REFRESH EXTERNAL TABLE ${fullTableRef(catalog, namespace, tbl)}`
    );
    refreshedTables.push(tbl);
  }

  return { refreshedTables, namespace };
}

export async function refreshStarRocksTableBestEffort(
  tableName?: string,
  namespace?: string
): Promise<void> {
  try {
    await refreshDashboardCache({ tableName, namespace });
  } catch {
    // Non-fatal: StarRocks might not be running or table might have just been dropped
  }
}
