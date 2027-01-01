import * as ec2 from '@aws-sdk/client-ec2';
import { ec2Inputs, type Ec2Operation } from '@awsome/shared';
import type { z } from 'zod';
import { defineOperation, type Operation } from '../../operation.ts';

type Input<Name extends Ec2Operation> = z.output<(typeof ec2Inputs)[Name]>;

/** EC2 commands take the checked input as it is, so an operation needs only its command. */
function define<Name extends Ec2Operation>(
  name: Name,
  Command: new (input: Input<Name>) => object,
): Operation {
  return defineOperation<Input<Name>>({
    kind: name.startsWith('Describe') ? 'read' : 'write',
    // Listed here only when ec2.integration.test.ts proves it. Keep docs/SUPPORT_MATRIX.md in step.
    status: 'supported',
    paginated: 'NextToken' in ec2Inputs[name].shape,
    timeoutMs: 15_000,
    input: ec2Inputs[name] as unknown as z.ZodType<Input<Name>>,
    run: (input, { clients, region, signal }) =>
      clients
        .ec2(region)
        .send(new Command(input) as ec2.DescribeVpcsCommand, { abortSignal: signal }),
  });
}

export const ec2Operations: Record<Ec2Operation, Operation> = {
  DescribeAvailabilityZones: define(
    'DescribeAvailabilityZones',
    ec2.DescribeAvailabilityZonesCommand,
  ),
  DescribeVpcs: define('DescribeVpcs', ec2.DescribeVpcsCommand),
  DescribeVpcAttribute: define('DescribeVpcAttribute', ec2.DescribeVpcAttributeCommand),
  CreateVpc: define('CreateVpc', ec2.CreateVpcCommand),
  ModifyVpcAttribute: define('ModifyVpcAttribute', ec2.ModifyVpcAttributeCommand),
  DeleteVpc: define('DeleteVpc', ec2.DeleteVpcCommand),
  DescribeSubnets: define('DescribeSubnets', ec2.DescribeSubnetsCommand),
  CreateSubnet: define('CreateSubnet', ec2.CreateSubnetCommand),
  ModifySubnetAttribute: define('ModifySubnetAttribute', ec2.ModifySubnetAttributeCommand),
  DeleteSubnet: define('DeleteSubnet', ec2.DeleteSubnetCommand),
  DescribeRouteTables: define('DescribeRouteTables', ec2.DescribeRouteTablesCommand),
  CreateRouteTable: define('CreateRouteTable', ec2.CreateRouteTableCommand),
  DeleteRouteTable: define('DeleteRouteTable', ec2.DeleteRouteTableCommand),
  CreateRoute: define('CreateRoute', ec2.CreateRouteCommand),
  DeleteRoute: define('DeleteRoute', ec2.DeleteRouteCommand),
  AssociateRouteTable: define('AssociateRouteTable', ec2.AssociateRouteTableCommand),
  DisassociateRouteTable: define('DisassociateRouteTable', ec2.DisassociateRouteTableCommand),
  DescribeInternetGateways: define('DescribeInternetGateways', ec2.DescribeInternetGatewaysCommand),
  CreateInternetGateway: define('CreateInternetGateway', ec2.CreateInternetGatewayCommand),
  AttachInternetGateway: define('AttachInternetGateway', ec2.AttachInternetGatewayCommand),
  DetachInternetGateway: define('DetachInternetGateway', ec2.DetachInternetGatewayCommand),
  DeleteInternetGateway: define('DeleteInternetGateway', ec2.DeleteInternetGatewayCommand),
  DescribeNatGateways: define('DescribeNatGateways', ec2.DescribeNatGatewaysCommand),
  CreateNatGateway: define('CreateNatGateway', ec2.CreateNatGatewayCommand),
  DeleteNatGateway: define('DeleteNatGateway', ec2.DeleteNatGatewayCommand),
  DescribeAddresses: define('DescribeAddresses', ec2.DescribeAddressesCommand),
  AllocateAddress: define('AllocateAddress', ec2.AllocateAddressCommand),
  ReleaseAddress: define('ReleaseAddress', ec2.ReleaseAddressCommand),
  DescribeSecurityGroups: define('DescribeSecurityGroups', ec2.DescribeSecurityGroupsCommand),
  DescribeSecurityGroupRules: define(
    'DescribeSecurityGroupRules',
    ec2.DescribeSecurityGroupRulesCommand,
  ),
  CreateSecurityGroup: define('CreateSecurityGroup', ec2.CreateSecurityGroupCommand),
  DeleteSecurityGroup: define('DeleteSecurityGroup', ec2.DeleteSecurityGroupCommand),
  AuthorizeSecurityGroupIngress: define(
    'AuthorizeSecurityGroupIngress',
    ec2.AuthorizeSecurityGroupIngressCommand,
  ),
  AuthorizeSecurityGroupEgress: define(
    'AuthorizeSecurityGroupEgress',
    ec2.AuthorizeSecurityGroupEgressCommand,
  ),
  RevokeSecurityGroupIngress: define(
    'RevokeSecurityGroupIngress',
    ec2.RevokeSecurityGroupIngressCommand,
  ),
  RevokeSecurityGroupEgress: define(
    'RevokeSecurityGroupEgress',
    ec2.RevokeSecurityGroupEgressCommand,
  ),
  DescribeNetworkAcls: define('DescribeNetworkAcls', ec2.DescribeNetworkAclsCommand),
  CreateNetworkAcl: define('CreateNetworkAcl', ec2.CreateNetworkAclCommand),
  DeleteNetworkAcl: define('DeleteNetworkAcl', ec2.DeleteNetworkAclCommand),
  CreateNetworkAclEntry: define('CreateNetworkAclEntry', ec2.CreateNetworkAclEntryCommand),
  ReplaceNetworkAclEntry: define('ReplaceNetworkAclEntry', ec2.ReplaceNetworkAclEntryCommand),
  DeleteNetworkAclEntry: define('DeleteNetworkAclEntry', ec2.DeleteNetworkAclEntryCommand),
  ReplaceNetworkAclAssociation: define(
    'ReplaceNetworkAclAssociation',
    ec2.ReplaceNetworkAclAssociationCommand,
  ),
  DescribeNetworkInterfaces: define(
    'DescribeNetworkInterfaces',
    ec2.DescribeNetworkInterfacesCommand,
  ),
  CreateTags: define('CreateTags', ec2.CreateTagsCommand),
  DeleteTags: define('DeleteTags', ec2.DeleteTagsCommand),
};
