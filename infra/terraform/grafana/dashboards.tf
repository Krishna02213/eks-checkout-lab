# Folder holding everything for this project in Grafana.
resource "grafana_folder" "checkout_lab" {
  title = "Checkout Lab"
}

# The two dashboards, from the JSON files in the repo (single source of truth).
resource "grafana_dashboard" "infra" {
  folder      = grafana_folder.checkout_lab.uid
  config_json = file("${path.module}/../../../helm/monitoring/dashboards/infra.json")
  overwrite   = true
}

resource "grafana_dashboard" "application" {
  folder      = grafana_folder.checkout_lab.uid
  config_json = file("${path.module}/../../../helm/monitoring/dashboards/application.json")
  overwrite   = true
}
