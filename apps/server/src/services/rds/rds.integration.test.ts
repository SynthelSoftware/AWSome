import { rdsInputs, type RdsOutputs } from '@awsome/shared';
import { expect, test } from 'vitest';
import { testClient, uniqueName, useCleanup } from '../testClient.ts';

const { ok, refusal } = testClient<RdsOutputs>()('rds', rdsInputs);
const cleanup = useCleanup();
const slow = 180_000;

const instance = async (name: string) =>
  (await ok('DescribeDBInstances', {})).DBInstances!.find(
    ({ DBInstanceIdentifier }) => DBInstanceIdentifier === name,
  );
const reaches = (name: string, status: string | undefined) =>
  expect
    .poll(async () => (await instance(name))?.DBInstanceStatus, { timeout: slow, interval: 1000 })
    .toBe(status);

const input = {
  Engine: 'postgres',
  DBInstanceClass: 'db.t4g.micro',
  AllocatedStorage: 20,
  StorageType: 'gp3',
  StorageEncrypted: true,
  MasterUsername: 'postgres',
  MasterUserPassword: 'only-for-tests',
  DBName: 'app',
  PubliclyAccessible: false,
  BackupRetentionPeriod: 1,
  DeletionProtection: false,
} as const;

test('what a form offers, and what it refuses', async () => {
  for (const Engine of ['mysql', 'mariadb', 'postgres'] as const) {
    expect((await ok('DescribeDBEngineVersions', { Engine })).DBEngineVersions).not.toEqual([]);
    const { OrderableDBInstanceOptions } = await ok('DescribeOrderableDBInstanceOptions', {
      Engine,
    });
    expect(OrderableDBInstanceOptions).not.toEqual([]);
  }
  expect((await ok('DescribeDBSubnetGroups', {})).DBSubnetGroups).not.toEqual([]);
  // Floci would delete the database without taking the snapshot.
  const unsafe = { DBInstanceIdentifier: 'a', SkipFinalSnapshot: false };
  expect((await refusal('DeleteDBInstance', unsafe as never)).message).toContain('snapshot first');
  const wrong = await refusal('CreateDBInstance', {
    ...input,
    EngineVersion: '16.3',
    DBInstanceIdentifier: 'a',
    MasterUserPassword: 'with/slash',
  });
  expect(wrong.message).toContain('must not contain a slash');
  // The refusal must not repeat the password.
  expect(JSON.stringify(wrong)).not.toContain('with/slash');
});

// Starts database containers, whose image is downloaded, so it runs only where that was agreed to.
test.runIf(process.env.CI || process.env.AWSOME_RDS_IMAGES)(
  'a database from creation to deletion',
  { timeout: 3 * slow },
  async () => {
    const name = uniqueName();
    const DBInstanceIdentifier = name;
    const remove = async (one: string) => {
      if (await instance(one)) {
        await ok('DeleteDBInstance', { DBInstanceIdentifier: one, SkipFinalSnapshot: true });
      }
    };
    cleanup(() => remove(name));
    await ok('CreateDBInstance', {
      ...input,
      EngineVersion: '16.3',
      DBInstanceIdentifier,
      Tags: [{ Key: 'team', Value: 'a' }],
    });
    await reaches(name, 'available');
    const made = (await instance(name))!;
    expect(made).toMatchObject({ Engine: 'postgres', DBName: 'app', AllocatedStorage: 20 });
    expect(made.Endpoint!.Port).toBeGreaterThan(0);
    await ok('ModifyDBInstance', {
      DBInstanceIdentifier,
      AllocatedStorage: 30,
      DBInstanceClass: 'db.t4g.small',
      BackupRetentionPeriod: 3,
      DeletionProtection: true,
      ApplyImmediately: true,
    });
    expect(await instance(name)).toMatchObject({
      AllocatedStorage: 30,
      DBInstanceClass: 'db.t4g.small',
      BackupRetentionPeriod: 3,
    });
    const refused = await refusal('DeleteDBInstance', {
      DBInstanceIdentifier,
      SkipFinalSnapshot: true,
    });
    expect(refused.message).toContain('deletion protection');
    await ok('ModifyDBInstance', {
      DBInstanceIdentifier,
      DeletionProtection: false,
      ApplyImmediately: true,
    });
    await ok('RebootDBInstance', { DBInstanceIdentifier });
    await reaches(name, 'available');
    await ok('StopDBInstance', { DBInstanceIdentifier });
    await reaches(name, 'stopped');
    await ok('StartDBInstance', { DBInstanceIdentifier });
    await reaches(name, 'available');

    const ResourceName = made.DBInstanceArn;
    await ok('AddTagsToResource', { ResourceName, Tags: [{ Key: 'stage', Value: 'test' }] });
    await ok('RemoveTagsFromResource', { ResourceName, TagKeys: ['team'] });
    expect((await ok('ListTagsForResource', { ResourceName })).TagList).toEqual([
      { Key: 'stage', Value: 'test' },
    ]);

    const snapshot = `${name}-s`;
    const snapshots = async () =>
      (await ok('DescribeDBSnapshots', {})).DBSnapshots!.filter((one) =>
        one.DBSnapshotIdentifier.startsWith(name),
      );
    const removeSnapshot = (DBSnapshotIdentifier: string) => () =>
      ok('DeleteDBSnapshot', { DBSnapshotIdentifier });
    await ok('CreateDBSnapshot', { DBInstanceIdentifier, DBSnapshotIdentifier: snapshot });
    cleanup(removeSnapshot(snapshot));
    await expect
      .poll(async () => (await snapshots())[0]?.Status, { timeout: slow })
      .toBe('available');
    await ok('RestoreDBInstanceFromDBSnapshot', {
      DBInstanceIdentifier: `${name}-r`,
      DBSnapshotIdentifier: snapshot,
      DBInstanceClass: 'db.t4g.micro',
    });
    cleanup(() => remove(`${name}-r`));
    await reaches(`${name}-r`, 'available');

    await ok('DeleteDBInstance', { DBInstanceIdentifier, SkipFinalSnapshot: true });
    await reaches(name, undefined);
    expect((await snapshots()).map((one) => one.DBSnapshotIdentifier)).toEqual([snapshot]);
  },
);
