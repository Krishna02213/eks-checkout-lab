const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const terraformDir = path.join(root, 'infrastructure/terraform');
function tf(name) { return JSON.parse(execFileSync('terraform', [`-chdir=${terraformDir}`, 'output', '-json', name], { encoding: 'utf8' })); }
const config = tf('lab_config');
const roles = tf('workload_role_arns');
const namespace = config.namespace;
function apply(object) {
  // No credentials in shell arguments or on disk. Send the Secret directly to kubectl stdin.
  const output = execFileSync('kubectl', ['--context', 'checkout-lab', 'apply', '-f', '-'], { input: JSON.stringify(object), encoding: 'utf8' });
  console.log(output.trim());
}
apply({ apiVersion: 'v1', kind: 'Namespace', metadata: { name: namespace } });
const secretResult = JSON.parse(execFileSync('aws', ['secretsmanager', 'get-secret-value', '--secret-id', config.database_secret, '--region', config.region, '--output', 'json'], { encoding: 'utf8' }));
const credentials = JSON.parse(secretResult.SecretString);
if (!credentials.password) throw new Error('The database secret has no password');
apply({ apiVersion: 'v1', kind: 'Secret', type: 'Opaque', metadata: { name: 'checkout-lab-db', namespace }, data: { password: Buffer.from(credentials.password).toString('base64') } });
// CI deploys commit-SHA tags. Keep the deployed tag unless IMAGE_TAG overrides it,
// so a local run never rolls the cluster back to an older image.
function deployedTag() {
  try {
    return JSON.parse(execFileSync('helm', ['get', 'values', 'checkout-lab', '-n', namespace, '--kube-context', 'checkout-lab', '-o', 'json'], { encoding: 'utf8' }))?.image?.tag;
  } catch { return undefined; }
}
const imageTag = process.env.IMAGE_TAG || deployedTag() || 'v4';
const values = {
  image: { tag: imageTag },
  database: { host: config.database_host, port: config.database_port, name: config.database_name, user: config.database_user, ssl: true },
  redis: { url: config.redis_url },
  aws: { region: config.region, documentsBucket: config.documents_bucket, queueUrl: config.queue_url, topicArn: config.topic_arn },
  serviceAccounts: { order: { roleArn: roles.order }, worker: { roleArn: roles.worker } },
  ingress: { enabled: true, hostname: config.hostname, certificateArn: config.certificate_arn },
};
fs.writeFileSync(path.join(root, 'charts/checkout-lab/values-aws.json'), JSON.stringify(values, null, 2)+'\n');
console.log('AWS Helm settings prepared. The database password was not written to a file.');
