// Plain JavaScript, so that it can still explain the problem on a Node.js too old for TypeScript.
const required = 24;

if (Number(process.versions.node.split('.')[0]) < required) {
  console.error(`FAIL  Node.js ${process.versions.node} is too old
      Why:  AWSome runs TypeScript directly, which needs Node.js ${required} or newer.
      Fix:  Install the current LTS version from https://nodejs.org`);
  process.exitCode = 1;
} else {
  try {
    await import('./doctor.ts');
  } catch (error) {
    if (error?.code !== 'ERR_MODULE_NOT_FOUND') throw error;
    console.error(`FAIL  Dependencies are not installed
      Why:  AWSome cannot start without them.
      Fix:  Run: npm ci`);
    process.exitCode = 1;
  }
}
