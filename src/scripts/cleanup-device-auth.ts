import dataSource from '../database/data-source.js';
import { batchSize, cleanup } from '../modules/device-auth/cleanup.js';
async function run() {
  const args = process.argv.slice(2);
  if (
    args.some(
      (a) => a !== '--apply' && a !== '--dry-run' && !a.startsWith('--batch='),
    ) ||
    args.filter((a) => a.startsWith('--batch=')).length > 1 ||
    (args.includes('--apply') && args.includes('--dry-run'))
  )
    throw Error();
  const apply = args.includes('--apply');
  const size = batchSize(
    args.find((a) => a.startsWith('--batch='))?.slice(8) ?? '250',
  );
  await dataSource.initialize();
  try {
    const count = await cleanup(dataSource.manager, size, apply);
    console.log(
      apply ? 'Challenges removed' : 'Dry run, eligible in batch',
      count,
    );
  } finally {
    await dataSource.destroy();
  }
}
run().catch(() => {
  console.error(
    'Cleanup failed. Check database access and arguments [--batch=1..1000] [--dry-run|--apply].',
  );
  process.exitCode = 1;
});
