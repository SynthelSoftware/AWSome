// Builds the package that users install: one folder of plain JavaScript without dependencies.
import { execSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { build } from 'vite';
import { identity } from '@awsome/shared';

const out = path.resolve('dist/package');
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });

await build({
  configFile: false,
  logLevel: 'warn',
  ssr: { noExternal: true },
  build: {
    ssr: 'apps/server/src/cli.ts',
    target: 'node22',
    minify: true,
    outDir: out,
    emptyOutDir: false,
    rolldownOptions: {
      output: { entryFileNames: 'cli.js', chunkFileNames: 'lib/[name]-[hash].js' },
    },
  },
});
await build({ root: 'apps/web', logLevel: 'warn', build: { outDir: path.join(out, 'web') } });

const compose = readFileSync('compose.yaml', 'utf8');
const packaged = compose.replace('./scripts/guard.ts:', './guard.ts:');
if (packaged === compose) throw new Error('compose.yaml no longer mounts scripts/guard.ts');
writeFileSync(path.join(out, 'compose.yaml'), packaged);
cpSync('scripts/guard.ts', path.join(out, 'guard.ts'));
for (const name of ['LICENSE', 'NOTICE']) cpSync(name, path.join(out, name));
writeFileSync(path.join(out, 'THIRD_PARTY_LICENSES.txt'), licenses());
writeFileSync(
  path.join(out, 'README.md'),
  `# ${identity.displayName}

A web console for AWS emulators. It runs on your own machine and refuses to connect to AWS.

\`\`\`
npx ${identity.packageName}
\`\`\`

This starts the emulator and opens the console at http://localhost:3000. It needs Node.js 22.18 or newer
and Docker. \`awsome stop\` stops the emulator, and \`awsome --help\` lists all options.

The emulator controls your Docker engine, so that it can run functions, instances and databases. Run only
code you trust in it. There is no sign-in: every program on this computer can use the console.

AWSome shares anonymous usage data with Synthel to help improve it. You can turn this off at the first
start, or with \`DO_NOT_TRACK=1\`.

Documentation, security notes and source code: ${identity.repositoryUrl}

Independent project. Not affiliated with Amazon Web Services.
`,
);
writeFileSync(
  path.join(out, 'package.json'),
  `${JSON.stringify(
    {
      name: identity.packageName,
      version: identity.version,
      description:
        'Web console for AWS emulators. One command starts the emulator and the console.',
      type: 'module',
      bin: { awsome: 'cli.js' },
      engines: { node: '>=22.18' },
      license: 'Apache-2.0',
      author: 'Synthel',
      homepage: `${identity.repositoryUrl}#readme`,
      repository: { type: 'git', url: `git+${identity.repositoryUrl}.git` },
      bugs: `${identity.repositoryUrl}/issues`,
      keywords: ['aws', 'aws-emulator', 'console', 'floci', 'local-development'],
      publishConfig: { access: 'public' },
    },
    null,
    2,
  )}\n`,
);

// The same file goes to npm and to the GitHub release, which Homebrew downloads.
for (const name of readdirSync('dist')) if (name.endsWith('.tgz')) rmSync(path.join('dist', name));
// npm is a script on Windows, which only a shell can start.
execSync('npm pack --silent --pack-destination ..', { cwd: out });
const archive = `synthelsoftware-awsome-${identity.version}.tgz`;
const sha256 = createHash('sha256')
  .update(readFileSync(path.join('dist', archive)))
  .digest('hex');
writeFileSync(
  'dist/awsome.rb',
  `class Awsome < Formula
  desc "Web console for AWS emulators"
  homepage "${identity.repositoryUrl}"
  url "${identity.repositoryUrl}/releases/download/v${identity.version}/${archive}"
  sha256 "${sha256}"
  license "Apache-2.0"

  depends_on "node"

  def install
    libexec.install Dir["*"]
    (bin/"awsome").write <<~SH
      #!/bin/sh
      exec "#{Formula["node"].opt_bin}/node" "#{opt_libexec}/cli.js" "$@"
    SH
  end

  def caveats
    <<~TEXT
      The emulator needs Docker: Docker Desktop, Colima or another compatible engine.
      Start everything with: awsome
    TEXT
  end

  test do
    assert_match version.to_s, shell_output("#{bin}/awsome --version")
  end
end
`,
);
console.log(`Built ${identity.packageName} ${identity.version} in dist`);

/** The licenses of everything that the bundles may contain, which must travel with them. */
function licenses(): string {
  interface Entry {
    dev?: boolean;
    optional?: boolean;
    link?: boolean;
    version?: string;
    license?: string;
  }
  const lock = JSON.parse(readFileSync('package-lock.json', 'utf8')) as {
    packages: Record<string, Entry>;
  };
  return Object.entries(lock.packages)
    .filter(([folder, entry]) => folder.includes('node_modules/') && !entry.dev && !entry.link)
    .filter(([folder]) => existsSync(folder))
    .map(([folder, { version, license }]) => {
      const title = `${folder.split('node_modules/').at(-1)} ${version} (${license})`;
      const files = readdirSync(folder).filter((name) =>
        /^(licen[cs]e|notice|copying)/i.test(name),
      );
      const texts = files.map((name) => readFileSync(path.join(folder, name), 'utf8').trim());
      return [title, '='.repeat(title.length), ...texts].join('\n');
    })
    .join('\n\n\n');
}
