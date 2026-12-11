# Demo runbook

Site: https://krishnasenportfolio.win · Run `aws login` first.

```sh
k() { kubectl --context checkout-lab -n checkout-lab "$@"; }
```

## 1. Cart → Redis → RDS

1. Add an item on the site. Copy the cart ID (Your cart → Cart reference).
2. Click **Reload cart** twice: first `PostgreSQL`, then `Redis` (cache hit).
3. Expire the key (or wait 30 s for the TTL):

   ```sh
   k exec deploy/checkout-lab-cart -- node -e "const {createClient}=require('redis');const c=createClient({url:process.env.REDIS_URL});c.connect().then(()=>c.del('cart:CART_ID')).then(r=>{console.log('deleted',r);process.exit(0)})"
   ```

4. **Reload cart**: loads from `PostgreSQL` again, items still there.
5. Logs: `k logs -l app.kubernetes.io/component=cart --tail=50 | grep -E 'cache_hit|cache_miss'`

## 2. Checkout → payment → RDS → SQS → SNS

1. **Create order** → **Pay now (test mode)** → **Pay**.
2. The Order trace panel shows: RDS paid → SQS message ID → SNS message ID.
3. Logs for the same order ID:

   ```sh
   k logs -l app.kubernetes.io/component=order --tail=100 | grep -E 'order_created|payment_verified|order_event_queued'
   k logs deploy/checkout-lab-worker --tail=30 | grep notification_sent
   ```

4. Show the "Order paid" email in the inbox.

## 3. Order document (S3)

1. Upload a `.txt` or `.pdf` on the order → **Download** it.
2. Logs: `k logs -l app.kubernetes.io/component=order --tail=50 | grep document_`

## 4. Pod replacement

Delete a **cart or order** pod (2 replicas each). The website has 1 replica, so don't delete that pod.

```sh
k get pods
k delete pod $(k get pods -l app.kubernetes.io/component=order -o name | head -1 | cut -d/ -f2)
k get pods -w      # new pod Running in ~10 s; Ctrl+C
```

Refresh the site during this. It stays up: rehearsed with 378 requests and 0 failures.
