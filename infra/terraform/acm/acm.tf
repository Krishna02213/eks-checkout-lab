# Public domain of the site (DNS is in Cloudflare).
variable "app_hostname" {
  type        = string
  default     = "krishnasenportfolio.win"
  description = "Public hostname. DNS is currently managed outside Route 53."
}

# Free HTTPS certificate from ACM for the domain, used by the ALB.
resource "aws_acm_certificate" "app" {
  domain_name = var.app_hostname
  # Prove domain ownership with DNS records (added in Cloudflare; see certificate_dns_records output).
  validation_method = "DNS"
  # When replacing, create the new certificate before deleting the old one.
  lifecycle { create_before_destroy = true }
}
