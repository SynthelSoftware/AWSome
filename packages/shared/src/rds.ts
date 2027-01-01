import { z } from './zod.ts';
import { tagSet, type Tag } from './tags.ts';

/** The engines Floci runs, with the user name AWS suggests, and the longest password. */
export const engines = {
  mysql: { name: 'MySQL', username: 'admin', password: 41 },
  mariadb: { name: 'MariaDB', username: 'admin', password: 41 },
  postgres: { name: 'PostgreSQL', username: 'postgres', password: 128 },
} as const;
export type Engine = keyof typeof engines;

const identifier = (what: string, max: number) =>
  z
    .string()
    .min(1, `Enter an identifier for the ${what}.`)
    .max(max, `The identifier must be at most ${max} characters.`)
    .regex(
      /^[a-zA-Z](-?[a-zA-Z0-9])*$/,
      'The identifier can contain only letters, numbers and single hyphens, and starts with a letter.',
    );
const DBInstanceIdentifier = identifier('database', 63);
const DBSnapshotIdentifier = identifier('snapshot', 255);
/** Snapshots that AWS makes have a colon in their name. */
const anySnapshot = z.string().min(1).max(255);
const DBInstanceClass = z.string().startsWith('db.', 'Choose an instance class.');
const AllocatedStorage = z
  .int('Enter the storage size.')
  .min(20, 'The storage must be between 20 and 65,536 GiB.')
  .max(65_536, 'The storage must be between 20 and 65,536 GiB.');
const MasterUserPassword = z
  .string()
  .min(8, 'The password must have at least 8 characters.')
  .max(128, 'The password must be at most 128 characters.')
  .regex(
    /^[\x21-\x7e]+$/,
    'The password can contain only printable ASCII characters without spaces.',
  )
  .regex(/^[^/"@]+$/, 'The password must not contain a slash, a double quote or an at sign.');
const BackupRetentionPeriod = z
  .int('Enter the number of days.')
  .min(0)
  .max(35, 'Backups can be kept for at most 35 days.');
const VpcSecurityGroupIds = z.array(z.string().startsWith('sg-')).min(1).optional();
const Marker = z.string().min(1).optional();
const ResourceName = z.string().startsWith('arn:');

export const rdsTags = tagSet(50);
export const rdsInputs = {
  DescribeDBEngineVersions: z.strictObject({
    Engine: z.enum(Object.keys(engines) as Engine[]),
    Marker,
  }),
  DescribeOrderableDBInstanceOptions: z.strictObject({
    Engine: z.enum(Object.keys(engines) as Engine[]),
    Marker,
  }),
  DescribeDBSubnetGroups: z.strictObject({ Marker }),
  DescribeDBInstances: z.strictObject({ Marker }),
  CreateDBInstance: z
    .strictObject({
      DBInstanceIdentifier,
      Engine: z.enum(Object.keys(engines) as Engine[]),
      EngineVersion: z.string().min(1, 'Choose a version.'),
      DBInstanceClass,
      AllocatedStorage,
      StorageType: z.enum(['gp2', 'gp3']),
      StorageEncrypted: z.boolean(),
      MasterUsername: z
        .string()
        .regex(
          /^[a-zA-Z][a-zA-Z0-9_]{0,15}$/,
          'The user name must have 1 to 16 letters, numbers or underscores, and start with a letter.',
        ),
      MasterUserPassword,
      DBName: z
        .string()
        .regex(
          /^[a-zA-Z][a-zA-Z0-9_]{0,62}$/,
          'The database name must start with a letter and contain only letters, numbers and underscores.',
        )
        .optional(),
      DBSubnetGroupName: z.string().min(1).optional(),
      VpcSecurityGroupIds,
      PubliclyAccessible: z.boolean(),
      BackupRetentionPeriod,
      DeletionProtection: z.boolean(),
      Tags: rdsTags.optional(),
    })
    .refine(
      (input) => input.MasterUserPassword.length <= (engines[input.Engine]?.password ?? 128),
      {
        message: 'The password must be at most 41 characters for this engine.',
        path: ['MasterUserPassword'],
      },
    ),
  ModifyDBInstance: z.strictObject({
    DBInstanceIdentifier,
    DBInstanceClass: DBInstanceClass.optional(),
    AllocatedStorage: AllocatedStorage.optional(),
    MasterUserPassword: MasterUserPassword.optional(),
    BackupRetentionPeriod: BackupRetentionPeriod.optional(),
    DeletionProtection: z.boolean().optional(),
    ApplyImmediately: z.literal(true),
  }),
  RebootDBInstance: z.strictObject({ DBInstanceIdentifier }),
  StopDBInstance: z.strictObject({ DBInstanceIdentifier }),
  StartDBInstance: z.strictObject({ DBInstanceIdentifier }),
  // Floci accepts a final snapshot but never takes it, so the data would be lost. The pages take a
  // normal snapshot before they delete.
  DeleteDBInstance: z.strictObject({
    DBInstanceIdentifier,
    SkipFinalSnapshot: z.literal(true, { error: 'Take a snapshot first, then delete.' }),
  }),
  DescribeDBSnapshots: z.strictObject({ Marker }),
  CreateDBSnapshot: z.strictObject({ DBInstanceIdentifier, DBSnapshotIdentifier }),
  DeleteDBSnapshot: z.strictObject({ DBSnapshotIdentifier: anySnapshot }),
  RestoreDBInstanceFromDBSnapshot: z.strictObject({
    DBInstanceIdentifier,
    DBSnapshotIdentifier: anySnapshot,
    DBInstanceClass,
  }),
  ListTagsForResource: z.strictObject({ ResourceName }),
  AddTagsToResource: z.strictObject({ ResourceName, Tags: rdsTags }),
  RemoveTagsFromResource: z.strictObject({ ResourceName, TagKeys: z.array(z.string()).min(1) }),
};
export type RdsInput<Name extends keyof typeof rdsInputs> = z.input<(typeof rdsInputs)[Name]>;

export interface DbInstance {
  DBInstanceIdentifier: string;
  DBInstanceArn: string;
  DBInstanceStatus: string;
  DBInstanceClass: string;
  Engine: string;
  EngineVersion?: string;
  MasterUsername?: string;
  DBName?: string;
  Endpoint?: { Address?: string; Port?: number };
  AllocatedStorage: number;
  StorageType?: string;
  StorageEncrypted?: boolean;
  InstanceCreateTime?: string;
  AvailabilityZone?: string;
  MultiAZ?: boolean;
  PubliclyAccessible?: boolean;
  DeletionProtection?: boolean;
  BackupRetentionPeriod?: number;
  PreferredBackupWindow?: string;
  PreferredMaintenanceWindow?: string;
  AutoMinorVersionUpgrade?: boolean;
  DBSubnetGroup?: { DBSubnetGroupName?: string; VpcId?: string };
  VpcSecurityGroups?: { VpcSecurityGroupId: string; Status?: string }[];
  DBParameterGroups?: { DBParameterGroupName: string }[];
}
export interface DbSnapshot {
  DBSnapshotIdentifier: string;
  DBSnapshotArn: string;
  DBInstanceIdentifier: string;
  Status: string;
  Engine: string;
  EngineVersion?: string;
  SnapshotCreateTime?: string;
  SnapshotType?: string;
  AllocatedStorage?: number;
  Encrypted?: boolean;
  MasterUsername?: string;
}
interface Paged {
  Marker?: string;
}
export interface RdsOutputs {
  DescribeDBEngineVersions: Paged & { DBEngineVersions?: { EngineVersion: string }[] };
  DescribeOrderableDBInstanceOptions: Paged & {
    OrderableDBInstanceOptions?: { DBInstanceClass: string }[];
  };
  DescribeDBSubnetGroups: Paged & {
    DBSubnetGroups?: { DBSubnetGroupName: string; VpcId?: string }[];
  };
  DescribeDBInstances: Paged & { DBInstances?: DbInstance[] };
  DescribeDBSnapshots: Paged & { DBSnapshots?: DbSnapshot[] };
  ListTagsForResource: { TagList?: Tag[] };
}
