# Read-only outputs of other stacks: eks (cluster + OIDC provider), ecr (repository), sns (KMS key), rds (password secret).
data "terraform_remote_state" "eks" {
  backend = "local"
  config  = { path = "${path.module}/../eks/terraform.tfstate" }
}

data "terraform_remote_state" "ecr" {
  backend = "local"
  config  = { path = "${path.module}/../ecr/terraform.tfstate" }
}

data "terraform_remote_state" "sns" {
  backend = "local"
  config  = { path = "${path.module}/../sns/terraform.tfstate" }
}

data "terraform_remote_state" "rds" {
  backend = "local"
  config  = { path = "${path.module}/../rds/terraform.tfstate" }
}

locals {
  eks = data.terraform_remote_state.eks.outputs
}
