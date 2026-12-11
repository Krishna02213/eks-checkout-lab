# CloudFormation to Terraform ownership transfer

Status: COMPLETE, verified on 11 December 2026. All 30 physical resources were
retained (30 DELETE_SKIPPED records). Both original stack records are
DELETE_COMPLETE, and the post-transfer Terraform plan reports no changes. EKS
remains ACTIVE, all six application pods are Ready, and the website, payment demo,
order lookup and existing S3 document are accessible over verified HTTPS. The
original failed node group was also deleted earlier.

The procedures below are a historical/recovery reference. Do not rerun the
preparation or execution scripts against the already completed migration.
Local evidence is in ignored `.migration/completed.json`, per-stack detached
resource inventories, original/retention templates, and change-set reviews.

Use account 946935221576 and ap-south-1. Preserve the running cluster, node group,
networking, IAM roles, application, database, and documents throughout transfer.
Do not use `eksctl delete cluster`, delete a stack without verified retention, or
run Terraform destroy as a migration shortcut.

## Preparation

```sh
node infra/legacy/cloudformation-migration/prepare-ownership.js
```

This performs read-only AWS queries, verifies the account, maps each stack
resource to local Terraform state, and writes original/retention templates plus
an inventory under ignored `.migration/` with restrictive filesystem modes.
It recognizes Terraform's equivalent identifiers for node groups and routes,
and the internet gateway's embedded VPC attachment. Any unmapped resource aborts
preparation. It changes no AWS resources or stacks.

Every generated resource receives `DeletionPolicy: Retain` and
`UpdateReplacePolicy: Retain`. Resource properties, dependencies and outputs
remain unchanged. Metadata documents the transfer constraint. These original
JSON templates have no embedded design context; the added context records the
existing migration intent rather than inventing new resource behavior.

AWS documents that Retain preserves a physical resource when its stack is
removed: https://docs.aws.amazon.com/AWSCloudFormation/latest/TemplateReference/aws-attribute-deletionpolicy.html
Retained resources remain billable and are then managed using their existing
Terraform imports.

## Validation before applying retention

- Parse and compare templates; confirm no resource Properties changed.
- Run cfn-lint on both `.retain.json` templates for ap-south-1.
- Run cfn-guard with `infra/legacy/cloudformation-migration/ownership-retain.guard`. These
  migration rules only check retention; they are not a full security audit.
- Validate templates through CloudFormation and create UPDATE change sets.
- Review every change: allow retention-policy/metadata changes only. Reject
  resource additions, removals, replacements, or property changes.
- Check each exported output's consumers. At preparation time, the only import
  is the node-group stack importing the cluster's ClusterSecurityGroupId.
- Confirm available CloudTrail management-event recording; if no durable trail
  is configured, document the reduced audit retention rather than creating one
  as part of this lab transfer.

Validation completed with cfn-lint 1.63.0 and the official cfn-guard 3.4.0 CLI
installed under ignored `.tools/`. Both templates have zero errors. The cluster
template has nine inherited warnings (six fixed availability zones and three
port fields ignored for all-protocol rules), matching the original template;
there are no new warnings. Both retention rules pass. AWS template validation
passes, and property-level change-set reviews show 30 retention/metadata updates
with zero additions, removals, property changes, or replacements.

No CloudTrail trails were configured in the account during the check. AWS
management-event history remains available, but durable trail retention was not
set up as part of this lab transfer.

The reviewed change-set identifiers are saved in ignored `.migration/change-sets.json`.
Run the guarded transfer batch from the original workspace:

```sh
node infra/legacy/cloudformation-migration/finish-ownership.js
```

This backs up Terraform state locally, rechecks the change sets, applies retention,
checks every deployed resource policy and physical identifier, detaches the node
stack before the cluster stack, verifies DELETE_SKIPPED for every resource, checks
EKS health, and requires a no-change Terraform plan. It does not tear down the lab.
If interrupted or a check fails, inspect the current state before retrying;
completed change sets must not be executed again.

## Apply retention, then detach ownership

1. Back up the current Terraform state outside Git. Execute only reviewed UPDATE
   change sets that add retention and metadata. Keep stack termination protection
   enabled during the retention updates.
2. Wait for both stacks to reach UPDATE_COMPLETE. Read their deployed templates
   again and verify every resource has both Retain policies. Re-check physical
   resource inventory and Terraform state.
3. Detach the node-group stack first. Immediately before removing its stack
   record, verify retention, disable only that stack's termination protection,
   and remove the stack. Inspect events: physical resources must be skipped and
   retained. Verify the node group is ACTIVE and the worker remains Ready.
4. Re-run `list-imports` for every exported cluster output. There must be no
   remaining consumers before detaching the cluster stack. If a new consumer is
   found, stop and investigate it.
5. Verify cluster retention once more, disable only its termination protection,
   and remove the cluster stack record. Do not proceed if any resource lacks
   Retain. Verify EKS remains ACTIVE, node Ready, all pods Ready, ALB healthy,
   and the existing order/document accessible.
6. Run a fresh full Terraform plan. It must report no changes. Confirm both
   CloudFormation stack records are DELETE_COMPLETE and no resource ownership
   was lost from Terraform state. Archive the migration evidence outside Git.
7. Update this document and the README to record completion, then commit/push.

Removing stack records with verified Retain policies is ownership transfer,
not cost cleanup. The physical resources stay running. Actual teardown is a
separate operation in `docs/cleanup.md` after instructor evidence is saved.
