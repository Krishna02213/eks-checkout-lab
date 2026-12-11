data "aws_caller_identity" "current" {}
data "aws_region" "current" {}

variable "notification_email" {
  type        = string
  default     = ""
  sensitive   = true
  description = "Email that must confirm the SNS subscription; keep it in an ignored tfvars file."
}

variable "app_hostname" {
  type        = string
  default     = "krishnasenportfolio.win"
  description = "Public hostname. DNS is currently managed outside Route 53."
}

resource "aws_s3_bucket" "documents" {
  bucket        = "${local.lab_name}-orders-${data.aws_caller_identity.current.account_id}-${data.aws_region.current.region}"
  force_destroy = true
  tags          = { Purpose = "learning-lab" }
}

resource "aws_s3_bucket_public_access_block" "documents" {
  bucket                  = aws_s3_bucket.documents.id
  block_public_acls       = true
  block_public_policy     = true
  ignore_public_acls      = true
  restrict_public_buckets = true
}

resource "aws_s3_bucket_ownership_controls" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule { object_ownership = "BucketOwnerEnforced" }
}

resource "aws_s3_bucket_server_side_encryption_configuration" "documents" {
  bucket = aws_s3_bucket.documents.id
  rule {
    apply_server_side_encryption_by_default { sse_algorithm = "AES256" }
  }
}

resource "aws_s3_bucket_versioning" "documents" {
  bucket = aws_s3_bucket.documents.id
  versioning_configuration { status = "Enabled" }
}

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

resource "aws_sqs_queue" "orders" {
  name                       = "${local.lab_name}-orders"
  visibility_timeout_seconds = 60
  receive_wait_time_seconds  = 20
  message_retention_seconds  = 86400
  sqs_managed_sse_enabled    = true
}

resource "aws_kms_key" "notifications" {
  description             = "Encrypt checkout lab SNS notifications"
  enable_key_rotation     = true
  deletion_window_in_days = 7
}

resource "aws_sns_topic" "orders" {
  name              = "${local.lab_name}-orders"
  kms_master_key_id = aws_kms_key.notifications.arn
}

resource "aws_sns_topic_subscription" "email" {
  for_each  = nonsensitive(var.notification_email != "") ? toset(["demo"]) : toset([])
  topic_arn = aws_sns_topic.orders.arn
  protocol  = "email"
  endpoint  = var.notification_email
}

resource "aws_acm_certificate" "app" {
  domain_name       = var.app_hostname
  validation_method = "DNS"
  lifecycle { create_before_destroy = true }
}
