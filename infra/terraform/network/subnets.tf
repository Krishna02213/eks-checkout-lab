
# Subnets split the VPC into 6 blocks: public + private in each of 3 zones (1a, 1b, 1c).
# Public subnet in zone 1b. Instances here get a public IP and reach the internet directly.
resource "aws_subnet" "public_b" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.32.0/19"
  availability_zone       = "ap-south-1b"
  map_public_ip_on_launch = true
  tags = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1B",
    # Tells the Load Balancer Controller it may put internet-facing ALBs in this subnet.
    "kubernetes.io/role/elb" : "1"
  }
}

# Public subnet in zone 1c.
resource "aws_subnet" "public_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.0.0/19"
  availability_zone       = "ap-south-1c"
  map_public_ip_on_launch = true
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1C",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "kubernetes.io/role/elb" : "1",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab"
  }
}

# Private subnet in zone 1a: no public IPs. RDS and Redis live in the private subnets.
resource "aws_subnet" "private_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.160.0/19"
  availability_zone       = "ap-south-1a"
  map_public_ip_on_launch = false
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1A",
    # Allowed for internal (non-public) load balancers only.
    "kubernetes.io/role/internal-elb" : "1",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false"
  }
}

# Private subnet in zone 1b.
resource "aws_subnet" "private_b" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.128.0/19"
  availability_zone       = "ap-south-1b"
  map_public_ip_on_launch = false
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1B",
    "kubernetes.io/role/internal-elb" : "1",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "alpha.eksctl.io/eksctl-version" : "0.232.0"
  }
}

# Public subnet in zone 1a.
resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.64.0/19"
  availability_zone       = "ap-south-1a"
  map_public_ip_on_launch = true
  tags = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "kubernetes.io/role/elb" : "1",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1A",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false"
  }
}

# Private subnet in zone 1c.
resource "aws_subnet" "private_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.96.0/19"
  availability_zone       = "ap-south-1c"
  map_public_ip_on_launch = false
  tags = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "kubernetes.io/role/internal-elb" : "1",
    "Name" : "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1C",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "alpha.eksctl.io/cluster-name" : "checkout-lab"
  }
}
