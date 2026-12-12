# Import blocks: tell Terraform these resources ALREADY EXIST in AWS (created earlier by eksctl/CloudFormation), so it adopts them into state instead of creating duplicates. "to" = Terraform address, "id" = real AWS ID.
import {
  to = aws_vpc.main
  id = "vpc-070a65c09d9961a58"
}
