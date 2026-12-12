# Internet gateway: the VPC's door to the internet.
resource "aws_internet_gateway" "main" {
  vpc_id = aws_vpc.main.id

  # Labels. The eksctl tags record that eksctl originally created this; kept as-is so Terraform sees no change.
  tags = {
    Name                                          = "eksctl-checkout-lab-cluster/InternetGateway"
    "alpha.eksctl.io/cluster-name"                = "checkout-lab"
    "alpha.eksctl.io/cluster-oidc-enabled"        = "false"
    "alpha.eksctl.io/eksctl-version"              = "0.232.0"
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" = "checkout-lab"
  }
}

# Route in the public route table: send all internet-bound traffic (0.0.0.0/0) to the gateway.
resource "aws_route" "public_internet" {
  route_table_id         = aws_route_table.public.id
  destination_cidr_block = "0.0.0.0/0"
  gateway_id             = aws_internet_gateway.main.id
}

# Import blocks: adopt the existing gateway and route into Terraform state instead of creating new ones.
import {
  to = aws_internet_gateway.main
  id = "igw-064063b21afd93bd5"
}

import {
  to = aws_route.public_internet
  id = "rtb-0b282874ae2a84bdf_0.0.0.0/0"
}
