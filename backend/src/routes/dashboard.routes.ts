import { Router } from "express";
import {
  getDashboardOverviewController,
  getDashboardTableSummaryController,
  refreshDashboardCacheController,
} from "../controllers/dashboard.controller.js";
import {
  validateBody,
  validateParams,
  validateQuery,
} from "../middlewares/validate.middleware.js";
import {
  overviewQuerySchema,
  refreshDashboardBodySchema,
  tableSummaryParamsSchema,
  tableSummaryQuerySchema,
} from "../validators/dashboard.validator.js";

const router = Router();

router.get(
  "/overview",
  validateQuery(overviewQuerySchema),
  getDashboardOverviewController
);

router.get(
  "/tables/:tableName/summary",
  validateParams(tableSummaryParamsSchema),
  validateQuery(tableSummaryQuerySchema),
  getDashboardTableSummaryController
);

router.post(
  "/refresh",
  validateBody(refreshDashboardBodySchema),
  refreshDashboardCacheController
);

export default router;
