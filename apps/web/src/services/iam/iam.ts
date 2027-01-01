import type { IamInput, IamOperation, IamOutputs } from '@awsome/shared';
import { useQuery } from '@tanstack/react-query';
import { ApiFailure, callAws } from '../../api.ts';

/** IAM is global. The server sends every call to us-east-1, as AWS does. */
export const iamRegion = 'us-east-1';

type Output<Name extends IamOperation> = Name extends keyof IamOutputs ? IamOutputs[Name] : object;

export function callIam<Name extends IamOperation>(
  operation: Name,
  input: IamInput<Name>,
  signal?: AbortSignal,
): Promise<Output<Name>> {
  return callAws<Output<Name>>('iam', operation, iamRegion, input, signal);
}

/** One change, kept as data so it can be checked, shown as a CLI command and run. */
export interface IamCommand {
  operation: IamOperation;
  input: object;
}
export const command = <Name extends IamOperation>(
  operation: Name,
  input: IamInput<Name>,
): IamCommand => ({ operation, input });

/** Runs changes one at a time and stops at the first failure. */
export async function runIam(commands: IamCommand[]) {
  for (const { operation, input } of commands) await callIam(operation, input as never);
}

type ListOperation = Extract<keyof IamOutputs, `List${string}` | 'GetGroup'>;

/** Filtering and sorting cover the whole list, so this follows every page of results. */
async function listAll<Name extends ListOperation, Item>(
  operation: Name,
  input: IamInput<Name>,
  pick: (page: IamOutputs[Name]) => Item[] | undefined,
  signal?: AbortSignal,
): Promise<Item[]> {
  const items: Item[] = [];
  let Marker: string | undefined;
  do {
    const page = (await callIam(
      operation,
      { ...input, ...(Marker && { Marker }) } as IamInput<Name>,
      signal,
    )) as IamOutputs[Name];
    items.push(...(pick(page) ?? []));
    Marker = page.IsTruncated ? page.Marker : undefined;
  } while (Marker);
  return items;
}

/** Every change may affect several lists, so a change refreshes everything under this key. */
export const iamKey = ['iam'];

/** `pick` must always be the same for one operation, because it is not part of the cache key. */
export function useIamList<Name extends ListOperation, Item>(
  operation: Name,
  input: IamInput<Name>,
  pick: (page: IamOutputs[Name]) => Item[] | undefined,
) {
  return useQuery({
    queryKey: [...iamKey, operation, 'all', input],
    queryFn: ({ signal }) => listAll(operation, input, pick, signal),
  });
}
export function useIam<Name extends IamOperation>(operation: Name, input: IamInput<Name>) {
  return useQuery({
    queryKey: [...iamKey, operation, input],
    queryFn: ({ signal }) => callIam(operation, input, signal),
  });
}

export const useUsers = () => useIamList('ListUsers', {}, ({ Users }) => Users);
export const useGroups = () => useIamList('ListGroups', {}, ({ Groups }) => Groups);
export const useRoles = () => useIamList('ListRoles', {}, ({ Roles }) => Roles);
export const usePolicies = () => useIamList('ListPolicies', {}, ({ Policies }) => Policies);
export const useMembers = (GroupName: string) =>
  useIamList('GetGroup', { GroupName }, ({ Users }) => Users);
export const useUserGroups = (UserName: string) =>
  useIamList('ListGroupsForUser', { UserName }, ({ Groups }) => Groups);

/** What can hold permissions. */
export interface Owner {
  kind: 'User' | 'Group' | 'Role';
  name: string;
}
/** { UserName: "…" }, { GroupName: "…" } or { RoleName: "…" } */
const whose = ({ kind, name }: Owner) => ({ [`${kind}Name`]: name });

export interface AttachedPolicy {
  PolicyName: string;
  PolicyArn: string;
}
export const useAttached = (owner: Owner) =>
  useIamList(
    `ListAttached${owner.kind}Policies`,
    whose(owner) as never,
    ({ AttachedPolicies }) => AttachedPolicies,
  );
export const useInline = (owner: Owner) =>
  useIamList(`List${owner.kind}Policies`, whose(owner) as never, ({ PolicyNames }) =>
    PolicyNames?.map((name) => ({ name })),
  );
export const useInlineDocument = (owner: Owner, PolicyName: string) =>
  useIam(`Get${owner.kind}Policy`, { ...whose(owner), PolicyName } as never);

export const attach = (owner: Owner, PolicyArn: string) =>
  command(`Attach${owner.kind}Policy`, { ...whose(owner), PolicyArn } as never);
export const detach = (owner: Owner, PolicyArn: string) =>
  command(`Detach${owner.kind}Policy`, { ...whose(owner), PolicyArn } as never);
export const putInline = (owner: Owner, PolicyName: string, PolicyDocument: string) =>
  command(`Put${owner.kind}Policy`, { ...whose(owner), PolicyName, PolicyDocument } as never);
export const deleteInline = (owner: Owner, PolicyName: string) =>
  command(`Delete${owner.kind}Policy`, { ...whose(owner), PolicyName } as never);

const ownerPaths = { User: 'users', Group: 'groups', Role: 'roles' };
export const ownerPath = ({ kind, name }: Owner) =>
  `/iam/${ownerPaths[kind]}/${encodeURIComponent(name)}`;
export const userPath = (name: string) => ownerPath({ kind: 'User', name });
export const groupPath = (name: string) => ownerPath({ kind: 'Group', name });
export const rolePath = (name: string) => ownerPath({ kind: 'Role', name });
export const policyPath = (arn: string) => `/iam/policies/${encodeURIComponent(arn)}`;

/** Policies AWS provides. Nobody can change them. */
export const isAwsManaged = (arn: string) => /^arn:[\w-]+:iam::aws:/.test(arn);

export const prettyJson = (text: string) => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

export type Target = Owner | { kind: 'Policy'; name: string; arn: string };

/** One step of a deletion, with words for the person who confirms it. */
export interface Step extends IamCommand {
  text: string;
}

/**
 * IAM refuses to delete something that is still in use. Like the AWS console, AWSome removes what is
 * in the way first, but shows every step before anything happens.
 */
export async function planDeletion(target: Target, signal?: AbortSignal): Promise<Step[]> {
  if (target.kind === 'Policy') return planPolicyDeletion(target.name, target.arn, signal);
  const { kind, name } = target;
  const steps: Step[] = [];
  if (kind === 'User') {
    const UserName = name;
    const [groups, keys, hasPassword] = await Promise.all([
      listAll('ListGroupsForUser', { UserName }, ({ Groups }) => Groups, signal),
      listAll('ListAccessKeys', { UserName }, (page) => page.AccessKeyMetadata, signal),
      hasLoginProfile(UserName, signal),
    ]);
    for (const { GroupName } of groups) {
      steps.push({
        ...command('RemoveUserFromGroup', { GroupName, UserName }),
        text: `Remove user ${name} from group ${GroupName}`,
      });
    }
    for (const { AccessKeyId } of keys) {
      steps.push({
        ...command('DeleteAccessKey', { UserName, AccessKeyId }),
        text: `Delete access key ${AccessKeyId} of user ${name}`,
      });
    }
    if (hasPassword) {
      steps.push({
        ...command('DeleteLoginProfile', { UserName }),
        text: `Delete the console password of user ${name}`,
      });
    }
  }
  if (kind === 'Group') {
    for (const { UserName } of await listAll(
      'GetGroup',
      { GroupName: name },
      ({ Users }) => Users,
      signal,
    )) {
      steps.push({
        ...command('RemoveUserFromGroup', { GroupName: name, UserName }),
        text: `Remove user ${UserName} from group ${name}`,
      });
    }
  }
  const [attached, inline] = await Promise.all([
    listAll(
      `ListAttached${kind}Policies`,
      whose(target) as never,
      (page) => page.AttachedPolicies,
      signal,
    ),
    listAll(`List${kind}Policies`, whose(target) as never, (page) => page.PolicyNames, signal),
  ]);
  const owner = `${kind.toLowerCase()} ${name}`;
  for (const { PolicyName, PolicyArn } of attached) {
    steps.push({
      ...detach(target, PolicyArn),
      text: `Detach policy ${PolicyName} from ${owner}`,
    });
  }
  for (const PolicyName of inline) {
    steps.push({
      ...deleteInline(target, PolicyName),
      text: `Delete inline policy ${PolicyName} of ${owner}`,
    });
  }
  steps.push({
    ...command(`Delete${kind}`, whose(target) as never),
    text: `Delete ${owner}`,
  });
  return steps;
}

async function planPolicyDeletion(name: string, PolicyArn: string, signal?: AbortSignal) {
  const [owners, versions] = await Promise.all([
    listAll('ListEntitiesForPolicy', { PolicyArn }, entityOwners, signal),
    listAll('ListPolicyVersions', { PolicyArn }, ({ Versions }) => Versions, signal),
  ]);
  return [
    ...owners.map((owner) => ({
      ...detach(owner, PolicyArn),
      text: `Detach policy ${name} from ${owner.kind.toLowerCase()} ${owner.name}`,
    })),
    ...versions
      .filter(({ IsDefaultVersion }) => !IsDefaultVersion)
      .map(({ VersionId }) => ({
        ...command('DeletePolicyVersion', { PolicyArn, VersionId }),
        text: `Delete version ${VersionId} of policy ${name}`,
      })),
    { ...command('DeletePolicy', { PolicyArn }), text: `Delete policy ${name}` },
  ];
}

export const entityOwners = (page: IamOutputs['ListEntitiesForPolicy']): Owner[] => [
  ...(page.PolicyUsers ?? []).map(({ UserName }) => ({ kind: 'User' as const, name: UserName })),
  ...(page.PolicyGroups ?? []).map(({ GroupName }) => ({
    kind: 'Group' as const,
    name: GroupName,
  })),
  ...(page.PolicyRoles ?? []).map(({ RoleName }) => ({ kind: 'Role' as const, name: RoleName })),
];

async function hasLoginProfile(UserName: string, signal?: AbortSignal) {
  try {
    await callIam('GetLoginProfile', { UserName }, signal);
    return true;
  } catch (error) {
    if (error instanceof ApiFailure && error.details?.code === 'NoSuchEntity') return false;
    throw error;
  }
}
