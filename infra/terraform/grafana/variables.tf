variable "grafana_url" {
  description = "Grafana Cloud stack URL."
  type        = string
  default     = "https://regalrug2358.grafana.net"
}

variable "grafana_token" {
  description = "Grafana service account token (role Editor). Put it in local.auto.tfvars (git-ignored)."
  type        = string
  sensitive   = true
}

variable "slack_webhook_url" {
  description = "Slack incoming-webhook URL of the payments channel. Put it in local.auto.tfvars (git-ignored)."
  type        = string
  sensitive   = true
}
