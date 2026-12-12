# Read-only outputs of the network stack (private subnets) and the eks stack (cluster security group).
data "terraform_remote_state" "network" {
  backend = "local"
  config  = { path = "${path.module}/../network/terraform.tfstate" }
}

data "terraform_remote_state" "eks" {
  backend = "local"
  config  = { path = "${path.module}/../eks/terraform.tfstate" }
}

locals {
  lab_name                  = "checkout-lab"
  vpc_id                    = data.terraform_remote_state.network.outputs.vpc_id
  private_subnets           = data.terraform_remote_state.network.outputs.private_subnet_ids
  cluster_security_group_id = data.terraform_remote_state.eks.outputs.cluster_security_group_id
}
