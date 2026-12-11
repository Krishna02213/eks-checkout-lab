locals {
  lab_name        = "checkout-lab"
  private_subnets = [aws_subnet.private_a.id, aws_subnet.private_b.id, aws_subnet.private_c.id]
  datastore_ports = { database = 5432, redis = 6379 }
}

resource "aws_security_group" "datastore" {
  for_each    = local.datastore_ports
  name_prefix = "${local.lab_name}-${each.key}-"
  description = "Private ${each.key} access from EKS workloads"
  vpc_id      = aws_vpc.main.id
  tags        = { Name = "${local.lab_name}-${each.key}" }
}

resource "aws_vpc_security_group_ingress_rule" "datastore" {
  for_each                     = local.datastore_ports
  security_group_id            = aws_security_group.datastore[each.key].id
  referenced_security_group_id = aws_eks_cluster.main.vpc_config[0].cluster_security_group_id
  from_port                    = each.value
  to_port                      = each.value
  ip_protocol                  = "tcp"
  description                  = "EKS pods to ${each.key}"
}

resource "aws_vpc_security_group_egress_rule" "datastore" {
  for_each          = local.datastore_ports
  security_group_id = aws_security_group.datastore[each.key].id
  cidr_ipv4         = "0.0.0.0/0"
  ip_protocol       = "-1"
}

resource "aws_db_subnet_group" "app" {
  name       = "${local.lab_name}-database"
  subnet_ids = local.private_subnets
}

resource "aws_db_instance" "app" {
  identifier                  = "${local.lab_name}-db"
  engine                      = "postgres"
  engine_version              = "18.3"
  instance_class              = "db.t4g.micro"
  allocated_storage           = 20
  storage_type                = "gp3"
  storage_encrypted           = true
  db_name                     = "checkout_lab"
  username                    = "checkout_lab"
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.app.name
  vpc_security_group_ids      = [aws_security_group.datastore["database"].id]
  publicly_accessible         = false
  multi_az                    = false
  backup_retention_period     = 1
  deletion_protection         = false
  skip_final_snapshot         = true
  auto_minor_version_upgrade  = true
  apply_immediately           = true
  tags                        = { Name = "${local.lab_name}-db", Purpose = "learning-lab" }
}

resource "aws_elasticache_subnet_group" "app" {
  name       = "${local.lab_name}-cache"
  subnet_ids = local.private_subnets
}

resource "aws_elasticache_replication_group" "cart" {
  replication_group_id       = "${local.lab_name}-cache"
  description                = "Short TTL cart cache backed by RDS"
  engine                     = "redis"
  engine_version             = "7.1"
  node_type                  = "cache.t4g.micro"
  num_cache_clusters         = 1
  parameter_group_name       = "default.redis7"
  port                       = 6379
  subnet_group_name          = aws_elasticache_subnet_group.app.name
  security_group_ids         = [aws_security_group.datastore["redis"].id]
  automatic_failover_enabled = false
  multi_az_enabled           = false
  at_rest_encryption_enabled = true
  transit_encryption_enabled = true
  transit_encryption_mode    = "required"
  apply_immediately          = true
  tags                       = { Name = "${local.lab_name}-cache", Purpose = "learning-lab" }
}
