/** Identity policies say what someone may do. Trust policies say who may use a role. */
export type PolicyKind = 'identity' | 'trust';

const topKeys = ['Version', 'Id', 'Statement'];
const statementKeys = [
  'Sid',
  'Effect',
  'Principal',
  'NotPrincipal',
  'Action',
  'NotAction',
  'Resource',
  'NotResource',
  'Condition',
];

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

/** A policy element may be one string or a list of them. */
function strings(value: unknown): string[] | undefined {
  const list = Array.isArray(value) ? value : [value];
  return list.length > 0 && list.every((item) => typeof item === 'string') ? list : undefined;
}

/**
 * Finds mistakes in a policy document. AWS and the emulator only say that something is wrong, not
 * where. This checks the grammar, not whether the named actions and resources exist.
 */
export function policyProblems(text: string, kind: PolicyKind): string[] {
  let policy: unknown;
  try {
    policy = JSON.parse(text);
  } catch (error) {
    return [`This is not valid JSON. ${error instanceof Error ? error.message : ''}`.trim()];
  }
  if (!isObject(policy)) return ['The policy must be a JSON object.'];

  const problems: string[] = [];
  for (const key of Object.keys(policy)) {
    if (!topKeys.includes(key)) problems.push(`"${key}" is not a policy element.`);
  }
  if (policy.Version !== '2012-10-17' && policy.Version !== '2008-10-17') {
    problems.push('Version must be "2012-10-17", or "2008-10-17" for old policies.');
  }
  const statements = Array.isArray(policy.Statement) ? policy.Statement : [policy.Statement];
  if (policy.Statement === undefined || statements.length === 0) {
    return [...problems, 'The policy needs at least one Statement.'];
  }

  const sids = new Set<string>();
  statements.forEach((statement: unknown, index) => {
    const report = (problem: string) => problems.push(`Statement ${index + 1}: ${problem}`);
    if (!isObject(statement)) return report('must be an object.');
    for (const key of Object.keys(statement)) {
      if (!statementKeys.includes(key)) report(`"${key}" is not a statement element.`);
    }

    const { Sid, Effect, Condition } = statement;
    if (Sid !== undefined) {
      if (typeof Sid !== 'string' || !/^[A-Za-z0-9]*$/.test(Sid)) {
        report('Sid can contain only letters and numbers.');
      } else if (Sid && sids.has(Sid)) report(`Sid "${Sid}" is used more than once.`);
      else sids.add(Sid);
    }
    if (Effect !== 'Allow' && Effect !== 'Deny') report('Effect must be "Allow" or "Deny".');
    if (Condition !== undefined && !isObject(Condition)) report('Condition must be an object.');

    checkOneOf(statement, 'Action', report, (action) =>
      /^(\*|[\w-]+:[\w*?]+)$/.test(action)
        ? undefined
        : `"${action}" is not an action. Use a form like "s3:GetObject" or "*".`,
    );
    const hasPrincipal = 'Principal' in statement || 'NotPrincipal' in statement;
    const hasResource = 'Resource' in statement || 'NotResource' in statement;
    if (kind === 'identity') {
      if (hasPrincipal) report('Principal is not allowed here. It belongs in a trust policy.');
      checkOneOf(statement, 'Resource', report, (resource) =>
        resource === '*' || /^arn:[^:]*:[^:]*:[^:]*:[^:]*:.+/.test(resource)
          ? undefined
          : `"${resource}" is not a resource. Use an ARN or "*".`,
      );
    } else {
      if (hasResource) report('Resource is not allowed in a trust policy. The role is implied.');
      if (!hasPrincipal) report('Principal is missing. It says who can use the role.');
      for (const name of ['Principal', 'NotPrincipal']) {
        const principal = statement[name];
        const valid =
          principal === undefined ||
          principal === '*' ||
          (isObject(principal) &&
            Object.keys(principal).length > 0 &&
            Object.entries(principal).every(
              ([type, value]) =>
                ['AWS', 'Service', 'Federated', 'CanonicalUser'].includes(type) && strings(value),
            ));
        if (!valid) {
          report(`${name} must be "*" or an object such as {"Service": "ec2.amazonaws.com"}.`);
        }
      }
    }
  });
  return problems;
}

/** Checks a pair such as Action and NotAction, of which a statement has exactly one. */
function checkOneOf(
  statement: Record<string, unknown>,
  name: string,
  report: (problem: string) => void,
  check: (value: string) => string | undefined,
) {
  const present = [name, `Not${name}`].filter((key) => key in statement);
  if (present.length !== 1) return report(`needs either ${name} or Not${name}.`);
  const values = strings(statement[present[0]!]);
  if (!values) return report(`${present[0]} must be a string or a list of strings.`);
  for (const value of values) {
    const problem = check(value);
    if (problem) report(problem);
  }
}
