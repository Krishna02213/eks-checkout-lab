# Read-only outputs of the network stack (VPC and subnet IDs).
data "terraform_remote_state" "network" {
  backend = "local"
  config  = { path = "${path.module}/../network/terraform.tfstate" }
}

locals {
  network = data.terraform_remote_state.network.outputs
}
