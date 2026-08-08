const { spawnSync } = require('node:child_process');

const BASELINE_MIGRATION = '20260808173000_init_auth_schema';
const PRISMA_CLI = require.resolve('prisma/build/index.js');

function runPrisma(args, options = {}) {
  const result = spawnSync(process.execPath, [PRISMA_CLI, ...args], {
    ...options
  });

  if (result.error) {
    console.error(result.error);
    process.exit(1);
  }

  return result;
}

function run(args) {
  const result = runPrisma(args, {
    stdio: 'inherit'
  });

  return result.status === 0;
}

function runAndCapture(args) {
  return runPrisma(args, {
    encoding: 'utf8'
  });
}

function main() {
  const deploy = runAndCapture(['migrate', 'deploy']);

  if (deploy.status === 0) {
    process.stdout.write(deploy.stdout || '');
    process.stderr.write(deploy.stderr || '');
    return;
  }

  const output = `${deploy.stdout || ''}\n${deploy.stderr || ''}`;

  process.stdout.write(deploy.stdout || '');
  process.stderr.write(deploy.stderr || '');

  if (!output.includes('P3005')) {
    process.exit(deploy.status || 1);
  }

  console.log(
    `Detected existing schema without Prisma baseline. Marking ${BASELINE_MIGRATION} as applied...`
  );

  const resolved = run([
    'migrate',
    'resolve',
    '--applied',
    BASELINE_MIGRATION
  ]);

  if (!resolved) {
    process.exit(1);
  }

  const deployedAfterResolve = run(['migrate', 'deploy']);

  if (!deployedAfterResolve) {
    process.exit(1);
  }
}

main();
