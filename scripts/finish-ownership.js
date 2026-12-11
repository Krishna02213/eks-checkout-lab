// Execute the reviewed ownership transfer. Physical AWS resources are retained.
// This is not lab cleanup: it removes only the old CloudFormation stack records.
const { execFileSync, spawnSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
process.chdir(root);
const region = 'ap-south-1';
const read = name => JSON.parse(fs.readFileSync(path.join(root, '.migration', name), 'utf8'));
const save = (name, value) => fs.writeFileSync(path.join(root, '.migration', name), JSON.stringify(value, null, 2) + '\n', { mode: 0o600 });
function aws(args) {
  const output = execFileSync('aws', [...args, '--region', region, '--output', 'json'], { encoding: 'utf8', timeout: 1200000 });
  return output.trim() ? JSON.parse(output) : null;
}
function template(name) {
  const body = aws(['cloudformation', 'get-template', '--stack-name', name, '--template-stage', 'Original']).TemplateBody;
  return typeof body === 'string' ? JSON.parse(body) : body;
}
function inventory(name) {
  return aws(['cloudformation', 'list-stack-resources', '--stack-name', name]).StackResourceSummaries
    .map(r => ({ logicalId: r.LogicalResourceId, physicalId: r.PhysicalResourceId })).sort((a, b) => a.logicalId.localeCompare(b.logicalId));
}
const allowed = new Set(['DeletionPolicy', 'UpdateReplacePolicy', 'Metadata']);
function reviewChangeSet(set) {
  // Property-level evaluation removes conservative dynamic-reference flags.
  const change = aws(['cloudformation', 'describe-change-set', '--change-set-name', set.id, '--include-property-values']);
  assert.equal(change.Status, 'CREATE_COMPLETE');
  assert.equal(change.ExecutionStatus, 'AVAILABLE');
  assert.equal(change.Changes.length, set.expectedResources);
  for (const item of change.Changes) {
    const r = item.ResourceChange;
    assert.equal(r.Action, 'Modify');
    assert.equal(r.Replacement, 'False', `Replacement proposed for ${r.LogicalResourceId}`);
    assert.ok(r.Scope.every(scope => allowed.has(scope)), `Property change proposed for ${r.LogicalResourceId}`);
    assert.ok(r.Details.every(d => allowed.has(d.Target.Attribute) && d.Target.RequiresRecreation === 'Never'));
  }
  return change;
}
function assertRetained(name) {
  const live = template(name);
  for (const [id, r] of Object.entries(live.Resources)) {
    assert.equal(r.DeletionPolicy, 'Retain', `${name}/${id} is not retained`);
    assert.equal(r.UpdateReplacePolicy, 'Retain');
  }
  return live;
}
function assertNoConsumers(stack) {
  for (const output of stack.Outputs || []) {
    if (!output.ExportName) continue;
    const response = spawnSync('aws', ['cloudformation', 'list-imports', '--export-name', output.ExportName,
      '--region', region, '--output', 'json'], { encoding: 'utf8' });
    if (response.status !== 0) {
      assert.ok(response.stderr.includes('is not imported by any stack'), response.stderr);
    } else assert.equal(JSON.parse(response.stdout).Imports.length, 0, `Export still has consumers: ${output.ExportName}`);
  }
}
assert.equal(aws(['sts', 'get-caller-identity']).Account, '946935221576');
const manifest = read('review.json');
const sets = read('change-sets.json');
assert.deepEqual(sets.map(s => s.stack), ['eksctl-checkout-lab-nodegroup-app-workers-v2', 'eksctl-checkout-lab-cluster']);
// Check both proposed updates before any live change.
for (const set of sets) {
  reviewChangeSet(set);
  assert.deepEqual(template(set.stack), read(set.stack + '.original.json'), 'Template changed since preparation');
}
const state = execFileSync('terraform', ['-chdir=infrastructure/terraform', 'state', 'pull'], { encoding: 'utf8' });
fs.writeFileSync(path.join(root, '.migration', 'terraform-before-transfer.tfstate'), state, { mode: 0o600 });
console.log('State backed up locally. Applying retention-only updates; no resource replacements.');
for (const set of sets) {
  reviewChangeSet(set);
  aws(['cloudformation', 'execute-change-set', '--change-set-name', set.id]);
  console.log(`Waiting for retention update: ${set.stack}`);
  aws(['cloudformation', 'wait', 'stack-update-complete', '--stack-name', set.stack]);
  assertRetained(set.stack);
}
for (const set of sets) {
  const expected = manifest.stacks.find(s => s.name === set.stack).resources
    .map(r => ({ logicalId: r.logicalId, physicalId: r.physicalId })).sort((a, b) => a.logicalId.localeCompare(b.logicalId));
  assert.deepEqual(inventory(set.stack), expected, 'Physical resource identity changed');
  assertRetained(set.stack);
  const stack = aws(['cloudformation', 'describe-stacks', '--stack-name', set.stack]).Stacks[0];
  assert.equal(stack.StackStatus, 'UPDATE_COMPLETE');
  assertNoConsumers(stack);
  // Every resource has just been checked for Retain. Removing this stack record
  // detaches management; it does not delete the cluster, worker or networking.
  console.log(`Detaching stack record, retaining every physical resource: ${set.stack}`);
  aws(['cloudformation', 'update-termination-protection', '--stack-name', set.stack, '--no-enable-termination-protection']);
  aws(['cloudformation', 'delete-stack', '--stack-name', set.stack]);
  aws(['cloudformation', 'wait', 'stack-delete-complete', '--stack-name', set.stack]);
  const resources = aws(['cloudformation', 'list-stack-resources', '--stack-name', stack.StackId]).StackResourceSummaries;
  assert.equal(resources.length, expected.length);
  assert.ok(resources.every(r => r.ResourceStatus === 'DELETE_SKIPPED'), 'A resource was not retained');
  save(set.stack + '.detached.json', { stackId: stack.StackId, resources });
  assert.equal(aws(['eks', 'describe-cluster', '--name', 'checkout-lab']).cluster.status, 'ACTIVE');
  assert.equal(aws(['eks', 'describe-nodegroup', '--cluster-name', 'checkout-lab', '--nodegroup-name', 'app-workers-v2']).nodegroup.status, 'ACTIVE');
}
execFileSync('kubectl', ['--context', 'checkout-lab', 'get', 'nodes'], { stdio: 'inherit' });
execFileSync('kubectl', ['--context', 'checkout-lab', '-n', 'checkout-lab', 'get', 'deployments,pods,ingress'], { stdio: 'inherit' });
console.log('Checking Terraform after transfer; this must report no changes.');
execFileSync('terraform', ['-chdir=infrastructure/terraform', 'plan', '-detailed-exitcode', '-no-color'], { stdio: 'inherit', timeout: 1200000 });
save('completed.json', { completedAt: new Date().toISOString(), stacks: sets.map(s => s.stack), retainedResources: 30, terraformPlan: 'no changes' });
console.log('Ownership transfer complete. All 30 resources retained; Terraform reports no changes.');
