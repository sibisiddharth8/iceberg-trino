import { useState, useEffect, useCallback } from 'react';
import { Link } from 'react-router-dom';
import {
  Database,
  Layers,
  UploadCloud,
  Terminal,
  History,
  ArrowRight,
  HardDrive,
  FileSpreadsheet,
  BarChart3,
  RefreshCw,
  Zap,
  AlertCircle,
  Clock,
} from 'lucide-react';
import { useLakehouse } from '../context/LakehouseContext';
import { dashboardService, AppApiError } from '../services';
import {
  PageLoader,
  Loader,
  Card,
  CardHeader,
  CardContent,
  MetricCard,
} from '../components/common';
import type { DashboardOverviewData, DashboardTableSummaryData } from '../types';

function formatBytes(bytes: number): string {
  if (bytes === 0) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const idx = Math.min(
    Math.floor(Math.log(bytes) / Math.log(1024)),
    units.length - 1
  );
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 10 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

function formatNumber(num: number): string {
  return num.toLocaleString(undefined, { maximumFractionDigits: 2 });
}

export function OverviewPage() {
  const { tables, openHistoryModal, isInitialLoading, refreshTables } =
    useLakehouse();

  const [overview, setOverview] = useState<DashboardOverviewData | null>(null);
  const [overviewError, setOverviewError] = useState<string | null>(null);
  const [isRefreshingCache, setIsRefreshingCache] = useState(false);

  // Selected table breakdown state (completely dynamic, no hardcoded names)
  const [selectedTable, setSelectedTable] = useState<string>('');
  const [selectedGroupBy, setSelectedGroupBy] = useState<string>('');
  const [selectedMetric, setSelectedMetric] = useState<string>('');
  const [tableSummary, setTableSummary] =
    useState<DashboardTableSummaryData | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [summaryError, setSummaryError] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    try {
      const data = await dashboardService.getOverview();
      setOverviewError(null);
      setOverview(data);

      setSelectedTable((prev) => {
        if (prev && data.tables.some((t) => t.tableName === prev)) {
          return prev;
        }
        return data.tables[0]?.tableName ?? '';
      });
    } catch (err) {
      const msg =
        err instanceof AppApiError
          ? err.message
          : 'StarRocks analytics engine is currently unavailable';
      setOverviewError(msg);
      setOverview(null);
    }
  }, []);

  useEffect(() => {
    if (isInitialLoading) return;
    let cancelled = false;

    dashboardService
      .getOverview()
      .then((data) => {
        if (cancelled) return;
        setOverviewError(null);
        setOverview(data);
        setSelectedTable((prev) => {
          if (prev && data.tables.some((t) => t.tableName === prev)) {
            return prev;
          }
          return data.tables[0]?.tableName ?? '';
        });
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof AppApiError
            ? err.message
            : 'StarRocks analytics engine is currently unavailable';
        setOverviewError(msg);
        setOverview(null);
      });

    return () => {
      cancelled = true;
    };
  }, [isInitialLoading, tables.length]);

  const loadTableSummary = useCallback(
    async (tableName: string, groupBy?: string, metricColumn?: string) => {
      if (!tableName) {
        setTableSummary(null);
        return;
      }

      setIsLoadingSummary(true);
      setSummaryError(null);
      try {
        const data = await dashboardService.getTableSummary(tableName, {
          groupBy: groupBy || undefined,
          metricColumn: metricColumn || undefined,
          limit: 8,
        });
        setTableSummary(data);
        setSelectedGroupBy(data.selectedGroupBy ?? '');
        setSelectedMetric(data.selectedMetric ?? '');
      } catch (err) {
        const msg =
          err instanceof AppApiError
            ? err.message
            : 'Failed to load table breakdown';
        setSummaryError(msg);
        setTableSummary(null);
      } finally {
        setIsLoadingSummary(false);
      }
    },
    []
  );

  useEffect(() => {
    if (!selectedTable) return;
    let cancelled = false;

    dashboardService
      .getTableSummary(selectedTable, { limit: 8 })
      .then((data) => {
        if (cancelled) return;
        setSummaryError(null);
        setTableSummary(data);
        setSelectedGroupBy(data.selectedGroupBy ?? '');
        setSelectedMetric(data.selectedMetric ?? '');
      })
      .catch((err) => {
        if (cancelled) return;
        const msg =
          err instanceof AppApiError
            ? err.message
            : 'Failed to load table breakdown';
        setSummaryError(msg);
        setTableSummary(null);
      })
      .finally(() => {
        if (!cancelled) {
          setIsLoadingSummary(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [selectedTable]);

  const handleTableChange = (nextTable: string) => {
    setSelectedTable(nextTable);
    setSelectedGroupBy('');
    setSelectedMetric('');
    setIsLoadingSummary(Boolean(nextTable));
    if (!nextTable) {
      setTableSummary(null);
    }
  };

  const handleGroupByChange = (nextGroupBy: string) => {
    setSelectedGroupBy(nextGroupBy);
    loadTableSummary(selectedTable, nextGroupBy, selectedMetric || undefined);
  };

  const handleMetricChange = (nextMetric: string) => {
    setSelectedMetric(nextMetric);
    loadTableSummary(selectedTable, selectedGroupBy || undefined, nextMetric);
  };

  const handleRefreshAll = async () => {
    setIsRefreshingCache(true);
    try {
      await dashboardService.refreshCache().catch(() => {});
      await refreshTables();
      await loadOverview();
      if (selectedTable) {
        await loadTableSummary(
          selectedTable,
          selectedGroupBy || undefined,
          selectedMetric || undefined
        );
      }
    } finally {
      setIsRefreshingCache(false);
    }
  };

  const totalRows = overview?.summary.totalRows ?? tables.reduce((acc, t) => acc + t.totalRows, 0);
  const totalSnapshots =
    overview?.summary.totalSnapshots ??
    tables.reduce((acc, t) => acc + t.snapshotCount, 0);
  const totalTables = overview?.summary.tableCount ?? tables.length;

  const overviewTableMap = new Map(
    (overview?.tables ?? []).map((t) => [t.tableName, t])
  );

  if (isInitialLoading) {
    return (
      <PageLoader
        text="Loading Lakehouse Dashboard"
        subtext="Fetching StarRocks analytics, Iceberg catalog tables, and storage metrics..."
      />
    );
  }

  const maxBreakdownValue = tableSummary?.breakdown.reduce((max, item) => {
    const val =
      tableSummary.selectedMetric && item.metricSum !== null
        ? item.metricSum
        : item.count;
    return Math.max(max, val);
  }, 0) ?? 0;

  return (
    <div className="space-y-8 animate-in fade-in duration-200">
      {/* Top Welcome / Hero Banner */}
      <div className="bg-gradient-to-r from-sc-navy to-sc-navy-light text-white rounded-2xl p-6 sm:p-8 shadow-sm">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="max-w-2xl space-y-2">
            <div className="inline-flex items-center space-x-2 bg-sc-navy-dark/60 text-sc-green border border-sc-green/30 px-3 py-1 rounded-full text-xs font-semibold">
              <span className="w-2 h-2 rounded-full bg-sc-green animate-pulse" />
              <span>Standard Chartered Data Platform</span>
            </div>
            <h1 className="text-2xl sm:text-3xl font-bold tracking-tight text-white">
              Financial Analytics Lakehouse
            </h1>
            <p className="text-sm text-slate-300 leading-relaxed">
              Analyze datasets with StarRocks OLAP and run ad-hoc ANSI SQL in Trino over shared Apache Iceberg tables on MinIO.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={handleRefreshAll}
              disabled={isRefreshingCache}
              className="inline-flex items-center space-x-2 bg-white/10 hover:bg-white/20 disabled:opacity-50 text-white text-xs font-semibold px-4 py-2.5 rounded-xl border border-white/20 transition-colors cursor-pointer"
            >
              <RefreshCw
                className={`w-4 h-4 text-sc-green ${
                  isRefreshingCache ? 'animate-spin' : ''
                }`}
              />
              <span>{isRefreshingCache ? 'Refreshing...' : 'Refresh Cache'}</span>
            </button>
            <Link
              to="/ingest"
              className="inline-flex items-center space-x-2 bg-sc-green hover:bg-sc-green-hover text-white text-xs font-semibold px-4 py-2.5 rounded-xl shadow-xs transition-colors cursor-pointer"
            >
              <UploadCloud className="w-4 h-4" />
              <span>Ingest Parquet</span>
            </Link>
            <Link
              to="/query"
              className="inline-flex items-center space-x-2 bg-white/10 hover:bg-white/20 text-white text-xs font-semibold px-4 py-2.5 rounded-xl border border-white/20 transition-colors cursor-pointer"
            >
              <Terminal className="w-4 h-4 text-slate-300" />
              <span>Open SQL Studio</span>
            </Link>
          </div>
        </div>
      </div>

      {/* StarRocks Engine Notice (if temporarily unreachable) */}
      {overviewError && (
        <div className="flex items-center justify-between gap-3 bg-amber-50 border border-amber-200 text-amber-800 px-4 py-3 rounded-xl text-xs">
          <div className="flex items-center space-x-2">
            <AlertCircle className="w-4 h-4 shrink-0 text-amber-600" />
            <span>{overviewError}. Showing fallback catalog metadata.</span>
          </div>
          <button
            type="button"
            onClick={loadOverview}
            className="font-semibold underline hover:no-underline cursor-pointer shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {/* KPI Metrics Grid */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <MetricCard
          label="Active Iceberg Tables"
          value={totalTables}
          theme="blue"
          icon={Layers}
          subtext={`Namespace: ${overview?.namespace ?? 'banking'}`}
        />

        <MetricCard
          label="Total Ingested Rows"
          value={totalRows.toLocaleString()}
          theme="green"
          icon={Database}
          subtext={`${totalSnapshots} snapshot commit(s)`}
        />

        <MetricCard
          label="Parquet Storage"
          value={
            overview
              ? formatBytes(overview.summary.totalStorageBytes)
              : '—'
          }
          theme="amber"
          icon={HardDrive}
          subtext={
            overview
              ? `${overview.summary.totalFiles} Parquet data file(s)`
              : 'MinIO S3 Storage'
          }
        />

        <MetricCard
          label="StarRocks OLAP"
          value={overview ? `${overview.engine.latencyMs} ms` : 'Offline'}
          theme={overview ? 'purple' : 'navy'}
          icon={Zap}
          badge={
            overview ? (
              <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-sc-green-light text-sc-green">
                ONLINE
              </span>
            ) : null
          }
          subtext={
            overview
              ? `Catalog: ${overview.engine.catalog}`
              : 'Start StarRocks to enable analytics'
          }
        />
      </div>

      {/* StarRocks Dynamic Dataset Explorer (works for any table/columns) */}
      {overview && overview.tables.length > 0 && (
        <Card>
          <CardContent className="space-y-5">
            <CardHeader
              icon={BarChart3}
              title="Dataset Breakdown"
              subtitle="Live StarRocks OLAP summary automatically adapted to any ingested Iceberg table"
              action={
                <div className="flex flex-wrap items-center gap-2">
                  <select
                    aria-label="Select dataset table"
                    value={selectedTable}
                    onChange={(e) => handleTableChange(e.target.value)}
                    className="text-xs font-mono font-semibold bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-800 focus:outline-none focus:ring-2 focus:ring-sc-blue/30"
                  >
                    {overview.tables.map((t) => (
                      <option key={t.tableName} value={t.tableName}>
                        {t.tableName} ({t.rowCount.toLocaleString()} rows)
                      </option>
                    ))}
                  </select>

                  {tableSummary && tableSummary.availableGroupBy.length > 0 && (
                    <select
                      aria-label="Group by column"
                      value={selectedGroupBy}
                      onChange={(e) => handleGroupByChange(e.target.value)}
                      className="text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-sc-blue/30"
                    >
                      {tableSummary.availableGroupBy.map((col) => (
                        <option key={col} value={col}>
                          Group: {col}
                        </option>
                      ))}
                    </select>
                  )}

                  {tableSummary && tableSummary.availableMetrics.length > 0 && (
                    <select
                      aria-label="Metric column"
                      value={selectedMetric}
                      onChange={(e) => handleMetricChange(e.target.value)}
                      className="text-xs font-mono bg-slate-50 border border-slate-200 rounded-lg px-2.5 py-1.5 text-slate-700 focus:outline-none focus:ring-2 focus:ring-sc-blue/30"
                    >
                      {tableSummary.availableMetrics.map((col) => (
                        <option key={col} value={col}>
                          Metric: {col}
                        </option>
                      ))}
                    </select>
                  )}
                </div>
              }
            />

            {isLoadingSummary ? (
              <div className="py-10 flex justify-center">
                <Loader size="md" text="Running StarRocks aggregation..." />
              </div>
            ) : summaryError ? (
              <div className="text-xs text-rose-600 bg-rose-50 border border-rose-200 rounded-xl p-4">
                {summaryError}
              </div>
            ) : tableSummary ? (
              <div className="space-y-5">
                {/* Numeric Column Summary Strip */}
                {tableSummary.metricTotals && tableSummary.selectedMetric && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Sum ({tableSummary.selectedMetric})
                      </div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {formatNumber(tableSummary.metricTotals.sum)}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Average
                      </div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {formatNumber(tableSummary.metricTotals.avg)}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Minimum
                      </div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {formatNumber(tableSummary.metricTotals.min)}
                      </div>
                    </div>
                    <div className="bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5">
                      <div className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
                        Maximum
                      </div>
                      <div className="text-base font-bold font-mono text-slate-900 mt-0.5">
                        {formatNumber(tableSummary.metricTotals.max)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Distribution Bars */}
                {tableSummary.breakdown.length === 0 ? (
                  <p className="text-xs text-slate-500 italic py-4 text-center">
                    No categorical breakdown available for this table.
                  </p>
                ) : (
                  <div className="space-y-3">
                    <div className="flex items-center justify-between text-[11px] text-slate-500">
                      <span>
                        Top {tableSummary.breakdown.length} values by{' '}
                        <span className="font-mono font-semibold text-slate-700">
                          {tableSummary.selectedGroupBy}
                        </span>
                      </span>
                      <span className="font-mono text-slate-400">
                        StarRocks query: {tableSummary.durationMs} ms
                      </span>
                    </div>

                    <div className="space-y-2.5">
                      {tableSummary.breakdown.map((item) => {
                        const rawVal =
                          tableSummary.selectedMetric && item.metricSum !== null
                            ? item.metricSum
                            : item.count;
                        const barWidth =
                          maxBreakdownValue > 0
                            ? Math.max(4, Math.round((rawVal / maxBreakdownValue) * 100))
                            : 0;

                        return (
                          <div key={item.label} className="space-y-1">
                            <div className="flex items-center justify-between text-xs gap-3">
                              <span className="font-medium text-slate-800 truncate">
                                {item.label}
                              </span>
                              <div className="flex items-center space-x-3 font-mono text-[11px] shrink-0">
                                {tableSummary.selectedMetric &&
                                  item.metricSum !== null && (
                                    <span className="font-bold text-slate-900">
                                      {formatNumber(item.metricSum)}
                                    </span>
                                  )}
                                <span className="text-slate-500">
                                  {item.count.toLocaleString()} rows ({item.percentage}%)
                                </span>
                              </div>
                            </div>
                            <div className="w-full h-2 bg-slate-100 rounded-full overflow-hidden">
                              <div
                                className="h-full bg-gradient-to-r from-sc-blue to-sc-green rounded-full transition-all duration-300"
                                style={{ width: `${barWidth}%` }}
                              />
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            ) : null}
          </CardContent>
        </Card>
      )}

      {/* Tables Section */}
      <Card className="p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-bold text-slate-900 tracking-tight">
              Active Tables in Iceberg Catalog
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Tables created dynamically from Parquet uploads with schema validation and snapshot versioning
            </p>
          </div>
          <Link
            to="/ingest"
            className="inline-flex items-center space-x-1.5 text-xs text-sc-blue hover:text-sc-blue-hover font-semibold transition-colors"
          >
            <span>Ingest new dataset</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </Link>
        </div>

        {tables.length === 0 ? (
          <div className="text-center py-12 border-2 border-dashed border-slate-200 rounded-xl bg-slate-50/50">
            <FileSpreadsheet className="w-10 h-10 text-slate-400 mx-auto mb-3" />
            <h3 className="text-sm font-semibold text-slate-700">
              No tables created yet
            </h3>
            <p className="text-xs text-slate-500 mt-1 max-w-sm mx-auto">
              Upload your first Parquet file or use our 1-click test scenarios to populate the lakehouse.
            </p>
            <Link
              to="/ingest"
              className="mt-4 inline-flex items-center space-x-2 bg-sc-green text-white text-xs font-semibold px-4 py-2 rounded-lg hover:bg-sc-green-hover transition-colors cursor-pointer"
            >
              <span>Go to Ingestion Portal</span>
            </Link>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {tables.map((table) => {
              const srMeta = overviewTableMap.get(table.tableName);
              return (
                <div
                  key={table.identifier}
                  className="border border-slate-200/90 hover:border-slate-300 rounded-xl p-5 bg-white shadow-xs hover:shadow-sm transition-all space-y-4 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-center justify-between gap-3">
                      <div className="flex items-center space-x-3 min-w-0 flex-1">
                        <div className="w-9 h-9 rounded-xl bg-sc-navy text-sc-green flex items-center justify-center font-bold text-xs shrink-0 shadow-xs font-mono">
                          {table.tableName.slice(0, 2).toUpperCase()}
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3
                            className="text-sm font-bold text-slate-900 font-mono truncate"
                            title={table.identifier}
                          >
                            {table.identifier}
                          </h3>
                          <p className="text-[11px] text-slate-500 truncate mt-0.5">
                            {table.columns.length} columns
                            {srMeta
                              ? ` • ${formatBytes(srMeta.storageBytes)} (${srMeta.fileCount} file${srMeta.fileCount === 1 ? '' : 's'})`
                              : ' • Apache Iceberg'}
                          </p>
                        </div>
                      </div>
                      <span className="text-xs font-mono font-bold text-sc-green bg-sc-green-light px-2.5 py-1 rounded-full border border-sc-green/20 shrink-0">
                        {table.totalRows.toLocaleString()} rows
                      </span>
                    </div>

                    <div className="bg-slate-50/90 rounded-xl p-3 text-xs space-y-2 border border-slate-200/70 font-mono mt-3.5">
                      <div className="flex items-center justify-between text-slate-500 gap-2">
                        <span className="shrink-0 text-[11px]">
                          Snapshot Commits:
                        </span>
                        <span className="text-slate-800 font-bold shrink-0 bg-white px-2 py-0.5 rounded border border-slate-200">
                          {table.snapshotCount} versions
                        </span>
                      </div>
                      <div className="flex items-center justify-between text-slate-500 gap-2">
                        <span className="shrink-0 text-[11px]">
                          Head Snapshot ID:
                        </span>
                        <span
                          className="text-slate-700 truncate max-w-[170px] text-right text-[11px] select-all"
                          title={table.currentSnapshotId || ''}
                        >
                          {table.currentSnapshotId || '—'}
                        </span>
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center justify-between gap-2 pt-2.5 border-t border-slate-100 text-xs">
                    <button
                      onClick={() => openHistoryModal(table.tableName)}
                      className="inline-flex items-center space-x-1.5 px-3 py-1.5 rounded-lg bg-slate-50 hover:bg-slate-100 text-slate-700 font-semibold border border-slate-200 transition-colors text-xs shrink-0 cursor-pointer"
                      title={`View ${table.snapshotCount} snapshot versions`}
                    >
                      <History className="w-3.5 h-3.5 text-slate-500" />
                      <span>Lineage ({table.snapshotCount})</span>
                    </button>

                    <Link
                      to={`/query?table=${table.tableName}`}
                      className="inline-flex items-center space-x-1 px-3 py-1.5 rounded-lg bg-sc-blue-light hover:bg-sc-blue/15 text-sc-blue font-semibold transition-colors text-xs shrink-0 cursor-pointer"
                    >
                      <span>Query in Studio</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </Card>

      {/* Recent Snapshot Activity (across all tables) */}
      {overview && overview.recentActivity.length > 0 && (
        <Card>
          <CardContent className="space-y-4">
            <CardHeader
              icon={Clock}
              iconBg="bg-slate-100"
              iconColor="text-sc-navy"
              title="Recent Snapshot Activity"
              subtitle="Latest Iceberg metadata commits across all tables in namespace"
            />
            <div className="divide-y divide-slate-100">
              {overview.recentActivity.map((act) => (
                <div
                  key={`${act.tableName}-${act.snapshotId}`}
                  className="py-2.5 flex items-center justify-between gap-4 text-xs"
                >
                  <div className="flex items-center space-x-3 min-w-0">
                    <span className="px-2 py-0.5 rounded bg-sc-green-light text-sc-green font-mono font-bold text-[10px] shrink-0">
                      {act.operation}
                    </span>
                    <span className="font-mono font-semibold text-slate-800 truncate">
                      {act.tableName}
                    </span>
                    <span className="text-slate-400 font-mono text-[11px] hidden sm:inline truncate">
                      #{act.snapshotId}
                    </span>
                  </div>
                  <span className="text-slate-500 font-mono text-[11px] shrink-0">
                    {new Date(act.committedAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
