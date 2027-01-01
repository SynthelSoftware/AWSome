import HelpPanel from '@cloudscape-design/components/help-panel';
import type { ComponentType } from 'react';
import { redirect } from 'react-router';
import type { ServiceDefinition } from '../index.ts';
import { page, resource } from '../page.ts';

const help = (
  <HelpPanel header={<h2>Virtual private cloud</h2>}>
    <p>
      A VPC is a private network in one Region. Subnets divide it, route tables direct its traffic,
      and security groups and network ACLs filter it.
    </p>
    <p>
      A subnet is public when its route table sends internet traffic to an internet gateway. The
      resource map of a VPC shows this for every subnet.
    </p>
    <h3>What the emulator does</h3>
    <p>
      Floci stores this setup. It filters traffic by security group only when{' '}
      <code>FLOCI_NETWORK_SECURITY_GROUP_ENFORCEMENT_ENABLED</code> is set.
    </p>
  </HelpPanel>
);

const lists = (pick: (pages: typeof import('./Lists.tsx')) => ComponentType) => async () => ({
  Component: pick(await import('./Lists.tsx')),
});
const details = (pick: (pages: typeof import('./Details.tsx')) => ComponentType) => async () => ({
  Component: pick(await import('./Details.tsx')),
});
const create = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Create.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Create.tsx')), help);
const edit = (
  path: string,
  title: string,
  pick: (pages: typeof import('./Edit.tsx')) => ComponentType,
) => page(path, title, async () => pick(await import('./Edit.tsx')));

export const vpc: ServiceDefinition = {
  id: 'vpc',
  name: 'VPC',
  description: 'Private networks',
  navigation: [
    { text: 'Your VPCs', href: '/vpc/vpcs' },
    { text: 'Subnets', href: '/vpc/subnets' },
    { text: 'Route tables', href: '/vpc/route-tables' },
    { text: 'Internet gateways', href: '/vpc/internet-gateways' },
    { text: 'Elastic IPs', href: '/vpc/elastic-ips' },
    { text: 'NAT gateways', href: '/vpc/nat-gateways' },
    { text: 'Security groups', href: '/vpc/security-groups' },
    { text: 'Network ACLs', href: '/vpc/network-acls' },
  ],
  routes: [
    { index: true, loader: () => redirect('/vpc/vpcs') },
    create('create-vpc', 'Create VPC', (pages) => pages.CreateVpc),
    create('create-subnet', 'Create subnet', (pages) => pages.CreateSubnet),
    create('create-route-table', 'Create route table', (pages) => pages.CreateRouteTable),
    create(
      'create-internet-gateway',
      'Create internet gateway',
      (pages) => pages.CreateInternetGateway,
    ),
    create('create-nat-gateway', 'Create NAT gateway', (pages) => pages.CreateNatGateway),
    create('create-security-group', 'Create security group', (pages) => pages.CreateSecurityGroup),
    create('create-network-acl', 'Create network ACL', (pages) => pages.CreateNetworkAcl),
    page(
      'elastic-ips',
      'Elastic IP addresses',
      async () => (await import('./Lists.tsx')).AddressList,
      help,
    ),
    page(
      'associate-address',
      'Associate Elastic IP address',
      async () => (await import('../ec2/Edit.tsx')).AssociateAddress,
    ),
    resource(
      'vpcs',
      'Your VPCs',
      help,
      'id',
      lists((pages) => pages.VpcList),
      details((pages) => pages.VpcDetail),
      [
        edit('dns', 'Edit DNS settings', (pages) => pages.EditDns),
        edit('tags', 'Edit tags', (pages) => pages.VpcTags),
      ],
    ),
    resource(
      'subnets',
      'Subnets',
      help,
      'id',
      lists((pages) => pages.SubnetList),
      details((pages) => pages.SubnetDetail),
      [
        edit('edit', 'Edit subnet settings', (pages) => pages.EditSubnet),
        edit('route-table', 'Edit route table association', (pages) => pages.SubnetRouteTable),
        edit('network-acl', 'Edit network ACL association', (pages) => pages.SubnetAcl),
        edit('tags', 'Edit tags', (pages) => pages.SubnetTags),
      ],
    ),
    resource(
      'route-tables',
      'Route tables',
      help,
      'id',
      lists((pages) => pages.RouteTableList),
      details((pages) => pages.RouteTableDetail),
      [
        page(
          'edit-routes',
          'Edit routes',
          async () => (await import('./EditRoutes.tsx')).EditRoutes,
        ),
        edit('tags', 'Edit tags', (pages) => pages.RouteTableTags),
      ],
    ),
    resource(
      'internet-gateways',
      'Internet gateways',
      help,
      'id',
      lists((pages) => pages.InternetGatewayList),
      details((pages) => pages.InternetGatewayDetail),
      [
        edit('attach', 'Attach to VPC', (pages) => pages.AttachGateway),
        edit('tags', 'Edit tags', (pages) => pages.InternetGatewayTags),
      ],
    ),
    resource(
      'nat-gateways',
      'NAT gateways',
      help,
      'id',
      lists((pages) => pages.NatGatewayList),
      details((pages) => pages.NatGatewayDetail),
      [edit('tags', 'Edit tags', (pages) => pages.NatGatewayTags)],
    ),
    resource(
      'security-groups',
      'Security groups',
      help,
      'id',
      lists((pages) => pages.SecurityGroupList),
      details((pages) => pages.SecurityGroupDetail),
      [
        page('edit-rules', 'Edit rules', async () => (await import('./EditRules.tsx')).EditRules),
        edit('tags', 'Edit tags', (pages) => pages.SecurityGroupTags),
      ],
    ),
    resource(
      'network-acls',
      'Network ACLs',
      help,
      'id',
      lists((pages) => pages.NetworkAclList),
      details((pages) => pages.NetworkAclDetail),
      [
        page(
          'edit-rules',
          'Edit rules',
          async () => (await import('./EditAclRules.tsx')).EditAclRules,
        ),
        edit('tags', 'Edit tags', (pages) => pages.NetworkAclTags),
      ],
    ),
  ],
};
