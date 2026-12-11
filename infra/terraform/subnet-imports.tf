# Import blocks for the existing 6 subnets (adopt, do not create).
import {
  to = aws_subnet.public_b
  id = "subnet-03082803e5fb55f5f"
}

import {
  to = aws_subnet.public_c
  id = "subnet-03834baf4f2f092fc"
}

import {
  to = aws_subnet.private_a
  id = "subnet-09464728019affcc1"
}

import {
  to = aws_subnet.private_b
  id = "subnet-0ad35c762b7f9903c"
}

import {
  to = aws_subnet.public_a
  id = "subnet-0c90dfcfe1a059756"
}

import {
  to = aws_subnet.private_c
  id = "subnet-0eeb28d8178201c82"
}
