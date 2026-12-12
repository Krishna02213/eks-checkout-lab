
# IAM role for the worker node EC2 instances.
resource "aws_iam_role" "nodes" {
  name                 = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw"
  path                 = "/"
  max_session_duration = 3600
  # Trust policy: only EC2 instances may use this role.
  assume_role_policy = jsonencode({
    "Version" : "2012-10-17",
    "Statement" : [
      {
        "Effect" : "Allow",
        "Principal" : {
          "Service" : "ec2.amazonaws.com"
        },
        "Action" : "sts:AssumeRole"
      }
    ]
  })
  # Labels. The eksctl tags record that eksctl originally created this; kept as-is so Terraform sees no change.
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
    "alpha.eksctl.io/nodegroup-type" : "managed",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-nodegroup-app-workers-v2/NodeInstanceRole"
  }
}
# Policies the nodes need: SSM access, pod networking (CNI), joining the cluster, pulling from ECR.
resource "aws_iam_role_policy_attachment" "nodes" {
  for_each = {
    "AmazonSSMManagedInstanceCore" : "arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore",
    "AmazonEKS_CNI_Policy" : "arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy",
    "AmazonEKSWorkerNodePolicy" : "arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy",
    "AmazonEC2ContainerRegistryPullOnly" : "arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPullOnly"
  }
  role       = aws_iam_role.nodes.name
  policy_arn = each.value
}
# Launch template: how each node EC2 instance is built.
resource "aws_launch_template" "nodes" {
  name = "eksctl-checkout-lab-nodegroup-app-workers-v2"
  # Use the EKS cluster security group as the node firewall.
  vpc_security_group_ids = [aws_eks_cluster.main.vpc_config[0].cluster_security_group_id]
  # Instance metadata: require IMDSv2 tokens (safer); hop limit 2 so containers can reach it.
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  # Root disk: 20 GB gp3 SSD.
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size = 20
      volume_type = "gp3"
      iops        = 3000
      throughput  = 125
    }
  }
  # Name tags for the instance, its disk and its network interface.
  tag_specifications {
    resource_type = "instance"
    tags = {
      "Name" : "checkout-lab-app-workers-v2-Node",
      "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
      "alpha.eksctl.io/nodegroup-type" : "managed"
    }
  }
  tag_specifications {
    resource_type = "volume"
    tags = {
      "Name" : "checkout-lab-app-workers-v2-Node",
      "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
      "alpha.eksctl.io/nodegroup-type" : "managed"
    }
  }
  tag_specifications {
    resource_type = "network-interface"
    tags = {
      "Name" : "checkout-lab-app-workers-v2-Node",
      "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
      "alpha.eksctl.io/nodegroup-type" : "managed"
    }
  }
}
# Managed node group: AWS creates and updates the worker EC2 instances that run our pods.
resource "aws_eks_node_group" "workers" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "app-workers-v2"
  # IAM role above.
  node_role_arn = aws_iam_role.nodes.arn
  # Nodes run in the public subnets (no NAT gateway needed).
  subnet_ids = local.network.public_subnet_ids
  # Instance size: 2 vCPU, 4 GiB, x86 (why CI builds linux/amd64).
  instance_types = [
    "c7i-flex.large"
  ]
  # Amazon Linux 2023 OS image for x86.
  ami_type = "AL2023_x86_64_STANDARD"
  # Regular on-demand instances (not Spot).
  capacity_type = "ON_DEMAND"
  version       = "1.37"
  # Exact node OS image release.
  release_version = "1.37.3-20261204"
  # Exactly 2 nodes: desired = min = max = 2 (second node gives room for the
  # Prometheus/Grafana/Loki monitoring stack).
  scaling_config {
    desired_size = 2
    min_size     = 2
    max_size     = 2
  }
  # During node updates, at most 1 node may be down.
  update_config {
    max_unavailable = 1
  }
  # Build nodes from the launch template above (version 1).
  launch_template {
    id      = aws_launch_template.nodes.id
    version = "1"
  }
  # Kubernetes labels put on each node.
  labels = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/nodegroup-name" : "app-workers-v2"
  }
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/nodegroup-type" : "managed",
    "alpha.eksctl.io/eksctl-version" : "0.232.0"
  }
  # Attach policies before creating nodes.
  depends_on = [aws_iam_role_policy_attachment.nodes]
}
