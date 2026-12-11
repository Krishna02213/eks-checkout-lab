const { execFileSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const tfDir = path.join(root, 'infrastructure/terraform');
const roles = JSON.parse(execFileSync('terraform', [`-chdir=${tfDir}`, 'output', '-json', 'workload_role_arns'], { encoding: 'utf8' }));
function run(command, args) { execFileSync(command, args, { cwd: root, stdio: 'inherit' }); }
run(process.execPath, ['scripts/configure-eks.js']);
run('helm', ['repo', 'add', 'eks', 'https://aws.github.io/eks-charts', '--force-update']);
run('helm', ['repo', 'update', 'eks']);
run('helm', ['upgrade', '--install', 'aws-load-balancer-controller', 'eks/aws-load-balancer-controller',
  '--version', '3.7.1', '--namespace', 'kube-system', '--kube-context', 'checkout-lab',
  '--set', 'clusterName=checkout-lab', '--set', 'region=ap-south-1', '--set', 'vpcId=vpc-070a65c09d9961a58',
  // Preserve the webhook CA/certificate across upgrades; existing pods may
  // still serve the old certificate while the webhook trusts a newly generated CA.
  '--set', 'keepTLSSecret=true',
  '--set', 'serviceAccount.name=aws-load-balancer-controller',
  '--set', `serviceAccount.annotations.eks\\.amazonaws\\.com/role-arn=${roles.controller}`,
  '--wait', '--timeout', '5m']);
run('helm', ['upgrade', '--install', 'checkout-lab', 'charts/checkout-lab', '--namespace', 'checkout-lab',
  '--kube-context', 'checkout-lab', '--values', 'charts/checkout-lab/values-aws.json', '--wait', '--timeout', '10m']);
run('kubectl', ['--context', 'checkout-lab', '-n', 'checkout-lab', 'get', 'pods,services,ingress']);
