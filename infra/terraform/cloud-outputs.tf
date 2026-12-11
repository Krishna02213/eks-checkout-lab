# Everything the deploy needs, read by scripts/configure-eks.js with: terraform output -json lab_config
output "lab_config" {
  description = "Non-secret deployment settings. Database password stays in Secrets Manager."
  value = {
    region        = data.aws_region.current.region
    namespace     = "checkout-lab"
    database_host = aws_db_instance.app.address
    database_port = aws_db_instance.app.port
    database_name = aws_db_instance.app.db_name
    database_user = aws_db_instance.app.username
    # Secrets Manager ARN of the RDS password (the ARN, not the password).
    database_secret = aws_db_instance.app.master_user_secret[0].secret_arn
    # rediss:// = Redis over TLS.
    redis_url        = "rediss://${aws_elasticache_replication_group.cart.primary_endpoint_address}:6379"
    documents_bucket = aws_s3_bucket.documents.id
    queue_url        = aws_sqs_queue.orders.url
    queue_arn        = aws_sqs_queue.orders.arn
    topic_arn        = aws_sns_topic.orders.arn
    sns_kms_key_arn  = aws_kms_key.notifications.arn
    certificate_arn  = aws_acm_certificate.app.arn
    hostname         = var.app_hostname
  }
}

# DNS records you must add in Cloudflare so ACM can issue the certificate.
output "certificate_dns_records" {
  description = "Create these validation records in Cloudflare as DNS-only records."
  value = [for record in aws_acm_certificate.app.domain_validation_options : {
    name  = record.resource_record_name
    type  = record.resource_record_type
    value = record.resource_record_value
  }]
}
