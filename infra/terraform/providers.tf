# Terraform settings: minimum CLI version and the plugins (providers) it needs.
terraform {
  # Needs Terraform 1.5 or newer (for import blocks).
  required_version = ">= 1.5.0"

  required_providers {
    # Official AWS provider, any 6.x version.
    aws = {
      source  = "hashicorp/aws"
      version = "~> 6.0"
    }
  }
}

# Configure the AWS provider: all resources go to Mumbai (ap-south-1). Credentials come from your aws login session.
provider "aws" {
  region = "ap-south-1"
}
