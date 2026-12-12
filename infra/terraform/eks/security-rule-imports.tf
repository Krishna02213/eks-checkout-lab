# Import blocks for the existing firewall rules (adopt, do not create).
import {
  to = aws_vpc_security_group_ingress_rule.nodes_self
  id = "sgr-0f856dcd50f3b6476"
}

import {
  to = aws_vpc_security_group_egress_rule.control_plane_outbound
  id = "sgr-087faa42ec563699c"
}

import {
  to = aws_vpc_security_group_ingress_rule.managed_to_shared
  id = "sgr-0bf396afecfbbd6cc"
}

import {
  to = aws_vpc_security_group_egress_rule.shared_nodes_outbound
  id = "sgr-0e70b0003ac2fa992"
}

import {
  to = aws_vpc_security_group_ingress_rule.shared_to_managed
  id = "sgr-0e5ac2af33abea483"
}
