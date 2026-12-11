# The EKS cluster: AWS runs the Kubernetes control plane; our pods run on the nodes from nodes.tf.
resource "aws_eks_cluster" "main" {
  name = "checkout-lab"
  # Kubernetes version.
  version = "1.37"
  # IAM role the EKS service uses to manage AWS resources (cluster-iam.tf).
  role_arn = aws_iam_role.cluster.arn

  # Networking: which subnets the cluster can use, and its API endpoint.
  vpc_config {
    subnet_ids = [
      aws_subnet.public_a.id,
      aws_subnet.public_b.id,
      aws_subnet.public_c.id,
      aws_subnet.private_a.id,
      aws_subnet.private_b.id,
      aws_subnet.private_c.id,
    ]

    # Extra firewall for the control plane.
    security_group_ids = [aws_security_group.control_plane.id]
    # kubectl/helm reach the API over the internet (still needs AWS auth), not from inside the VPC only.
    endpoint_public_access  = true
    endpoint_private_access = false
    public_access_cidrs     = ["0.0.0.0/0"]
  }

  # Who may log in to Kubernetes: EKS access entries (API) and the older aws-auth ConfigMap.
  access_config {
    authentication_mode = "API_AND_CONFIG_MAP"
    # Keep true: changing it would make Terraform replace the whole cluster.
    bootstrap_cluster_creator_admin_permissions = true
  }

  # IP range for Kubernetes Service (ClusterIP) addresses.
  kubernetes_network_config {
    ip_family         = "ipv4"
    service_ipv4_cidr = "10.100.0.0/16"
  }

  # Stay on extended support for this version (no forced upgrade, costs more).
  upgrade_policy {
    support_type = "EXTENDED"
  }

  # Labels. The eksctl tags record that eksctl originally created this; kept as-is so Terraform sees no change.
  tags = {
    Name                                          = "eksctl-checkout-lab-cluster/ControlPlane"
    "alpha.eksctl.io/cluster-name"                = "checkout-lab"
    "alpha.eksctl.io/cluster-oidc-enabled"        = "false"
    "alpha.eksctl.io/eksctl-version"              = "0.232.0"
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" = "checkout-lab"
  }

  # Create the role's policy attachments before the cluster.
  depends_on = [aws_iam_role_policy_attachment.cluster]
}

# Adopt the existing cluster into Terraform state.
import {
  to = aws_eks_cluster.main
  id = "checkout-lab"
}
