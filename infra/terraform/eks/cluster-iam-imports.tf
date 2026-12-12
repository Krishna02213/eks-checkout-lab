# Import blocks for the EKS cluster role and its policy attachments (adopt existing AWS resources).
import {
  to = aws_iam_role.cluster
  id = "eksctl-checkout-lab-cluster-ServiceRole-D3mRKrccZCIy"
}

import {
  to = aws_iam_role_policy_attachment.cluster["AmazonEKSClusterPolicy"]
  id = "eksctl-checkout-lab-cluster-ServiceRole-D3mRKrccZCIy/arn:aws:iam::aws:policy/AmazonEKSClusterPolicy"
}

import {
  to = aws_iam_role_policy_attachment.cluster["AmazonEKSVPCResourceController"]
  id = "eksctl-checkout-lab-cluster-ServiceRole-D3mRKrccZCIy/arn:aws:iam::aws:policy/AmazonEKSVPCResourceController"
}
