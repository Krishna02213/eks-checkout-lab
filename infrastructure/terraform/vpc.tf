resource "aws_vpc" "main" {
  cidr_block                           = "192.168.0.0/16"
  instance_tenancy                      = "default"
  enable_dns_support                   = true
  enable_dns_hostnames                 = true
  enable_network_address_usage_metrics = false

  tags = {
    Name                                         = "eksctl-checkout-lab-cluster/VPC"
    "alpha.eksctl.io/cluster-name"                = "checkout-lab"
    "alpha.eksctl.io/cluster-oidc-enabled"        = "false"
    "alpha.eksctl.io/eksctl-version"              = "0.232.0"
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" = "checkout-lab"
  }
}
