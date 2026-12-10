resource "aws_ecr_repository" "app" {
  name                 = "checkout-lab"
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    scan_on_push = true
  }
}
