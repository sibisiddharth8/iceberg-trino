export interface ColumnMeta {
  name: string;
  type: string;
}

export interface TableSummary {
  identifier: string;
  namespace: string;
  tableName: string;
  totalRows: number;
  snapshotCount: number;
  currentSnapshotId: string | null;
  columns: ColumnMeta[];
}

export interface SnapshotHistoryItem {
  snapshotId: string;
  timestampMs: number;
  createdAt: string;
  operation: string;
  addedRecords: string | null;
  totalRecords: string | null;
}

export interface SampleItem {
  id: string;
  name: string;
  s3Uri: string;
  targetTable: string;
  records: number;
  description: string;
  tag: string;
}

export interface IngestResponseData {
  success: boolean;
  action: "created" | "appended";
  table: string;
  namespace: string;
  tableName: string;
  snapshotId: string | null;
  rowsAdded: number;
  totalRows: number;
  schema: ColumnMeta[];
  message: string;
}

export interface SchemaMismatchDetails {
  isMatch: boolean;
  missingColumns: string[];
  extraColumns: string[];
  typeMismatches: Array<{
    column: string;
    expectedType: string;
    actualType: string;
  }>;
}

export interface QueryResultData {
  columns: ColumnMeta[];
  rows: unknown[][];
  rowCount: number;
  durationMs: number;
  queryId?: string;
}

export interface ApiErrorPayload {
  code: string;
  message: string;
  details?: unknown;
}

export interface ApiResponseEnvelope<T> {
  success: boolean;
  message: string;
  data: T;
  error?: ApiErrorPayload;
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

export interface DashboardOverviewData {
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

export interface DashboardBreakdownItem {
  label: string;
  count: number;
  percentage: number;
  metricSum: number | null;
  metricAvg: number | null;
}

export interface DashboardTableSummaryData {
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
  breakdown: DashboardBreakdownItem[];
}
