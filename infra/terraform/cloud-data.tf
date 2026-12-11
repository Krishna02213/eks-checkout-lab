# Shared values: name prefix, the 3 private subnets, and the ports of Postgres and Redis.
locals {
  lab_name        = "checkout-lab"
  private_subnets = [aws_subnet.private_a.id, aws_subnet.private_b.id, aws_subnet.private_c.id]
  datastore_ports = { database = 5432, redis = 6379 }
}

# One firewall for the database and one for Redis (for_each over datastore_ports).
resource "aws_security_group" "datastore" {
  for_each    = local.datastore_ports
  name_prefix = "${local.lab_name}-${each.key}-"
  description = "Private ${each.key} access from EKS workloads"
  vpc_id      = aws_vpc.main.id
  tags        = { Name = "${local.lab_name}-${each.key}" }
}

# Inbound: only from EKS pods/nodes (cluster security group), only on 5432 or 6379.
resource "aws_vpc_security_group_ingress_rule" "datastore" {
  for_each                     = local.datastore_ports
  security_group_id            = aws_security_group.datastore[each.key].id
  referenced_security_group_id = aws_eks_cluster.main.vpc_config[0].cluster_security_group_id
  from_port                    = each.value
  to_port                      = each.value
  ip_protocol                  = "tcp"
  description                  = "EKS pods to ${each.key}"
}

# Outbound: allowed anywhere.
resource "aws_vpc_security_group_egress_rule" "datastore" {
  for_each          = local.datastore_ports
  security_group_id = aws_security_group.datastore[each.key].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

# RDS may only be placed in the private subnets.
resource "aws_db_subnet_group" "app" {
  name       = "${local.lab_name}-database"
  subnet_ids = local.private_subnets
}

# RDS PostgreSQL database for carts and orders.
resource "aws_db_instance" "app" {
  identifier     = "${local.lab_name}-db"
  engine         = "postgres"
  engine_version = "18.3"
  # Smallest ARM instance; 20 GB gp3 disk, encrypted.
  instance_class    = "db.t4g.micro"
  allocated_storage = 20
  storage_type      = "gp3"
  storage_encrypted = true
  db_name           = "checkout_lab"
  username          = "checkout_lab"
  # AWS creates the password and stores it in Secrets Manager (configure-eks.js reads it from there).
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.app.name
  vpc_security_group_ids      = [aws_security_group.datastore["database"].id]
  # No public IP; only reachable inside the VPC.
  publicly_accessible = false
  # Single copy, 1-day backups, no final snapshot, easy to delete: lab settings, not production.
  multi_az                   = false
  backup_retention_period    = 1
  deletion_protection        = false
  skip_final_snapshot        = true
  auto_minor_version_upgrade = true
  apply_immediately          = true
  tags                       = { Name = "${local.lab_name}-db", Purpose = "learning-lab" }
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
  security_group_ids         = [aws_security_group.datastore["redis"].id]
  automatic_failover_enabled = false
  multi_az_enabled           = false
  # Encrypted on disk and in transit; TLS is required (hence rediss:// in the URL).
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  apply_immediately          = true
  tags                       = { Name = "${local.lab_name}-cache", Purpose = "learning-lab" }
}
