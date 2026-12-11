# Import blocks for the existing route tables and their subnet associations (adopt, do not create).
import {
  to = aws_route_table.private_b
  id = "rtb-06048987ef301b921"
}

import {
  to = aws_route_table_association.private_b
  id = "subnet-0ad35c762b7f9903c/rtb-06048987ef301b921"
}

import {
  to = aws_route_table.private_a
  id = "rtb-0f98760ef8be9f317"
}

import {
  to = aws_route_table_association.private_a
  id = "subnet-09464728019affcc1/rtb-0f98760ef8be9f317"
}

import {
  to = aws_route_table.private_c
  id = "rtb-0c6a395471cff78e1"
}

import {
  to = aws_route_table_association.private_c
  id = "subnet-0eeb28d8178201c82/rtb-0c6a395471cff78e1"
}

import {
  to = aws_route_table.public
  id = "rtb-0b282874ae2a84bdf"
}

import {
  to = aws_route_table_association.public_a
  id = "subnet-0c90dfcfe1a059756/rtb-0b282874ae2a84bdf"
}

import {
  to = aws_route_table_association.public_b
  id = "subnet-03082803e5fb55f5f/rtb-0b282874ae2a84bdf"
}

import {
  to = aws_route_table_association.public_c
  id = "subnet-03834baf4f2f092fc/rtb-0b282874ae2a84bdf"
}
