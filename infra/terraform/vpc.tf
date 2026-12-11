# VPC = the private network that contains everything (cluster, database, cache).
resource "aws_vpc" "main" {
  # IP range of the whole network: 192.168.0.0 - 192.168.255.255.
  cidr_block = "192.168.0.0/16"
  # Shared hardware (dedicated costs more).
  instance_tenancy = "default"
  # Let resources resolve DNS names and get DNS hostnames (EKS needs this).
  enable_dns_support   = true
  enable_dns_hostnames = true
  # No extra IP-usage metrics.
  enable_network_address_usage_metrics = false

  # Labels. The eksctl tags record that eksctl originally created this; kept as-is so Terraform sees no change.
  tags = {
    Name                                          = "eksctl-checkout-lab-cluster/VPC"
    "alpha.eksctl.io/cluster-name"                = "checkout-lab"
    "alpha.eksctl.io/cluster-oidc-enabled"        = "false"
    "alpha.eksctl.io/eksctl-version"              = "0.232.0"
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" = "checkout-lab"
  }
}
