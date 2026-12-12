# Firewall for Redis.
resource "aws_security_group" "redis" {
  name_prefix = "${local.lab_name}-redis-"
  description = "Private redis access from EKS workloads"
  vpc_id      = local.vpc_id
  tags        = { Name = "${local.lab_name}-redis" }
}

# Inbound: only from EKS pods/nodes (cluster security group), only on 6379.
resource "aws_vpc_security_group_ingress_rule" "redis" {
  security_group_id            = aws_security_group.redis.id
  referenced_security_group_id = local.cluster_security_group_id
  from_port                    = 6379
  to_port                      = 6379
  ip_protocol                  = "tcp"
  description                  = "EKS pods to redis"
}

# Outbound: allowed anywhere.
resource "aws_vpc_security_group_egress_rule" "redis" {
  security_group_id = aws_security_group.redis.id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# Redis may only be placed in the private subnets.
resource "aws_elasticache_subnet_group" "app" {
  name       = "${local.lab_name}-cache"
  subnet_ids = local.private_subnets
}

# ElastiCache Redis: the cart cache.
resource "aws_elasticache_replication_group" "cart" {
  replication_group_id = "${local.lab_name}-cache"
  description          = "Short TTL cart cache backed by RDS"
  engine               = "redis"
  engine_version       = "7.1"
  node_type            = "cache.t4g.micro"
  # One node, no failover (lab).
  num_cache_clusters         = 1
  parameter_group_name       = "default.redis7"
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.app.name
  security_group_ids         = [aws_security_group.redis.id]
  automatic_failover_enabled = false
  multi_az_enabled           = false
  # Encrypted on disk and in transit; TLS is required (hence rediss:// in the URL).
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  apply_immediately          = true
  tags                       = { Name = "${local.lab_name}-cache", Purpose = "learning-lab" }
}
