# Read by the iam stack (CI push permission).
output "repository_arn" {
  value = aws_ecr_repository.app.arn
}

output "repository_url" {
  value = aws_ecr_repository.app.repository_url
}
