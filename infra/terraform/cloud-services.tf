# Look up the current AWS account ID and region (used in names).
data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

# Inputs. Email that receives the SNS 'Order paid' messages; set in an ignored .tfvars file.
variable "notification_email" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Email that must confirm the SNS subscription; keep it in an ignored tfvars file."
}

# Public domain of the site (DNS is in Cloudflare).
variable "app_hostname" {
  type        = string
  default     = "krishnasenportfolio.win"
  description = "Public hostname. DNS is currently managed outside Route 53."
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

# SQS queue: Order puts order.paid events here; the worker reads them.
resource "aws_sqs_queue" "orders" {
  name = "${local.lab_name}-orders"
  # A message being processed is hidden from other readers for 60s.
  visibility_timeout_seconds = 60
  # Long polling: wait up to 20s for messages (fewer empty calls).
  receive_wait_time_seconds = 20
  # Keep unread messages for 1 day; encrypt them.
  message_retention_seconds = 86400
  sqs_managed_sse_enabled   = true
}

# KMS encryption key for the SNS topic; rotated automatically.
resource "aws_kms_key" "notifications" {
  description             = "Encrypt checkout lab SNS notifications"
  enable_key_rotation     = true
  deletion_window_in_days = 7
}

# SNS topic: the worker publishes 'Order paid' here; SNS emails the subscribers.
resource "aws_sns_topic" "orders" {
  name              = "${local.lab_name}-orders"
  kms_master_key_id = aws_kms_key.notifications.arn
}

# Email subscription, created only if notification_email is set. AWS sends a confirmation link first.
resource "aws_sns_topic_subscription" "email" {
  for_each  = nonsensitive(var.notification_email != "") ? toset(["demo"]) : toset([])
  topic_arn = aws_sns_topic.orders.arn
  protocol  = "email"
  endpoint  = var.notification_email
}

# Free HTTPS certificate from ACM for the domain, used by the ALB.
resource "aws_acm_certificate" "app" {
  domain_name = var.app_hostname
  # Prove domain ownership with DNS records (added in Cloudflare; see certificate_dns_records output).
  validation_method = "DNS"
  # When replacing, create the new certificate before deleting the old one.
  lifecycle { create_before_destroy = true }
}
