# IRSA (IAM Roles for Service Accounts), step 1: register the cluster's OIDC issuer with AWS IAM,
# so AWS trusts tokens Kubernetes gives pods. The roles themselves are in the iam stack.
resource "aws_iam_openid_connect_provider" "eks" {
  url            = aws_eks_cluster.main.identity[0].oidc[0].issuer
  client_id_list = ["sts.amazonaws.com"]
}
