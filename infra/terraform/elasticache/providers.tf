# Stack "elasticache": its own Terraform state (infra/terraform/elasticache/terraform.tfstate).
# Run plan/apply from this folder only; other stacks are read through their outputs, never changed.
terraform {
  # Needs Terraform 1.5 or newer (for import blocks).
  required_version = ">= 1.5.0"

  # Local state file in this folder (git-ignored). Each stack has its own, so a mistake here cannot touch another stack.
  backend "local" {
    path = "terraform.tfstate"
  }

  required_providers {
    # Official AWS provider, any 6.x version.
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

# All resources go to Mumbai (ap-south-1). Credentials come from your aws login session.
provider "aws" {
  region = "ap-south-1"
}
