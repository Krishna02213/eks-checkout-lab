# Stack "grafana": Grafana Cloud alerting (and the two dashboards) as code.
# Its own Terraform state (infra/terraform/grafana/terraform.tfstate, git-ignored).
terraform {
  required_version = ">= 1.5.0"

  backend "local" {
    path = "terraform.tfstate"
  }

  required_providers {
    # Official Grafana provider: manages folders, dashboards, alert rules, contact points.
    grafana = {
      source  = "grafana/grafana"
      version = "~> 4.0"
    }
  }
}

# The Grafana Cloud stack "regalrug2358". The token is a Grafana service account token
# (role Editor), kept in the git-ignored local.auto.tfvars, never in the repo.
provider "grafana" {
  url  = var.grafana_url
  auth = var.grafana_token
}
