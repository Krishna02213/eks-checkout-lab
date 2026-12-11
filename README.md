# EKS Checkout Lab

A basic shopping application deployed on AWS EKS. Terraform describes AWS
infrastructure and Helm manages Kubernetes workloads. The website is available
at https://krishnasenportfolio.win and the fake test-mode payment page is at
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
  The worker recorded an SNS message ID in RDS and the email arrived in the
  confirmed inbox.
- An Order pod was replaced; two replicas recovered and the saved order and
  document remained accessible.
- ECR image `v3` is deployed for `linux/amd64`. Helm release status is deployed.
- The latest Terraform plan reports no changes.

**Payment uses a fake test-mode gateway ("FakePay") instead of Razorpay.**
The test checkout page shows a prefilled test card; card fields never leave the
browser. Selecting **Pay** calls `POST /order/{id}/payment`, which in one RDS
transaction marks the order `paid`, stores a `fakepay_…` payment ID, and writes
an `order.paid` outbox event. The Order relay publishes it to SQS, the worker
sends an "Order paid" SNS email, and `GET /order/{id}/trace` shows the same
order ID in RDS, SQS and SNS. **Simulate decline** leaves the order pending.
Deployed to EKS as image `v4` and verified end to end on 12 December 2026:
payment `fakepay_c337405ba75649` for order `2c5ca525-8d2c-47d1-8dc1-7b174e6e2640`
was traced RDS paid -> SQS `9f42e4cd-…` -> SNS `c4563382-…`.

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

FakePay test payment -> Order marks order paid + order.paid outbox row (RDS)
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

## CI/CD (GitHub Actions)

Workflow: [.github/workflows/ci-cd.yml](.github/workflows/ci-cd.yml).

| Trigger | What runs |
|---|---|
| Pull request | `npm test` against real PostgreSQL 17 and Redis 7 service containers, `helm lint`, `terraform fmt -check` and `terraform validate` |
| Push to `main` (code changes) or manual run | The same checks, then: build a `linux/amd64` image tagged `sha-<commit>`, push to ECR, `helm upgrade --reuse-values --set image.tag=…` with `--rollback-on-failure`, then the live `scripts/verify-eks.js` end-to-end test |

AWS access uses GitHub OIDC: the workflow assumes
`checkout-lab-github-deploy` (defined in
[github-actions.tf](infra/terraform/github-actions.tf)) for at most one
hour. Its trust policy accepts only the `main` branch of this repository, using
GitHub's immutable subject `repo:Krishna02213@204240557/eks-checkout-lab@1491633620:ref:refs/heads/main`.
It can push only to the `checkout-lab` ECR repository and describe the cluster.
Its EKS access entry grants `AmazonEKSEditPolicy` in the `checkout-lab`
namespace only (no cluster admin). No AWS keys or secrets are stored in GitHub.

Deliberately outside CI: Terraform `apply` (state is local, not a shared
backend) and the Load Balancer Controller/database Secret setup done by
`scripts/deploy-eks.js`. Run those locally when infrastructure changes.
Markdown-only commits do not deploy. Each deploy's smoke test creates one test
order and sends one "Order paid" email.

Roll back manually with
`helm --kube-context checkout-lab -n checkout-lab rollback checkout-lab`.

## Build and deploy an update manually

ECR tags are immutable. Normally CI builds and deploys. For a manual build pick a
new tag and pass it as `IMAGE_TAG`; without it, `configure-eks.js` keeps the tag
currently deployed (for example a CI `sha-…` tag) so a local run never rolls the
cluster back.
Set `IMAGE_TAG` to the new tag when deploying (below).

```sh
aws ecr get-login-password --region ap-south-1 \
  | docker login --username AWS --password-stdin \
    946935221576.dkr.ecr.ap-south-1.amazonaws.com
docker buildx build --platform linux/amd64 \
  -t 946935221576.dkr.ecr.ap-south-1.amazonaws.com/checkout-lab:v5 --push app
IMAGE_TAG=v5 node scripts/deploy-eks.js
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
5. Select **Pay now (test mode)**. Optionally select **Simulate decline** first
   (order stays pending), then **Pay**. The order becomes `paid` with a
   `fakepay_…` payment ID.
6. Watch the **Order trace** panel on the same page: RDS status, SQS message ID,
   then SNS message ID for the same order ID. Confirm the "Order paid" email.
   Matching logs:

   ```sh
   kubectl --context checkout-lab -n checkout-lab logs -l app.kubernetes.io/component=order --tail=50 | grep -E 'payment_verified|order_event_queued'
   kubectl --context checkout-lab -n checkout-lab logs deployment/checkout-lab-worker --tail=30 | grep notification_sent
   ```
7. Replace one Order pod and verify both replicas become Ready; retrieve the
   existing order and document again.
8. Capture evidence, finish real payment verification, and only then tear down
   resources using the reviewed cleanup procedure.

An automated public integration test creates unique lab data and checks cache
expiry, checkout, S3 upload, retrieval, incorrect-cart rejection, fake payment,
and the paid order's SQS and SNS message IDs:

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
  node scripts/notification-smoke.js EXISTING_ORDER_UUID   # app/scripts inside the image
kubectl --context checkout-lab -n checkout-lab \
  logs deployment/checkout-lab-worker --tail=30
```

`notification_sent` means SNS accepted the message; separately check inbox
receipt. The worker rejects `order.paid` events for orders that are not paid.
Real `order.paid` events come from the fake payment endpoint above.

## Demo logs

Captured from the live EKS pods on 12 December 2026 (CI deploy + `scripts/verify-eks.js`).
Commands: [docs/demo.md](docs/demo.md). One order ID is traced end to end:
`9c3dcf73-41e3-42c8-9237-4027d62be7fa`.

**1. Cart → Redis → RDS** (`k logs -l app.kubernetes.io/component=cart`)

```text
{"event":"cache_miss","cartId":"eks-smoke-b1bdde07-…"}       first read: Redis empty
{"event":"database_read","cartId":"eks-smoke-b1bdde07-…"}    loaded from RDS, Redis refilled
{"event":"cache_hit","cartId":"eks-smoke-b1bdde07-…"}        next read: served from Redis
{"event":"cache_miss","cartId":"eks-smoke-b1bdde07-…"}       after 30 s TTL expiry
{"event":"database_read","cartId":"eks-smoke-b1bdde07-…"}    cart recovered from RDS
```

**2. Checkout → payment → RDS → SQS → SNS** (cart, order and worker logs)

```text
cart   {"event":"checkout_created","orderId":"9c3dcf73-41e3-42c8-9237-4027d62be7fa"}
order  {"event":"order_created","orderId":"9c3dcf73-41e3-42c8-9237-4027d62be7fa"}              RDS: pending
order  {"event":"payment_verified","orderId":"9c3dcf73-…","paymentId":"fakepay_807fbdd1421e4f"}  RDS: paid
order  {"event":"order_event_queued","orderId":"9c3dcf73-…","queueMessageId":"67e27813-6454-4b62-8f0c-b43ab231c0fa"}
worker {"event":"notification_sent","orderId":"9c3dcf73-…","eventType":"order.paid",
        "queueMessageId":"67e27813-6454-4b62-8f0c-b43ab231c0fa","snsMessageId":"cca6da37-6d38-5b6f-b873-b9a13969e34b"}
```

**3. Order document → S3**

```text
{"event":"document_uploaded","orderId":"9c3dcf73-…","storage":"s3",
 "objectKey":"orders/9c3dcf73-41e3-42c8-9237-4027d62be7fa/dc4961f3-…/lab-test.txt"}
{"event":"document_downloaded","orderId":"9c3dcf73-…"}
```

**4. Pod replacement** (one Cart and one Order pod deleted under continuous requests)

```text
pod "checkout-lab-order-68fdcb4d76-f5rhx" deleted from checkout-lab namespace
pod "checkout-lab-cart-5cb9d4c5b8-59bnk" deleted from checkout-lab namespace
NAME                                  READY   STATUS    RESTARTS   AGE
checkout-lab-cart-5cb9d4c5b8-94z4s    1/1     Running   0          60s     <- replacement
checkout-lab-order-68fdcb4d76-bcrk8   1/1     Running   0          61s     <- replacement
requests ok=378 failed=0
```

## Local development and checks

All application commands run from `app/`. Copy `app/.env.example` to ignored
`app/.env` and choose a local database password.

```sh
cd app
npm ci
docker compose up -d --wait
npm run dev
```

Open http://localhost:3000. The local website proxies API calls to Cart on
3001 and Order on 3002. Local documents use database bytes when no S3 bucket is
configured. `npm run start:worker` requires cloud queue/topic configuration.

```sh
cd app && npm test && cd ..
terraform -chdir=infra/terraform validate
terraform -chdir=infra/terraform plan
helm lint helm/checkout-lab -f helm/checkout-lab/values-aws.json
kubectl --context checkout-lab -n checkout-lab get deployments,pods,services,ingress
```

The local tests cover real PostgreSQL/Redis operations, checkout retries,
concurrent additions, document handling, invalid inputs, and frontend service
calls, and the fake payment (decline, success, replay, one outbox event, trace). Generated values, Terraform
state/plans, local tfvars, logs, `.env`, and `.migration` are Git-ignored.
The RDS CA bundle in `certificates/` is public trust material, not a private key.

## Cleanup

Follow [docs/cleanup.md](docs/cleanup.md). Capture the instructor's evidence first.
Local `docker compose down` does not stop AWS billing. A retained CloudFormation
resource also continues to incur charges. No live AWS teardown has been run.

## Project structure

```text
.
├── app/                     Application code. Builds ONE Docker image (app/Dockerfile)
│   ├── website/             Website: server.js (proxies /api/cart, /order) + public/ (HTML/JS/CSS)
│   ├── services/
│   │   ├── cart/            Cart Service   – Redis cache + RDS, calls Order on checkout
│   │   ├── order/           Order Service  – orders in RDS, S3 documents, fake payment, SQS relay
│   │   ├── worker/          Worker         – reads SQS, sends SNS email
│   │   └── shared/          Product catalog and database (TLS) helper
│   ├── certificates/        Public RDS CA bundle (not a secret)
│   ├── scripts/             dev.js (run all locally), notification-smoke.js
│   ├── tests/               Integration tests against real PostgreSQL + Redis
│   └── compose*.yaml        Local PostgreSQL/Redis (and optional app containers)
│
├── infra/                   AWS infrastructure
│   ├── terraform/           Terraform: VPC, subnets, EKS + nodes, RDS, Redis, S3, SQS, SNS,
│   │   │                    ECR, ACM, IAM roles (IRSA) and the GitHub Actions deploy role
│   │   └── policies/        IAM policy JSON used by the Terraform roles
│   └── legacy/              History only: original eksctl config, AWS snapshots, and the
│                            CloudFormation → Terraform migration scripts. Not used to deploy.
│
├── helm/checkout-lab/       Kubernetes: Deployments, ClusterIP Services, Ingress (ALB),
│                            ConfigMap, ServiceAccounts
│
├── scripts/                 Operations: configure-eks.js, deploy-eks.js, verify-eks.js (live E2E test)
├── docs/                    demo.md, cleanup.md, ownership-transfer.md
└── .github/workflows/       CI/CD pipeline (test → build → push to ECR → Helm deploy → E2E)
```

| Layer | Folder | Tool |
|---|---|---|
| Application | `app/` | Node.js, Docker |
| Infrastructure | `infra/terraform/` | Terraform |
| Kubernetes | `helm/checkout-lab/` | Helm |
| Deploy and test | `scripts/`, `.github/workflows/` | Node.js, GitHub Actions |
