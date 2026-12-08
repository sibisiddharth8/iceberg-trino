import apiClient from './apiClient';
import type {
  ApiResponseEnvelope,
  DashboardOverviewData,
  DashboardTableSummaryData,
} from '../types';

export interface TableSummaryParams {
  namespace?: string;
  groupBy?: string;
  metricColumn?: string;
  limit?: number;
}

export const dashboardService = {
  async getOverview(namespace?: string): Promise<DashboardOverviewData> {
    const response = await apiClient.get<ApiResponseEnvelope<DashboardOverviewData>>(
      '/dashboard/overview',
      {
        params: namespace ? { namespace } : undefined,
      }
    );
    return response.data.data;
  },

  async getTableSummary(
    tableName: string,
    params?: TableSummaryParams
  ): Promise<DashboardTableSummaryData> {
    const response = await apiClient.get<
      ApiResponseEnvelope<DashboardTableSummaryData>
    >(`/dashboard/tables/${encodeURIComponent(tableName)}/summary`, {
      params,
    });
    return response.data.data;
  },

  async refreshCache(payload?: {
    namespace?: string;
    tableName?: string;
  }): Promise<{ refreshedTables: string[]; namespace: string }> {
    const response = await apiClient.post<
      ApiResponseEnvelope<{ refreshedTables: string[]; namespace: string }>
    >('/dashboard/refresh', payload ?? {});
    return response.data.data;
  },
};

export default dashboardService;
