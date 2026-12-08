import mysql from "mysql2/promise";
import { config } from "../config/env.js";
import { AppError } from "../errors/AppError.js";

export const SAFE_IDENTIFIER_REGEX = /^[a-zA-Z_][a-zA-Z0-9_]{0,63}$/;

export function assertSafeIdentifier(
  value: string,
  label = "identifier"
): string {
  const trimmed = value.trim();
  if (!SAFE_IDENTIFIER_REGEX.test(trimmed)) {
    throw new AppError(
      400,
      `Invalid ${label} '${value}'. Must start with a letter or underscore and contain only letters, numbers, or underscores (max 64 chars).`,
      "INVALID_IDENTIFIER"
    );
  }
  return trimmed;
}

export function quoteIdentifier(identifier: string, label = "identifier"): string {
  const safe = assertSafeIdentifier(identifier, label);
  return `\`${safe}\``;
}

export const starrocksPool = mysql.createPool({
  host: config.starrocks.host,
  port: config.starrocks.port,
  user: config.starrocks.user,
  password: config.starrocks.password,
  waitForConnections: true,
  connectionLimit: 10,
  queueLimit: 0,
  connectTimeout: 5000,
});

export async function queryStarRocks<T = Record<string, unknown>>(
  sql: string,
  params: unknown[] = []
): Promise<T[]> {
  try {
    const [rows] = await starrocksPool.query(sql, params);
    return rows as T[];
  } catch (error: unknown) {
    const err = error as { code?: string; message?: string; errno?: number };
    if (
      err.code === "ECONNREFUSED" ||
      err.code === "ETIMEDOUT" ||
      err.code === "ENOTFOUND"
    ) {
      throw new AppError(
        503,
        `StarRocks engine is unreachable at ${config.starrocks.host}:${config.starrocks.port}`,
        "STARROCKS_UNAVAILABLE"
      );
    }
    throw new AppError(
      500,
      err.message || "StarRocks query execution failed",
      "STARROCKS_QUERY_ERROR"
    );
  }
}

let catalogInitPromise: Promise<void> | null = null;

export async function ensureIcebergCatalog(): Promise<void> {
  if (catalogInitPromise) {
    return catalogInitPromise;
  }

  catalogInitPromise = (async () => {
    const catalogName = assertSafeIdentifier(
      config.starrocks.catalog,
      "catalog"
    );
    const existing = await queryStarRocks<{ Catalog: string }>(
      "SHOW CATALOGS LIKE ?",
      [catalogName]
    );

    if (existing.length > 0) {
      return;
    }

    const sql = `
      CREATE EXTERNAL CATALOG IF NOT EXISTS ${quoteIdentifier(catalogName)}
      COMMENT "Shared Apache Iceberg REST Catalog backed by MinIO"
      PROPERTIES (
        "type" = "iceberg",
        "iceberg.catalog.type" = "rest",
        "iceberg.catalog.uri" = ?,
        "iceberg.catalog.warehouse" = ?,
        "aws.s3.access_key" = ?,
        "aws.s3.secret_key" = ?,
        "aws.s3.endpoint" = ?,
        "aws.s3.region" = ?,
        "aws.s3.enable_path_style_access" = "true"
      )
    `;

    await queryStarRocks(sql, [
      config.starrocks.internalRestUri,
      config.iceberg.warehouse,
      config.minio.accessKeyId,
      config.minio.secretAccessKey,
      config.starrocks.internalMinioEndpoint,
      config.minio.region,
    ]);
  })().catch((err) => {
    catalogInitPromise = null;
    throw err;
  });

  return catalogInitPromise;
}
