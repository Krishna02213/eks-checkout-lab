# Terraform stacks

Each folder is one stack with **its own Terraform state** (`<stack>/terraform.tfstate`,
git-ignored). A plan or apply in one folder can only change that service's resources;
other stacks are read-only through their outputs (`terraform_remote_state`).

| Order | Stack | AWS service / resources | Reads outputs from |
|---|---|---|---|
| 1 | `network/` | VPC, 6 subnets, route tables, internet gateway | — |
| 1 | `ecr/` | ECR repository | — |
| 1 | `s3/` | Documents bucket (+ policy, encryption, versioning) | — |
| 1 | `sqs/` | Orders queue | — |
| 1 | `sns/` | SNS topic, KMS key, email subscription | — |
| 1 | `acm/` | HTTPS certificate | — |
| 2 | `eks/` | EKS cluster, node group, cluster/node IAM roles, cluster security groups, OIDC provider | network |
| 3 | `rds/` | PostgreSQL, its subnet group and security group | network, eks |
| 3 | `elasticache/` | Redis, its subnet group and security group | network, eks |
| 3 | `iam/` | IRSA roles (order, worker, LB controller), GitHub deploy role + EKS access | eks, ecr, sns |

Apply in this order the first time. After that, work in one folder only:

```sh
terraform -chdir=infra/terraform/rds plan
terraform -chdir=infra/terraform/rds apply
```

If you change a stack's outputs, apply it before planning the stacks that read them.
Per-stack inputs: `sns/local.auto.tfvars` (`notification_email`), `acm` (`app_hostname`),
`iam` (`github_subject_prefix`).

The `*-imports.tf` files record how the original eksctl resources were adopted;
they are no-ops now that the resources are in state.
The old single state was split into these stacks with `terraform state mv`
(a copy of the old state is in the git-ignored `.migration/` folder).
