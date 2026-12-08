-- StarRocks External Apache Iceberg Catalog Configuration
-- Connects StarRocks directly to the shared Iceberg REST Catalog & MinIO S3 storage

CREATE EXTERNAL CATALOG IF NOT EXISTS iceberg_catalog
COMMENT "Shared Apache Iceberg REST Catalog backed by MinIO"
PROPERTIES (
    "type" = "iceberg",
    "iceberg.catalog.type" = "rest",
    "iceberg.catalog.uri" = "http://iceberg-rest:8181",
    "iceberg.catalog.warehouse" = "s3://finance-lake/warehouse/",
    "aws.s3.access_key" = "minioadmin",
    "aws.s3.secret_key" = "minioadmin123",
    "aws.s3.endpoint" = "http://minio:9000",
    "aws.s3.region" = "us-east-1",
    "aws.s3.enable_path_style_access" = "true"
);
