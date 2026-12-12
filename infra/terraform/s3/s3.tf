# Look up the current AWS account ID and region (used in the bucket name).
data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

locals {
  lab_name = "checkout-lab"
}

# S3 bucket for order documents. Name includes account and region so it is globally unique.
resource "aws_s3_bucket" "documents" {
  bucket = "${local.lab_name}-orders-${data.aws_caller_identity.current.account_id}-${data.aws_region.current.region}"
  # Allow deleting the bucket even if it still has files (lab cleanup).
  force_destroy = true
  tags          = { Purpose = "learning-lab" }
}

# Block every kind of public access.
resource "aws_s3_bucket_public_access_block" "documents" {
  bucket                  = aws_s3_bucket.documents.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

# Bucket owner owns all objects; ACLs are disabled.
resource "aws_s3_bucket_ownership_controls" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

# Encrypt every object at rest (AES-256).
resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

# Keep old versions of overwritten or deleted files.
resource "aws_s3_bucket_versioning" "documents" {
  bucket = aws_s3_bucket.documents.id
  versioning_configuration { status = "Enabled" }
}

# Bucket policy: refuse any request not sent over HTTPS.
resource "aws_s3_bucket_policy" "documents" {
  bucket = aws_s3_bucket.documents.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [{
      Sid       = "DenyUnencryptedTransport"
      Effect    = "Deny"
      Principal = "*"
      Action    = "s3:*"
      Resource  = [aws_s3_bucket.documents.arn, "${aws_s3_bucket.documents.arn}/*"]
      Condition = { Bool = { "aws:SecureTransport" = "false" } }
    }]
  })
}
