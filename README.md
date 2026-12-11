# EKS Checkout Lab

A basic shopping application deployed on AWS EKS. Terraform describes AWS
infrastructure and Helm manages Kubernetes workloads. The website is available
at https://krishnasenportfolio.win and the temporary payment walkthrough is at
https://krishnasenportfolio.win/test-payment.

## Status

Verified on 11 December 2026:

- Cart and Order each run two Ready replicas behind ClusterIP Services.
- Website and SQS worker each run one replica.
- ALB routes `/api/cart` to Cart, `/order` to Order, and `/` to the website.
- Cloudflare DNS points to the ALB. ACM provides HTTPS; HTTP redirects to HTTPS.
- Cart stores data in private, encrypted RDS PostgreSQL and caches reads in
  encrypted Redis over TLS. Natural 30-second expiry, RDS recovery, and cache
  refill were demonstrated against EKS.
- Cart calls Order using Kubernetes Service DNS. Checkout creates a pending
  order with a server-computed amount and supports safe retries.
- Documents are encrypted in private S3, with object keys stored in RDS.
  Retrieval by order ID and cart reference works; anonymous S3 access returns 403.
- An explicitly labelled infrastructure test exercised SQS -> worker -> SNS.
  The worker recorded an SNS message ID in RDS. Inbox delivery has not yet been
  independently confirmed.
- An Order pod was replaced; two replicas recovered and the saved order and
  document remained accessible.
- ECR image `v3` is deployed for `linux/amd64`. Helm release status is deployed.
- The latest Terraform plan reports no changes.

**The full assignment is not complete.** The payment page is a practice UI,
not a payment provider: it only reads orders, does not accept payment details,
does not mark orders paid, and does not emit payment events. Real server-side
payment verification remains outstanding. The instructor's original requirement
specifies Razorpay Test Mode; the temporary generic page does not replace it.

CloudFormation ownership transfer completed on 11 December 2026. All 30
resources were retained, both original stack records are DELETE_COMPLETE, and
the post-transfer Terraform plan reports no changes. EKS and the public website
remained healthy. See [docs/ownership-transfer.md](docs/ownership-transfer.md)
for the verified migration record. AWS resources remain running and billable;
actual cleanup is a separate, destructive operation.

## Architecture

```text
Browser -> Cloudflare DNS -> ALB HTTPS
  /api/cart -> Cart x2 -> Redis (TLS, 30-second TTL)
                      -> RDS PostgreSQL (verified TLS)
                      -> Order x2 through Kubernetes DNS
  /order    -> Order x2 -> RDS order rows and S3 object keys
                       -> private S3 documents
  /         -> website x1

Verified payment [OUTSTANDING] -> paid event in RDS outbox
  -> Order relay -> SQS -> worker -> SNS -> confirmed email subscription

Explicit lab.notification_test -> SQS -> worker -> SNS
  (infrastructure test only; leaves the order pending)
```

Order and worker use IAM roles through EKS IRSA. The Load Balancer Controller
has its own role. AWS SDK v3 uses temporary role credentials. The RDS password
is managed by Secrets Manager and sent to a Kubernetes Secret through stdin;
it is not written to deployment values or source control.

This is a learning application with no sign-in. Cart references are lookup
identifiers, not authentication. Use only non-sensitive demonstration data.

## Workspace and prerequisites

The original workspace is `/Users/Ayush/Desktop/DEVOPS_D2`. AWS account
`946935221576`, region `ap-south-1`, EKS context `checkout-lab`, node group
`app-workers-v2`. The worker uses AMD64 `c7i-flex.large`. The failed original
`t3.medium` group has been deleted.

Requires AWS CLI with an authenticated `aws login` session, Terraform, kubectl,
Helm, Node.js 20+, and Docker Desktop with Buildx. Verify the account before
cloud operations:

```sh
aws sts get-caller-identity
kubectl --context checkout-lab get nodes
```

The local Terraform state is required to manage the existing lab. A fresh clone
must not be applied as if no resources exist. Restore the original state securely
or perform reviewed imports. Preserve
`bootstrap_cluster_creator_admin_permissions = true`; changing it can propose
replacement of the existing cluster.

## Build and deploy an update

ECR tags are immutable. Use a new tag for each build; `v3` already exists.
Update the image tag in `scripts/configure-eks.js` and
`charts/checkout-lab/values.yaml` to the new tag before deployment.

```sh
aws ecr get-login-password --region ap-south-1 \
  | docker login --username AWS --password-stdin \
    946935221576.dkr.ecr.ap-south-1.amazonaws.com
# Example only: v4 must match the new deployment tag chosen above.
docker buildx build --platform linux/amd64 \
  -t 946935221576.dkr.ecr.ap-south-1.amazonaws.com/checkout-lab:v4 --push .
node scripts/deploy-eks.js
```

The script reads Terraform outputs, prepares the database Secret and non-secret
Helm values, installs/updates the controller, and deploys the application. The
controller chart is pinned to `3.7.1`, with `keepTLSSecret=true` so repeated
upgrades preserve its webhook CA and certificate. This avoids the certificate
mismatch encountered during the first v3 rollout.

Cloudflare needs two distinct DNS-only CNAMEs: ACM's validation record (keep for
renewal) and the root website record targeting the current Ingress ALB hostname.
The AWS-generated ALB hostname should be read from Ingress, not hardcoded for a
future recreated environment.

## Demonstration steps

1. Open the website, add items, and reload the cart twice. A saved cart loads
   from PostgreSQL on a cache miss, then from Redis.
2. Wait over 30 seconds after a cache refill and reload. The same cart recovers
   from RDS and refills Redis. Cache hits do not extend the TTL.
3. Create an order. Note the order ID and the pending payment status. The cart
   removes purchased quantities after Order Service acknowledges checkout.
4. Upload a text file or PDF, then download it. Find the same order by ID using
   the same browser/cart reference. Documents are limited to 1 MB.
5. Select **Try payment demo**. Load the order and try the demo or cancellation
   controls. The saved order remains pending; this is not payment verification.
6. Run the labelled notification smoke test on an existing order; check worker
   logs and the SNS message ID, then confirm the LAB TEST email in the inbox.
7. Replace one Order pod and verify both replicas become Ready; retrieve the
   existing order and document again.
8. Capture evidence, finish real payment verification, and only then tear down
   resources using the reviewed cleanup procedure.

An automated public integration test creates unique lab data and checks cache
expiry, pending checkout, S3 upload, retrieval, and incorrect-cart rejection:

```sh
node scripts/verify-eks.js
```

It writes ignored `eks-smoke-result.log` with the cart/order references. The
script uses public DNS explicitly to avoid stale local negative DNS caches and
still verifies the hostname's HTTPS certificate. Test data is retained for the
notification and pod replacement demonstrations.

Notification infrastructure test (replace the UUID with an existing order):

```sh
kubectl --context checkout-lab -n checkout-lab \
  exec deployment/checkout-lab-order -- \
  node scripts/notification-smoke.js EXISTING_ORDER_UUID
kubectl --context checkout-lab -n checkout-lab \
  logs deployment/checkout-lab-worker --tail=30
```

`notification_sent` means SNS accepted the message; separately check inbox
receipt. The worker rejects `order.paid` events for orders that are not paid.
The outbox relay exists, but no payment verifier currently produces paid events.

## Local development and checks

Copy `.env.example` to ignored `.env` and choose a local database password.
The original workspace already has `.env`; do not overwrite it unnecessarily.

```sh
npm ci
docker compose up -d --wait
npm run dev
```

Open http://localhost:3000. The local website proxies API calls to Cart on
3001 and Order on 3002. Local documents use database bytes when no S3 bucket is
configured. `npm run start:worker` requires cloud queue/topic configuration.

```sh
npm test
terraform -chdir=infrastructure/terraform validate
terraform -chdir=infrastructure/terraform plan
helm lint charts/checkout-lab -f charts/checkout-lab/values-aws.json
kubectl --context checkout-lab -n checkout-lab get deployments,pods,services,ingress
```

The local tests cover real PostgreSQL/Redis operations, checkout retries,
concurrent additions, document handling, invalid inputs, and frontend service
calls. They do not simulate successful payments. Generated values, Terraform
state/plans, local tfvars, logs, `.env`, and `.migration` are Git-ignored.
The RDS CA bundle in `certificates/` is public trust material, not a private key.

## Cleanup

Follow [docs/cleanup.md](docs/cleanup.md). Capture the instructor's evidence first.
Local `docker compose down` does not stop AWS billing. A retained CloudFormation
resource also continues to incur charges. No live AWS teardown has been run.

## Files

- `public/`: basic shop and generic payment demo.
- `services/cart/`, `services/order/`, `services/worker/`: application services.
- `services/shared/`: catalog and verified-TLS database helpers.
- `infrastructure/terraform/`: AWS definitions and existing-resource imports.
- `infrastructure/policies/`: workload IAM policies and migration checks.
- `charts/checkout-lab/`: Deployments, service accounts, config, Services, Ingress.
- `scripts/`: configure/deploy, public integration test, notification test, and
  read-only ownership-transfer preparation.
- `docs/`: ownership-transfer and cleanup procedures.
