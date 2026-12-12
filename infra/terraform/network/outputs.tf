# Values other stacks read with terraform_remote_state (eks, rds, elasticache).
output "region" {
  value = "ap-south-1"
}

output "vpc_id" {
  value = aws_vpc.main.id
}

# Order a, b, c. EKS nodes run here.
output "public_subnet_ids" {
  value = [aws_subnet.public_a.id, aws_subnet.public_b.id, aws_subnet.public_c.id]
}

# Order a, b, c. RDS and Redis run here.
output "private_subnet_ids" {
  value = [aws_subnet.private_a.id, aws_subnet.private_b.id, aws_subnet.private_c.id]
}
