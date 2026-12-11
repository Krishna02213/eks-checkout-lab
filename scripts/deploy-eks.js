// Full manual deploy to EKS (CI only does the image upgrade; this does everything):
//   1. configure-eks.js (namespace, DB Secret, values-aws.json),
//   2. install/upgrade the AWS Load Balancer Controller,
//   3. install/upgrade the app's Helm chart.
// Run: node scripts/deploy-eks.js
const { execFileSync } = require('node:child_process');
const path = require('node:path');
// Repository root and Terraform folder.
const root = path.resolve(__dirname, '..');
const tfDir = path.join(root, 'infra/terraform');
// IAM role ARNs from Terraform; we need the controller's role below.
const roles = JSON.parse(execFileSync('terraform', [`-chdir=${tfDir}`, 'output', '-json', 'workload_role_arns'], { encoding: 'utf8' }));
// Helper: run a command from the repo root and show its output live; throws (stops) on failure.
function run(command, args) { execFileSync(command, args, { cwd: root, stdio: 'inherit' }); }
// Step 1: run configure-eks.js with the same Node binary.
run(process.execPath, ['scripts/configure-eks.js']);
// Step 2a: add/refresh AWS's official Helm chart repository ("eks").
run('helm', ['repo', 'add', 'eks', 'https://aws.github.io/eks-charts', '--force-update']);
run('helm', ['repo', 'update', 'eks']);
// Step 2b: install the AWS Load Balancer Controller into kube-system.
// It watches Ingress objects and creates/updates the real ALB in AWS.
run('helm', ['upgrade', '--install', 'aws-load-balancer-controller', 'eks/aws-load-balancer-controller',
  // Pinned chart version, target namespace and cluster context.
  '--version', '3.7.1', '--namespace', 'kube-system', '--kube-context', 'checkout-lab',
  // Which cluster, region and VPC the controller manages.
  '--set', 'clusterName=checkout-lab', '--set', 'region=ap-south-1', '--set', 'vpcId=vpc-070a65c09d9961a58',
  // Preserve the webhook CA/certificate across upgrades; existing pods may
  // still serve the old certificate while the webhook trusts a newly generated CA.
  '--set', 'keepTLSSecret=true',
  // Service account name, annotated with its IAM role (IRSA) so it may manage ALBs.
  '--set', 'serviceAccount.name=aws-load-balancer-controller',
  '--set', `serviceAccount.annotations.eks\\.amazonaws\\.com/role-arn=${roles.controller}`,
  // Wait until the controller is running (max 5 minutes).
  '--wait', '--timeout', '5m']);
// Step 3: install/upgrade our app chart with the generated AWS values; wait up to 10 minutes for Ready pods.
run('helm', ['upgrade', '--install', 'checkout-lab', 'helm/checkout-lab', '--namespace', 'checkout-lab',
  '--kube-context', 'checkout-lab', '--values', 'helm/checkout-lab/values-aws.json', '--wait', '--timeout', '10m']);
// Print the pods, services and ingress that now exist.
run('kubectl', ['--context', 'checkout-lab', '-n', 'checkout-lab', 'get', 'pods,services,ingress']);
