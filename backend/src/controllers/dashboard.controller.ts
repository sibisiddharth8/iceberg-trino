import type { RequestHandler } from "express";
import { asyncHandler } from "../utils/asyncHandler.js";
import { apiResponse } from "../utils/apiResponse.js";
import {
  getDashboardOverview,
  getTableSummary,
  refreshDashboardCache,
} from "../services/dashboard.service.js";
import type {
  OverviewQueryInput,
  RefreshDashboardBodyInput,
  TableSummaryParamsInput,
  TableSummaryQueryInput,
} from "../validators/dashboard.validator.js";

export const getDashboardOverviewController: RequestHandler = asyncHandler(
  async (_req, res) => {
    const { namespace } = res.locals.validatedQuery as OverviewQueryInput;
    const overview = await getDashboardOverview(namespace);

    res
      .status(200)
      .json(apiResponse(overview, "Dashboard overview retrieved via StarRocks"));
  }
);

export const getDashboardTableSummaryController: RequestHandler = asyncHandler(
  async (_req, res) => {
    const { tableName } = res.locals.validatedParams as TableSummaryParamsInput;
    const { namespace, groupBy, metricColumn, limit } =
      res.locals.validatedQuery as TableSummaryQueryInput;

    const summary = await getTableSummary({
      tableName,
      namespace,
      groupBy,
      metricColumn,
      limit,
    });

    res
      .status(200)
      .json(
        apiResponse(summary, `Summary for '${tableName}' retrieved via StarRocks`)
      );
  }
);

export const refreshDashboardCacheController: RequestHandler = asyncHandler(
  async (_req, res) => {
    const { namespace, tableName } =
      res.locals.validatedBody as RefreshDashboardBodyInput;

    const result = await refreshDashboardCache({ namespace, tableName });

    res
      .status(200)
      .json(
        apiResponse(
          result,
          result.refreshedTables.length > 0
            ? `Refreshed ${result.refreshedTables.length} table(s) in StarRocks`
            : "No tables found to refresh"
        )
      );
  }
);
