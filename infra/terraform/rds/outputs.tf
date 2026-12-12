# Copied into helm/checkout-lab/values.yaml (database); the iam stack reads database_secret.
output "database_host" {
  value = aws_db_instance.app.address
}

output "database_port" {
  value = aws_db_instance.app.port
}

output "database_name" {
  value = aws_db_instance.app.db_name
}

output "database_user" {
  value = aws_db_instance.app.username
}

# Secrets Manager ARN of the RDS password (the ARN, not the password).
output "database_secret" {
  value = aws_db_instance.app.master_user_secret[0].secret_arn
}
