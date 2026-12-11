
resource "aws_iam_role" "cluster" {
  name                 = "eksctl-checkout-lab-cluster-ServiceRole-D3mRKrccZCIy"
  path                 = "/"
  max_session_duration = 3600
  assume_role_policy = jsonencode({
    "Version" : "2012-10-17",
    "Statement" : [
      {
        "Effect" : "Allow",
        "Principal" : {
          "Service" : "eks.amazonaws.com"
        },
        "Action" : [
          "sts:AssumeRole",
          "sts:TagSession"
        ]
      }
    ]
  })
  tags = {
    "alpha.eksctl.io/cluster-oidc-enabled" : "false",
    "alpha.eksctl.io/cluster-name" : "checkout-lab",
    "alpha.eksctl.io/eksctl-version" : "0.232.0",
    "eksctl.cluster.k8s.io/v1alpha1/cluster-name" : "checkout-lab",
    "Name" : "eksctl-checkout-lab-cluster/ServiceRole"
  }
}

resource "aws_iam_role_policy_attachment" "cluster" {
  for_each = {
    "AmazonEKSClusterPolicy" : "arn:aws:iam::aws:policy/AmazonEKSClusterPolicy",
    "AmazonEKSVPCResourceController" : "arn:aws:iam::aws:policy/AmazonEKSVPCResourceController"
  }
  role       = aws_iam_role.cluster.name
  policy_arn = each.value
}
