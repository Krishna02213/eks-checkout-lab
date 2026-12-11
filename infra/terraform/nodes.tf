
resource "aws_iam_role" "nodes" {
  name                 = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw"
  path                 = "/"
  max_session_duration = 3600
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
  tags = {
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/nodegroup-name" : "app-workers-v2",
    "alpha.eksctl.io/nodegroup-type" : "managed",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-nodegroup-app-workers-v2/NodeInstanceRole"
  }
}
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
resource "aws_launch_template" "nodes" {
  name                   = "eksctl-checkout-lab-nodegroup-app-workers-v2"
  vpc_security_group_ids = [aws_eks_cluster.main.vpc_config[0].cluster_security_group_id]
  metadata_options {
    http_tokens                 = "required"
    http_put_response_hop_limit = 2
  }
  block_device_mappings {
    device_name = "/dev/xvda"
    ebs {
      volume_size = 20
      volume_type = "gp3"
      iops        = 3000
      throughput  = 125
    }
  }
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
resource "aws_eks_node_group" "workers" {
  cluster_name    = aws_eks_cluster.main.name
  node_group_name = "app-workers-v2"
  node_role_arn   = aws_iam_role.nodes.arn
  subnet_ids      = [aws_subnet.public_a.id, aws_subnet.public_b.id, aws_subnet.public_c.id]
  instance_types = [
    "c7i-flex.large"
  ]
  ami_type        = "AL2023_x86_64_STANDARD"
  capacity_type   = "ON_DEMAND"
  version         = "1.37"
  release_version = "1.37.3-20261204"
  scaling_config {
    desired_size = 1
    min_size     = 1
    max_size     = 1
  }
  update_config {
    max_unavailable = 1
  }
  launch_template {
    id      = aws_launch_template.nodes.id
    version = "1"
  }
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
  depends_on = [aws_iam_role_policy_attachment.nodes]
}
