# topic_arn is copied into helm/checkout-lab/values.yaml; the iam stack reads kms_key_arn.
output "topic_arn" {
  value = aws_sns_topic.orders.arn
}

output "kms_key_arn" {
  value = aws_kms_key.notifications.arn
}
