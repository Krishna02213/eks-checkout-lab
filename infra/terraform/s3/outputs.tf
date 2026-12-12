# Copied into helm/checkout-lab/values.yaml (aws.documentsBucket).
output "documents_bucket" {
  value = aws_s3_bucket.documents.id
}

output "documents_bucket_arn" {
  value = aws_s3_bucket.documents.arn
}
