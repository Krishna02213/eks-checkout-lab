# CI/CD: GitHub Actions deploys through OIDC. No long-lived AWS keys are stored in GitHub.

variable "github_subject_prefix" {
  type = string
  # This repository uses GitHub's immutable OIDC subject (owner and repository IDs),
  # so renaming or re-creating a repository with the same name cannot reuse this trust.
  # Check with: gh api repos/OWNER/REPO/actions/oidc/customization/sub
  default     = "repo:Krishna02213@204240557/eks-checkout-lab@1491633620"
  description = "OIDC sub claim prefix of the GitHub repository allowed to deploy."
}

# The account already has the GitHub OIDC provider; reuse it instead of creating a duplicate.
data "aws_iam_openid_connect_provider" "github" {
  url = "https://token.actions.githubusercontent.com"
}

# Trust policy: who may assume the deploy role.
data "aws_iam_policy_document" "github_trust" {
  statement {
    # Log in with a web identity (OIDC) token from GitHub.
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [data.aws_iam_openid_connect_provider.github.arn]
    }
    # Token must be meant for AWS STS.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:aud"
      values   = ["sts.amazonaws.com"]
    }
    # Only workflows running on the main branch of this repository can deploy.
    condition {
      test     = "StringEquals"
      variable = "token.actions.githubusercontent.com:sub"
      values   = ["${var.github_subject_prefix}:ref:refs/heads/main"]
    }
  }
}

# The role the CI workflow assumes (AWS_ROLE_ARN in ci-cd.yml); sessions last max 1 hour.
resource "aws_iam_role" "github_deploy" {
  name                 = "checkout-lab-github-deploy"
  assume_role_policy   = data.aws_iam_policy_document.github_trust.json
  max_session_duration = 3600
}

# What CI may do in AWS: log in to ECR, push to the checkout-lab repo only, describe the cluster (for kubeconfig),
# and read the RDS password secret (to create the database Kubernetes Secret).
resource "aws_iam_role_policy" "github_deploy" {
  name = "checkout-lab-github-deploy"
  role = aws_iam_role.github_deploy.id
  policy = jsonencode({
    Version = "2012-10-17"
    Statement = [
      { Sid = "EcrLogin", Effect = "Allow", Action = ["ecr:GetAuthorizationToken"], Resource = "*" },
      {
        Sid    = "EcrPushApp"
        Effect = "Allow"
        Action = [
          "ecr:BatchCheckLayerAvailability", "ecr:BatchGetImage", "ecr:CompleteLayerUpload",
          "ecr:DescribeImages", "ecr:GetDownloadUrlForLayer", "ecr:InitiateLayerUpload",
          "ecr:PutImage", "ecr:UploadLayerPart",
        ]
        Resource = data.terraform_remote_state.ecr.outputs.repository_arn
      },
      { Sid = "DescribeCluster", Effect = "Allow", Action = ["eks:DescribeCluster"], Resource = local.eks.cluster_arn },
      # Read the RDS password so the pipeline can write the checkout-lab-db Kubernetes Secret.
      { Sid = "ReadDatabaseSecret", Effect = "Allow", Action = ["secretsmanager:GetSecretValue"], Resource = data.terraform_remote_state.rds.outputs.database_secret },
    ]
  })
}

# Kubernetes access: edit rights in the application namespace, plus cluster admin (below) for the monitoring chart.
resource "aws_eks_access_entry" "github_deploy" {
  cluster_name  = local.eks.cluster_name
  principal_arn = aws_iam_role.github_deploy.arn
  type          = "STANDARD"
}

# Grant that role Kubernetes edit rights, limited to the checkout-lab namespace.
resource "aws_eks_access_policy_association" "github_deploy" {
  cluster_name  = local.eks.cluster_name
  principal_arn = aws_iam_role.github_deploy.arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSEditPolicy"
  access_scope {
    type       = "namespace"
    namespaces = ["checkout-lab"]
  }
  depends_on = [aws_eks_access_entry.github_deploy]
}

# Cluster-wide admin for the deploy role. Needed by the Grafana Cloud monitoring chart
# (grafana/k8s-monitoring): it creates the "monitoring" namespace, ClusterRoles/Bindings
# and CRDs, which namespace-scoped edit rights cannot do. Lab trade-off: the pipeline
# becomes cluster admin.
resource "aws_eks_access_policy_association" "github_deploy_cluster_admin" {
  cluster_name  = local.eks.cluster_name
  principal_arn = aws_iam_role.github_deploy.arn
  policy_arn    = "arn:aws:eks::aws:cluster-access-policy/AmazonEKSClusterAdminPolicy"
  access_scope {
    type = "cluster"
  }
  depends_on = [aws_eks_access_entry.github_deploy]
}

# Print the role ARN (copy into the workflow).
output "github_deploy_role_arn" {
  value = aws_iam_role.github_deploy.arn
}
