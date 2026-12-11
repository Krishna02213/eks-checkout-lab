# Nodes may talk to each other on any port (ip_protocol -1 = all).
resource "aws_vpc_security_group_ingress_rule" "nodes_self" {
  security_group_id            = aws_security_group.shared_nodes.id
  ip_protocol                  = "-1"
  referenced_security_group_id = aws_security_group.shared_nodes.id
  description                  = "Allow nodes to communicate with each other (all ports)"
}

# Control plane may send traffic anywhere.
resource "aws_vpc_security_group_egress_rule" "control_plane_outbound" {
  security_group_id = aws_security_group.control_plane.id
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# Allow traffic from the EKS-created cluster security group into the shared node group.
resource "aws_vpc_security_group_ingress_rule" "managed_to_shared" {
  security_group_id            = aws_security_group.shared_nodes.id
  ip_protocol                  = "-1"
  referenced_security_group_id = aws_eks_cluster.main.vpc_config[0].cluster_security_group_id
  description                  = "Allow managed and unmanaged nodes to communicate with each other (all ports)"
}

# Nodes may send traffic anywhere (pull images, call AWS APIs).
resource "aws_vpc_security_group_egress_rule" "shared_nodes_outbound" {
  security_group_id = aws_security_group.shared_nodes.id
  ip_protocol       = "-1"
  cidr_ipv4         = "0.0.0.0/0"
}

# Allow traffic from the shared node group into the EKS cluster security group.
resource "aws_vpc_security_group_ingress_rule" "shared_to_managed" {
  security_group_id            = aws_eks_cluster.main.vpc_config[0].cluster_security_group_id
  ip_protocol                  = "-1"
  referenced_security_group_id = aws_security_group.shared_nodes.id
  description                  = "Allow unmanaged nodes to communicate with control plane (all ports)"
}
