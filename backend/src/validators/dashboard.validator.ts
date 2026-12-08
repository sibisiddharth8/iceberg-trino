import { z } from "zod";
import { config } from "../config/env.js";
import { SAFE_IDENTIFIER_REGEX } from "../db/starrocks.js";

const identifierSchema = z
  .string()
  .trim()
  .min(1, "Must not be empty")
  .max(64, "Must be at most 64 characters")
  .regex(
    SAFE_IDENTIFIER_REGEX,
    "Must start with a letter or underscore and contain only letters, numbers, or underscores"
  );

export const overviewQuerySchema = z.object({
  namespace: identifierSchema.optional().default(config.starrocks.defaultNamespace),
});

export const tableSummaryParamsSchema = z.object({
  tableName: identifierSchema,
});

export const tableSummaryQuerySchema = z.object({
  namespace: identifierSchema.optional().default(config.starrocks.defaultNamespace),
  groupBy: identifierSchema.optional(),
  metricColumn: identifierSchema.optional(),
  limit: z.coerce
    .number()
    .int("Limit must be an integer")
    .min(1, "Limit must be at least 1")
    .max(50, "Limit must be at most 50")
    .optional()
    .default(8),
});

export const refreshDashboardBodySchema = z.object({
  namespace: identifierSchema.optional().default(config.starrocks.defaultNamespace),
  tableName: identifierSchema.optional(),
});

export type OverviewQueryInput = z.infer<typeof overviewQuerySchema>;
export type TableSummaryParamsInput = z.infer<typeof tableSummaryParamsSchema>;
export type TableSummaryQueryInput = z.infer<typeof tableSummaryQuerySchema>;
export type RefreshDashboardBodyInput = z.infer<typeof refreshDashboardBodySchema>;
