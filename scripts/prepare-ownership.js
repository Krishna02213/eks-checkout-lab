// Read-only preparation: writes local templates; never updates or deletes a stack.
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const assert = require('node:assert/strict');
const root = path.resolve(__dirname, '..');
const region = 'ap-south-1';
const stacks = ['eksctl-checkout-lab-nodegroup-app-workers-v2', 'eksctl-checkout-lab-cluster'];
function aws(args) {
  return JSON.parse(execFileSync('aws', [...args, '--region', region, '--output', 'json'], { encoding: 'utf8' }));
}
assert.equal(aws(['sts', 'get-caller-identity']).Account, '946935221576');
const state = JSON.parse(execFileSync('terraform', ['-chdir=' + path.join(root, 'infrastructure/terraform'), 'show', '-json'], { encoding: 'utf8' }));
const managed = state.values.root_module.resources.filter(resource => resource.mode === 'managed');
const dir = path.join(root, '.migration');
fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
function save(name, data) { fs.writeFileSync(path.join(dir, name), JSON.stringify(data, null, 2) + '\n', { mode: 0o600 }); }
const report = { account: '946935221576', region, preparedAt: new Date().toISOString(), stacks: [] };
for (const name of stacks) {
  const stack = aws(['cloudformation', 'describe-stacks', '--stack-name', name]).Stacks[0];
  assert.ok(['CREATE_COMPLETE', 'UPDATE_COMPLETE'].includes(stack.StackStatus), `${name} must be stable`);
  const fetched = aws(['cloudformation', 'get-template', '--stack-name', name, '--template-stage', 'Original']).TemplateBody;
  const original = typeof fetched === 'string' ? JSON.parse(fetched) : fetched;
  const resources = aws(['cloudformation', 'list-stack-resources', '--stack-name', name]).StackResourceSummaries;
  assert.equal(resources.length, Object.keys(original.Resources).length, 'Unexpected resource inventory');
  const inventory = [];
  for (const resource of resources) {
    assert.equal(resource.ResourceStatus.endsWith('_COMPLETE'), true);
    const physical = resource.PhysicalResourceId;
    const match = managed.find(item => {
      const v = item.values;
      if (v.id === physical) return true;
      if (resource.ResourceType === 'AWS::EKS::Nodegroup' && item.type === 'aws_eks_node_group') return `${v.cluster_name}/${v.node_group_name}` === physical;
      if (resource.ResourceType === 'AWS::EC2::Route' && item.type === 'aws_route') return `${v.route_table_id}|${v.destination_cidr_block}` === physical;
      // Terraform's internet-gateway resource manages the VPC attachment too.
      if (resource.ResourceType === 'AWS::EC2::VPCGatewayAttachment' && item.type === 'aws_internet_gateway') return `IGW|${v.vpc_id}` === physical;
      return false;
    });
    assert.ok(match, `Missing Terraform ownership: ${name}/${resource.LogicalResourceId} (${physical})`);
    inventory.push({ logicalId: resource.LogicalResourceId, type: resource.ResourceType, physicalId: physical, terraform: match.address });
  }
  const retain = structuredClone(original);
  retain.Metadata = { ...retain.Metadata, AWSToolsMetrics: { ...retain.Metadata?.AWSToolsMetrics, AWSAgentToolkit: 'aws-cloudformation@3' } };
  for (const [id, resource] of Object.entries(retain.Resources)) {
    resource.DeletionPolicy = 'Retain';
    resource.UpdateReplacePolicy = 'Retain';
    resource.Metadata = { ...resource.Metadata, 'com.aws.cloudformation.Context': {
      why: 'Preserve the running lab resource while management transfers to its imported Terraform resource.',
      must: ['Retain physical resource when detaching the stack.', 'Keep all existing resource properties unchanged during ownership transfer.'],
    } };
    assert.deepEqual(resource.Properties, original.Resources[id].Properties);
    assert.deepEqual(resource.DependsOn, original.Resources[id].DependsOn);
    assert.equal(resource.Type, original.Resources[id].Type);
  }
  assert.deepEqual(retain.Outputs, original.Outputs);
  assert.ok(Buffer.byteLength(JSON.stringify(retain)) < 51200, 'Inline CloudFormation template limit exceeded');
  save(name + '.original.json', original);
  save(name + '.retain.json', retain);
  report.stacks.push({ name, status: stack.StackStatus, terminationProtection: stack.EnableTerminationProtection, resources: inventory });
  console.log(`${name}: ${inventory.length} resources mapped to Terraform; retain template prepared`);
}
save('review.json', report);
console.log('Prepared .migration/ templates and inventory. No AWS resource or stack was changed.');
