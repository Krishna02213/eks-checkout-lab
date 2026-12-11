// Prepares the cluster for the Helm deploy:
//   1. reads AWS details from Terraform outputs,
//   2. creates the namespace and the database-password Secret in Kubernetes,
//   3. writes helm/checkout-lab/values-aws.json (git-ignored) for Helm.
// Run by scripts/deploy-eks.js, or alone: node scripts/configure-eks.js
// execFileSync runs a command and waits for it (no shell, so no injection risk).
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
// Repository root (one folder up from scripts/).
const root = path.resolve(__dirname, '..');
// Folder holding the Terraform code and its local state.
const terraformDir = path.join(root, 'infra/terraform');
// Read one Terraform output as JSON (defined in infra/terraform/cloud-outputs.tf).
function tf(name) { return JSON.parse(execFileSync('terraform', [`-chdir=${terraformDir}`, 'output', '-json', name], { encoding: 'utf8' })); }
// lab_config = endpoints and names: RDS host, Redis URL, bucket, queue, topic, hostname...
const config = tf('lab_config');
// workload_role_arns = IAM role ARNs for the order, worker and load-balancer-controller pods.
const roles = tf('workload_role_arns');
// Kubernetes namespace to deploy into (checkout-lab).
const namespace = config.namespace;
// Create or update a Kubernetes object with "kubectl apply", passing it as JSON on stdin.
function apply(object) {
  // No credentials in shell arguments or on disk. Send the Secret directly to kubectl stdin.
  const output = execFileSync('kubectl', ['--context', 'checkout-lab', 'apply', '-f', '-'], { input: JSON.stringify(object), encoding: 'utf8' });
  console.log(output.trim());
}
// Step 1: make sure the namespace exists.
apply({ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } });
// Step 2: fetch the RDS password from AWS Secrets Manager (Terraform/RDS created and manage it).
const secretResult = JSON.parse(execFileSync('aws', ['secretsmanager', 'get-secret-value', '--secret-id', config.database_secret, '--region', config.region, '--output', 'json'], { encoding: 'utf8' }));
// The secret value is itself JSON: { "username": ..., "password": ... }.
const credentials = JSON.parse(secretResult.SecretString);
if (!credentials.password) throw new Error('The database secret has no password');
// Store it as the Kubernetes Secret "checkout-lab-db" (Secret data must be base64).
// deployments.yaml reads it into POSTGRES_PASSWORD.
apply({ apiVersion: 'v1', kind: 'Secret', type: 'Opaque', metadata: { name: 'checkout-lab-db', namespace }, data: { password: Buffer.from(credentials.password).toString('base64') } });
// CI deploys commit-SHA tags. Keep the deployed tag unless IMAGE_TAG overrides it,
// so a local run never rolls the cluster back to an older image.
function deployedTag() {
  try {
    // Ask Helm which values the live release uses and pick out image.tag.
    return JSON.parse(execFileSync('helm', ['get', 'values', 'checkout-lab', '-n', namespace, '--kube-context', 'checkout-lab', '-o', 'json'], { encoding: 'utf8' }))?.image?.tag;
  // No release yet (first install): fall through to the default.
  } catch { return undefined; }
}
// Priority: IMAGE_TAG env var -> tag currently deployed -> "v4".
const imageTag = process.env.IMAGE_TAG || deployedTag() || 'v4';
// Step 3: Helm values that override the empty defaults in values.yaml.
const values = {
  image: { tag: imageTag },
  // RDS connection (the password is NOT here; it is in the Secret).
  database: { host: config.database_host, port: config.database_port, name: config.database_name, user: config.database_user, ssl: true },
  // ElastiCache Redis URL.
  redis: { url: config.redis_url },
  // S3 bucket, SQS queue and SNS topic.
  aws: { region: config.region, documentsBucket: config.documents_bucket, queueUrl: config.queue_url, topicArn: config.topic_arn },
  // IRSA: link the order and worker pods to their IAM roles.
  serviceAccounts: { order: { roleArn: roles.order }, worker: { roleArn: roles.worker } },
  // Turn on the public ALB with our domain and HTTPS certificate.
  ingress: { enabled: true, hostname: config.hostname, certificateArn: config.certificate_arn },
};
// Write the file Helm will use with --values.
fs.writeFileSync(path.join(root, 'helm/checkout-lab/values-aws.json'), JSON.stringify(values, null, 2)+'\n');
console.log('AWS Helm settings prepared. The database password was not written to a file.');
