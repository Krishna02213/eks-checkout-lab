# Firewall for the database.
resource "aws_security_group" "database" {
  name_prefix = "${local.lab_name}-database-"
  description = "Private database access from EKS workloads"
  vpc_id      = local.vpc_id
  tags        = { Name = "${local.lab_name}-database" }
}

# Inbound: only from EKS pods/nodes (cluster security group), only on 5432.
resource "aws_vpc_security_group_ingress_rule" "database" {
  security_group_id            = aws_security_group.database.id
  referenced_security_group_id = local.cluster_security_group_id
  from_port                    = 5432
  to_port                      = 5432
  ip_protocol                  = "tcp"
  description                  = "EKS pods to database"
}

# Outbound: allowed anywhere.
resource "aws_vpc_security_group_egress_rule" "database" {
  security_group_id = aws_security_group.database.id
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
  # AWS creates the password and stores it in Secrets Manager (the CI pipeline reads it from there).
  manage_master_user_password = true
  db_subnet_group_name        = aws_db_subnet_group.app.name
  vpc_security_group_ids      = [aws_security_group.database.id]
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
