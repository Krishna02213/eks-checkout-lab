# Cleanup procedure

Cleanup has not been executed. It stops the live website and deletes lab data.
Save demonstration evidence and any documents you want to keep first.

1. The CloudFormation-to-Terraform ownership transfer was completed and verified
   on 11 December 2026 (`docs/ownership-transfer.md`). Confirm the current
   account, region and Terraform state still refer only to this lab before
   proceeding. The old stack records were removed with all resources retained.
2. Back up the local Terraform state securely outside Git. Preserve local
   tfvars and outputs needed to verify account/region and resource inventory.
3. Uninstall only the application Helm release first:

   ```sh
   helm --kube-context checkout-lab uninstall checkout-lab -n checkout-lab
   ```

4. Keep the Load Balancer Controller running until it has removed the ALB,
   target groups, and its security groups. Check `aws elbv2 describe-load-balancers`
   and `describe-target-groups` in ap-south-1. Do not remove the controller or
   force-remove Kubernetes finalizers before this cleanup is complete.
5. Uninstall the Load Balancer Controller:

   ```sh
   helm --kube-context checkout-lab uninstall aws-load-balancer-controller -n kube-system
   ```

6. Once ownership transfer is verified, create and inspect a fresh destroy plan
   for each stack, in reverse dependency order (iam, elasticache, rds, eks, then
   acm, sns, sqs, s3, ecr, network):

   ```sh
   for s in iam elasticache rds eks acm sns sqs s3 ecr network; do
     terraform -chdir=infra/terraform/$s plan -destroy -out=cleanup.tfplan
     terraform -chdir=infra/terraform/$s show cleanup.tfplan
   done
   ```

   Confirm that only this lab's resources are included. The lab S3 bucket has
   `force_destroy=true`, so object versions are deleted. RDS's current lab
   configuration skips the final snapshot. Export documents/database data first
   if required. The ECR repository may require explicitly emptying images before
   deletion; inspect its `force_delete` setting and any destroy failure before
   removing images. KMS deletion is scheduled with a seven-day waiting period.

7. Only when ready to permanently delete the lab, apply each reviewed cleanup
   plan in that same order (a stack's outputs must exist until the stacks that
   read them are destroyed). Do not apply a stale plan created before Helm and ALB cleanup.
8. Remove the root website CNAME from Cloudflare when the ALB is gone. Keep the
   ACM validation CNAME while the certificate is in use; remove it only if the
   certificate/domain setup is being retired too.
9. Verify the cluster, node group, RDS, Redis, ALB, S3 bucket, SQS queue, SNS
   topic/subscription, ECR, IAM roles/OIDC provider and VPC resources are gone.
   Review retained Secrets Manager secrets, snapshots, log groups, EBS volumes,
   network interfaces, and scheduled KMS deletion. Do not assume all billing has
   stopped merely because Terraform completed.
10. Stop local services with Ctrl+C and `docker compose down`. Use
    `docker compose down -v` only if local PostgreSQL data should also be deleted.

The current session has not performed steps 3–10 on AWS.
