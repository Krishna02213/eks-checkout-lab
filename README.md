# Checkout Lab

A basic local shopping website for the Kubernetes assignment. Cart Service
and Order Service run as separate Node.js processes. PostgreSQL stores carts,
orders, and local demo documents; Redis caches cart reads for 30 seconds.

Razorpay is deliberately deferred. Every order remains **Pending payment**.
No payment is collected or marked successful, and no notification is sent.

## Current project status

This repository is a work-in-progress snapshot of the instructor's lab.

- Local cart persistence, Redis TTL/fallback, pending checkout, order lookup,
  and backend document upload/download are implemented and tested.
- Docker Compose runs the website, Cart Service, Order Service, PostgreSQL,
  and Redis as separate containers.
- An AMD64 image tagged `v1` has been pushed to the private `checkout-lab` ECR
  repository in `ap-south-1`.
- The `checkout-lab` EKS cluster has one Ready `c7i-flex.large` worker in the
  `app-workers-v2` managed node group. The original `t3.medium` group's launch
  was rejected by the account's Free Tier restrictions; its deletion was requested.
- Terraform has imported 18 existing resources: ECR, the VPC, six subnets,
  four route tables, and six subnet associations. State is intentionally not
  committed to this repository.
- Helm chart metadata, values, and three ClusterIP Service templates exist.
  Deployments and Ingress templates are not implemented, and the application
  is not yet deployed on EKS.

EKS and its networking were originally provisioned with `eksctl`/CloudFormation.
Terraform migration is incomplete: importing resources does not remove their
CloudFormation ownership. Ownership transfer and the remaining resource
definitions must be finished before either tool is used to modify or destroy
those shared resources. ECR was created separately and imported into Terraform.

Inventory JSON files and import declarations describe this particular lab
account. They are migration records, not a reusable cluster-creation module.
Future AWS resources will be managed with Terraform and Kubernetes resources
with Helm. Database/cache addresses in Helm values are still placeholders.

## Start

Requires Node.js 20 or newer and Docker Desktop.

On a fresh checkout, copy `.env.example` to `.env` and replace the database
password placeholder with a random development password. An ignored `.env`
already exists in the original workspace. Do not commit credentials.

```sh
npm install
docker compose up -d --wait
npm run dev
```

Open http://localhost:3000. Keep the terminal running; Ctrl+C stops all three
Node.js processes. If you previously started `npm start` or `npm run start:cart`,
stop those before running `npm run dev` so their ports are available.

For separate terminals, use `npm start`, `npm run start:cart`, and
`npm run start:order` instead of `npm run dev`.

| Component | Local address |
| --- | --- |
| Website | http://localhost:3000 |
| Cart Service | http://localhost:3001 |
| Order Service | http://localhost:3002 |
| PostgreSQL | 127.0.0.1:5432 |
| Redis | 127.0.0.1:6379 |

Listeners default to localhost; containers set `HOST=0.0.0.0` and publish
only the website on the host's loopback interface. Service connection
overrides are in `.env.example`; the website also supports `PORT`,
`CART_API_HOST`, `CART_API_PORT`, `ORDER_API_HOST`, and `ORDER_API_PORT`.
`ORDER_SERVICE_URL` is used by Cart Service for checkout.

## Run with Docker Compose

After creating your ignored `.env` file as described above:

```sh
docker build -t checkout-lab:local .
docker compose -f compose.yaml -f compose.apps.yaml up -d --wait
```

Open http://localhost:8080. Cart and Order communicate over the Compose
network using service names. The same image is reused with separate startup
commands for each application.

Stop the containerized setup with:

```sh
docker compose -f compose.yaml -f compose.apps.yaml down
```

## ECR image

The current node uses AMD64, so an ARM64 image built by default on an Apple
Silicon Mac will not match it. These are the commands used for the current
image (the repository already exists):

```sh
aws ecr get-login-password --region ap-south-1 \
  | docker login --username AWS --password-stdin \
    946935221576.dkr.ecr.ap-south-1.amazonaws.com
docker buildx build --platform linux/amd64 --load \
  -t 946935221576.dkr.ecr.ap-south-1.amazonaws.com/checkout-lab:v1 .
docker push 946935221576.dkr.ecr.ap-south-1.amazonaws.com/checkout-lab:v1
```

ECR tags are immutable; use a new tag such as `v2` for a subsequent build,
and update Helm values accordingly. Credentials, state, saved plans, and
local Terraform working directories are excluded from Git and Docker builds.

## Terraform and Helm progress

```sh
terraform -chdir=infrastructure/terraform init
terraform -chdir=infrastructure/terraform validate
helm lint charts/checkout-lab
helm template checkout-lab charts/checkout-lab
```

Terraform state exists only in the original local workspace. A fresh clone
does not contain that state: do not apply from a clone without restoring
the state securely or completing a reviewed import plan. The saved binary
plans are also excluded. `.terraform.lock.hcl` is committed for reproducibility.
The AWS provider's `-generate-config-out` operation crashed during VPC import;
explicit resource definitions and reviewed import-only plans were used instead.

The last reviewed routing plan contained `10 to import, 0 to add, 0 to change,
0 to destroy`; those resources are now recorded in the original Terraform state.

`helm template` currently renders Services only; a successful Helm lint is
not evidence of a running Kubernetes application.

## Try the website

1. Add a Notebook. Change its quantity or remove an item. The server computes
   totals using integer paise and its own product prices.
2. Select **Reload cart**. Repeat reads show **Loaded from Redis cache**.
3. Wait over 30 seconds after the last database/cache-refill read and reload.
   The same cart loads from PostgreSQL, then refills Redis. Cache hits do not
   extend the TTL. The Cart Service terminal logs `cache_hit`, `cache_miss`,
   `database_read`, and `database_write`, with the cart ID.
4. Select **Create order**. Cart Service calls Order Service over HTTP, which
   saves an immutable item/price snapshot as a pending order. Purchased
   quantities are removed from the cart. The order ID appears under Your orders.
5. Upload a PDF or UTF-8 text document up to 1 MB. Its metadata and bytes are
   saved in the local PostgreSQL database. Use its download link to retrieve it.
6. Paste the order ID into **Find an order**. Its details and document link
   are retrieved from Order Service. A missing ID shows an error.
7. Refresh the page. Cart, orders, and documents reload from the backend.

Only the cart ID and a temporary checkout retry ID are kept in browser
storage. Use the same browser and origin to keep access to the same cart.
Clearing browser storage generates a new cart ID; it does not delete saved
database records. Earlier browser-only demo carts/orders are left untouched
but are not imported or displayed by the current application.

Checkout uses a stable request UUID, which also becomes the order ID. If a
response is lost, **Retry pending checkout** uses that UUID to avoid duplicate
orders. Keep retrying with the same reference; cart changes are disabled until
the result is resolved. A completed checkout replay does not clear a new cart.

## Request flow

```text
Browser :3000
  /api/cart/... -> website's local proxy -> Cart Service :3001
                                             |-> Redis cache (30-second TTL)
                                             |-> PostgreSQL carts
                                             |-> Order Service :3002 on checkout
  /order/...    -> website's local proxy -> Order Service :3002
                                             |-> PostgreSQL orders/documents
```

The proxy is for local development. Kubernetes Ingress will later route the
same paths to separate ClusterIP Services, and `ORDER_SERVICE_URL` will use
the internal Kubernetes service DNS name.

## API

| Method | Path | Purpose |
| --- | --- | --- |
| GET | Cart :3001 `/health` | Database/cache status |
| GET | `/api/cart/:cartId` | Cart and its data source |
| POST | `/api/cart/:cartId/items` | Add `{ "productId": "notebook", "quantity": 1 }` |
| PUT | `/api/cart/:cartId/items/:productId` | Set `{ "quantity": 2 }` |
| DELETE | `/api/cart/:cartId/items/:productId` | Remove an item |
| POST | `/api/cart/:cartId/checkout` | Create order with `{ "requestId": "a-v4-uuid" }` |
| GET | `/order/health` | Order database status |
| GET | `/order?cartId=...` | Latest 50 orders for a cart |
| GET | `/order/:orderId?cartId=...` | Find a saved order |
| PUT | `/order/:orderId/document?cartId=...&filename=invoice.txt` | Upload raw bytes as `application/octet-stream` |
| GET | `/order/:orderId/document?cartId=...` | Download the saved document |

Order Service also accepts `POST /order` from Cart Service with
`requestId`, `cartId`, and item IDs/quantities. It computes its own prices.
These learning APIs have no sign-in; a cart ID is a reference, not secure
authentication. Keep this setup on localhost until access controls are addressed.

## Checks and troubleshooting

With PostgreSQL and Redis running:

```sh
npm test
```

The tests start separate temporary service processes, use unique test carts,
exercise the real local database/cache, and delete only their own test rows.
They verify cart persistence, TTL expiry/refill, concurrent additions,
checkout retries, server totals, document round trips, invalid/oversized
uploads, and frontend request handling. They do not simulate a Razorpay
payment or AWS services. Frontend logic tests use a minimal DOM harness;
they are not full browser layout tests.

Useful checks:

```sh
docker compose ps
curl http://localhost:3001/health
curl http://localhost:3002/order/health
```

For cart failures, check Cart Service logs, PostgreSQL, and Redis. For checkout
failures, follow the order ID through both service logs and inspect
`ORDER_SERVICE_URL`. For document failures, check Order Service and the file
size/type. A 502 from the website usually means a backend is unavailable.

PostgreSQL row locks prevent concurrent cart writes from losing items.
Redis is disposable; cache failures fall back to PostgreSQL. Restart Cart
Service after restoring a dropped Redis connection. Cache reads and concurrent
writes can temporarily show an older cart until TTL expiry; cache consistency
still needs hardening before production. Tables are created automatically
on startup for this lab; production would use versioned migrations.

## Remaining instructor requirements

- Razorpay Test Mode and server-side payment verification (deferred).
- Payment event -> SQS -> worker -> SNS confirmed email notification.
- Private S3 documents with object keys in RDS instead of local database bytes.
- Complete Terraform management/ownership transfer for EKS, networking, and IAM.
- RDS and Redis in the VPC, replacing the local Docker dependencies.
- Helm Deployments with two replicas of each application and internal Service DNS.
- Workload IAM roles and AWS service access.
- ALB Ingress, DNS, HTTPS, pod replacement, and the full AWS demo logs.

## Stop and clean up

Stop `npm run dev` with Ctrl+C. Then stop PostgreSQL/Redis:

```sh
docker compose down
```

The PostgreSQL volume preserves carts, orders, and documents. Only when you
want to permanently delete that local lab data, use `docker compose down -v`.
Redis cache data is disposable. AWS resources already exist for this lab and
remain billable independently of local containers. Complete the Terraform/
CloudFormation ownership migration before defining the final AWS teardown
procedure; neither a blind `terraform destroy` nor deleting the existing
CloudFormation stacks is currently a complete or safe cleanup procedure.

## Files

- `public/`: shopping page and browser interactions
- `server.js`: website server and local API proxy
- `services/cart/server.js`: cart/cache/database flow and checkout caller
- `services/order/server.js`: pending orders and local documents
- `services/shared/catalog.js`: server-owned product catalog
- `compose.yaml`: PostgreSQL and Redis
- `compose.apps.yaml`: application containers and their connections
- `Dockerfile`: shared application image
- `infrastructure/eks-cluster.yaml`: original eksctl configuration (migration reference)
- `infrastructure/terraform/`: current Terraform definitions and import declarations
- `infrastructure/*.json`: existing AWS resource inventory for migration
- `charts/checkout-lab/`: partial Helm chart
- `scripts/dev.js`: starts/stops the three local Node.js processes
- `tests/local-flow.test.js`: local integration and frontend logic checks
