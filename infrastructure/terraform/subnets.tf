
resource "aws_subnet" "public_b" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.32.0/19"
  availability_zone       = "ap-south-1b"
  map_public_ip_on_launch = true
  tags                    = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab",
    "alpha.eksctl.io/cluster-name": "checkout-lab",
    "alpha.eksctl.io/eksctl-version": "0.232.0",
    "alpha.eksctl.io/cluster-oidc-enabled": "false",
    "Name": "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1B",
    "kubernetes.io/role/elb": "1"
}
}

resource "aws_subnet" "public_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.0.0/19"
  availability_zone       = "ap-south-1c"
  map_public_ip_on_launch = true
  tags                    = {
    "alpha.eksctl.io/cluster-name": "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled": "false",
    "Name": "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1C",
    "alpha.eksctl.io/eksctl-version": "0.232.0",
    "kubernetes.io/role/elb": "1",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab"
}
}

resource "aws_subnet" "private_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.160.0/19"
  availability_zone       = "ap-south-1a"
  map_public_ip_on_launch = false
  tags                    = {
    "alpha.eksctl.io/cluster-name": "checkout-lab",
    "Name": "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1A",
    "kubernetes.io/role/internal-elb": "1",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab",
    "alpha.eksctl.io/eksctl-version": "0.232.0",
    "alpha.eksctl.io/cluster-oidc-enabled": "false"
}
}

resource "aws_subnet" "private_b" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.128.0/19"
  availability_zone       = "ap-south-1b"
  map_public_ip_on_launch = false
  tags                    = {
    "alpha.eksctl.io/cluster-name": "checkout-lab",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab",
    "Name": "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1B",
    "kubernetes.io/role/internal-elb": "1",
    "alpha.eksctl.io/cluster-oidc-enabled": "false",
    "alpha.eksctl.io/eksctl-version": "0.232.0"
}
}

resource "aws_subnet" "public_a" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.64.0/19"
  availability_zone       = "ap-south-1a"
  map_public_ip_on_launch = true
  tags                    = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab",
    "alpha.eksctl.io/cluster-name": "checkout-lab",
    "kubernetes.io/role/elb": "1",
    "alpha.eksctl.io/eksctl-version": "0.232.0",
    "Name": "eksctl-checkout-lab-cluster/SubnetPublicAPSOUTH1A",
    "alpha.eksctl.io/cluster-oidc-enabled": "false"
}
}

resource "aws_subnet" "private_c" {
  vpc_id                  = aws_vpc.main.id
  cidr_block              = "192.168.96.0/19"
  availability_zone       = "ap-south-1c"
  map_public_ip_on_launch = false
  tags                    = {
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name": "checkout-lab",
    "kubernetes.io/role/internal-elb": "1",
    "Name": "eksctl-checkout-lab-cluster/SubnetPrivateAPSOUTH1C",
    "alpha.eksctl.io/cluster-oidc-enabled": "false",
    "alpha.eksctl.io/eksctl-version": "0.232.0",
    "alpha.eksctl.io/cluster-name": "checkout-lab"
}
}
