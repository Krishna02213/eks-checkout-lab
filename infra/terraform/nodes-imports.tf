# Import blocks for the node role's policy attachments (adopt existing AWS resources into state, do not create).
import {
  to = aws_iam_role.nodes
  id = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw"
}
import {
  to = aws_launch_template.nodes
  id = "lt-0db408d5d64553803"
}
import {
  to = aws_eks_node_group.workers
  id = "checkout-lab:app-workers-v2"
}
import {
  to = aws_iam_role_policy_attachment.nodes["AmazonSSMManagedInstanceCore"]
  id = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw/arn:aws:iam::aws:policy/AmazonSSMManagedInstanceCore"
}
import {
  to = aws_iam_role_policy_attachment.nodes["AmazonEKS_CNI_Policy"]
  id = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw/arn:aws:iam::aws:policy/AmazonEKS_CNI_Policy"
}
import {
  to = aws_iam_role_policy_attachment.nodes["AmazonEKSWorkerNodePolicy"]
  id = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw/arn:aws:iam::aws:policy/AmazonEKSWorkerNodePolicy"
}
import {
  to = aws_iam_role_policy_attachment.nodes["AmazonEC2ContainerRegistryPullOnly"]
  id = "eksctl-checkout-lab-nodegroup-app--NodeInstanceRole-8BHkANidiEPw/arn:aws:iam::aws:policy/AmazonEC2ContainerRegistryPullOnly"
}
