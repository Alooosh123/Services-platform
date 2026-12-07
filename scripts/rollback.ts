// Read-only post-deployment diagnostic. Does not execute rollback.
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function main() {
  console.log('===============================================================');
  console.log('🛡️ Starting release health and ledger diagnostic (no deployment action)...');
  console.log('===============================================================');

  // Deployment rollback must be performed by the deployment platform.
  try {
    await prisma.$queryRaw`SELECT 1`;
    console.log('✅ Database connectivity: RESPONSIVE');
  } catch (err: any) {
    console.error(`❌ Database connectivity FAILED: ${err.message}`);
    process.exitCode = 2;
    return;
  }

  const [summary] = await prisma.$queryRaw<{ groups: bigint; failures: bigint }[]>`
    SELECT COUNT(*) AS "groups", COUNT(*) FILTER (WHERE balance <> 0) AS failures
    FROM (
      SELECT SUM("debitAmount") - SUM("creditAmount") AS balance
      FROM "ledger_entries"
      GROUP BY "transactionId", currency
    ) AS balances
  `;
  console.log(`Groups: ${summary.groups}, unbalanced: ${summary.failures}`);
  if (summary.groups === 0n) console.warn('Empty ledger: no entries verified.');
  if (summary.failures !== 0n) {
    console.error('❌ Ledger is unbalanced. No rollback was attempted; escalate and use the deployment platform.');
    process.exitCode = 2;
    return;
  }

  console.log('===============================================================');
  console.log('✅ Connectivity and ledger checks passed. This diagnostic did not perform a rollback.');
  console.log('A deployment rollback must be explicitly executed by the configured deployment platform.');
  console.log('===============================================================');
}

main()
  .catch((e) => {
    console.error('Rollback script error:', e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
