
# Security group = firewall. This one is for the EKS control plane (the managed Kubernetes API).
resource "aws_security_group" "control_plane" {
  name        = "eksctl-checkout-lab-cluster-ControlPlaneSecurityGroup-j3DXHtQH6w12"
  description = "Communication between the control plane and worker nodegroups"
  vpc_id      = local.network.vpc_id
  tags = {
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "Name" : "eksctl-checkout-lab-cluster/ControlPlaneSecurityGroup",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false"
  }
}

# Firewall shared by all worker nodes. The actual rules are in security-rules.tf.
resource "aws_security_group" "shared_nodes" {
  name        = "eksctl-checkout-lab-cluster-ClusterSharedNodeSecurityGroup-qv0geIJEAImI"
  description = "Communication between all nodes in the cluster"
  vpc_id      = local.network.vpc_id
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "Name" : "eksctl-checkout-lab-cluster/ClusterSharedNodeSecurityGroup",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab"
  }
}
