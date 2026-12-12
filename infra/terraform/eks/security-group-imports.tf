# Import blocks for the existing security groups (adopt, do not create).
import {
  to = aws_security_group.control_plane
  id = "sg-0670bb2b9ea5b0c9a"
}

import {
  to = aws_security_group.shared_nodes
  id = "sg-023b58d071685f2c1"
}
