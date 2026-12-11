resource "aws_eks_cluster" "main" {
  name     = "checkout-lab"
  version  = "1.37"
  role_arn = aws_iam_role.cluster.arn

  vpc_config {
    subnet_ids = [
      aws_subnet.public_a.id,
      aws_subnet.public_b.id,
      aws_subnet.public_c.id,
      aws_subnet.private_a.id,
      aws_subnet.private_b.id,
      aws_subnet.private_c.id,
    ]

    security_group_ids      = [aws_security_group.control_plane.id]
    endpoint_public_access  = true
    endpoint_private_access = false
    public_access_cidrs     = ["0.0.0.0/0"]
  }

  access_config {
    authentication_mode                         = "API_AND_CONFIG_MAP"
    bootstrap_cluster_creator_admin_permissions = true
  }

  kubernetes_network_config {
    ip_family         = "ipv4"
    service_ipv4_cidr = "10.100.0.0/16"
  }

  upgrade_policy {
    support_type = "EXTENDED"
  }

  tags = {
    Name                                          = "eksctl-checkout-lab-cluster/ControlPlane"
    "alpha.eksctl.io/cluster-name"                = "checkout-lab"
    "alpha.eksctl.io/cluster-oidc-enabled"        = "false"
    "alpha.eksctl.io/eksctl-version"              = "0.232.0"
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" = "checkout-lab"
  }

  depends_on = [aws_iam_role_policy_attachment.cluster]
}

import {
  to = aws_eks_cluster.main
  id = "checkout-lab"
}
