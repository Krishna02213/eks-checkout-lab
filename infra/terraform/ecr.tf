# ECR = private Docker image registry. CI pushes images here; EKS nodes pull from here.
resource "aws_ecr_repository" "app" {
  name = "checkout-lab"
  # A tag can never be overwritten, so sha-<commit> always means the same image.
  image_tag_mutability = "IMMUTABLE"

  image_scanning_configuration {
    # Scan every pushed image for known vulnerabilities.
    scan_on_push = true
  }
}
