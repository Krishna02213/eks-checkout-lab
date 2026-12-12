# Route tables decide where traffic from a subnet goes. Private ones have no internet route (local VPC traffic only).
resource "aws_route_table" "private_b" {
  vpc_id = aws_vpc.main.id
  tags = {
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "Name" : "eksctl-checkout-lab-cluster/PrivateRouteTableAPSOUTH1B",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab"
  }
}

# Attach a route table to a subnet.
resource "aws_route_table_association" "private_b" {
  subnet_id      = aws_subnet.private_b.id
  route_table_id = aws_route_table.private_b.id
}

resource "aws_route_table" "private_a" {
  vpc_id = aws_vpc.main.id
  tags = {
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-cluster/PrivateRouteTableAPSOUTH1A"
  }
}

resource "aws_route_table_association" "private_a" {
  subnet_id      = aws_subnet.private_a.id
  route_table_id = aws_route_table.private_a.id
}

resource "aws_route_table" "private_c" {
  vpc_id = aws_vpc.main.id
  tags = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-cluster/PrivateRouteTableAPSOUTH1C",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false"
  }
}

resource "aws_route_table_association" "private_c" {
  subnet_id      = aws_subnet.private_c.id
  route_table_id = aws_route_table.private_c.id
}

# One shared public route table; its internet route is in gateway.tf.
resource "aws_route_table" "public" {
  vpc_id = aws_vpc.main.id
  tags = {
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "Name" : "eksctl-checkout-lab-cluster/PublicRouteTable",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false"
  }
}

# Attach the public route table to all 3 public subnets.
resource "aws_route_table_association" "public_a" {
  subnet_id      = aws_subnet.public_a.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "public_b" {
  subnet_id      = aws_subnet.public_b.id
  route_table_id = aws_route_table.public.id
}

resource "aws_route_table_association" "public_c" {
  subnet_id      = aws_subnet.public_c.id
  route_table_id = aws_route_table.public.id
}
