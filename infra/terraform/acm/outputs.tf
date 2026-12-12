# Copied into helm/checkout-lab/values.yaml (ingress).
output "certificate_arn" {
  value = aws_acm_certificate.app.arn
}

output "hostname" {
  value = var.app_hostname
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
