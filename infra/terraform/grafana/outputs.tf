output "dashboard_urls" {
  value = {
    infra       = grafana_dashboard.infra.url
    application = grafana_dashboard.application.url
  }
}
