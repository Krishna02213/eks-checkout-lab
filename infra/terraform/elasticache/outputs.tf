# Copied into helm/checkout-lab/values.yaml (redis.url). rediss:// = Redis over TLS.
output "redis_url" {
  value = "rediss://${aws_elasticache_replication_group.cart.primary_endpoint_address}:6379"
}
