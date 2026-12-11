resource "aws_iam_openid_connect_provider" "eks" {
  url            = aws_eks_cluster.main.identity[0].oidc[0].issuer
  client_id_list = ["sts.amazonaws.com"]
}

locals {
  workload_identities = {
    order      = { namespace = "checkout-lab", service_account = "checkout-lab-order", role_name = "checkout-lab-order" }
    worker     = { namespace = "checkout-lab", service_account = "checkout-lab-worker", role_name = "checkout-lab-worker" }
    controller = { namespace = "kube-system", service_account = "aws-load-balancer-controller", role_name = "checkout-lab-load-balancer-controller" }
  }
}

data "aws_iam_policy_document" "workload_trust" {
  for_each = local.workload_identities
  statement {
    actions = ["sts:AssumeRoleWithWebIdentity"]
    principals {
      type        = "Federated"
      identifiers = [aws_iam_openid_connect_provider.eks.arn]
    }
    condition {
      test     = "StringEquals"
      variable = "${replace(aws_iam_openid_connect_provider.eks.url, "https://", "")}:aud"
      values   = ["sts.amazonaws.com"]
    }
    condition {
      test     = "StringEquals"
      variable = "${replace(aws_iam_openid_connect_provider.eks.url, "https://", "")}:sub"
      values   = ["system:serviceaccount:${each.value.namespace}:${each.value.service_account}"]
    }
  }
}

resource "aws_iam_role" "workload" {
  for_each           = local.workload_identities
  name               = each.value.role_name
  assume_role_policy = data.aws_iam_policy_document.workload_trust[each.key].json
}

resource "aws_iam_role_policy" "workload" {
  for_each = {
    order      = "order-runtime.json"
    worker     = "worker-runtime.json"
    controller = "load-balancer-controller.json"
  }
  name = "checkout-lab-${each.key}"
  role = aws_iam_role.workload[each.key].id
  # Preserve the generated policy while following the current SNS key after recreation.
  policy = each.key == "worker" ? jsonencode({
    Version = "2012-10-17"
    Statement = [for statement in jsondecode(file("${path.module}/../policies/${each.value}")).Statement : merge(statement, {
      Resource = [for arn in statement.Resource : startswith(arn, "arn:aws:kms:") ? aws_kms_key.notifications.arn : arn]
    })]
  }) : file("${path.module}/../policies/${each.value}")
}

output "workload_role_arns" {
  value = { for name, role in aws_iam_role.workload : name => role.arn }
}
