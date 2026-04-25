import { MockHcmServer } from './mock-hcm-server';

async function main() {
  const port = parseInt(process.env.MOCK_HCM_PORT || '4000', 10);
  const server = new MockHcmServer({
    port,
    initialBalances: [
      { employeeId: 'emp-001', available: 20, used: 0, asOf: new Date().toISOString() },
      { employeeId: 'emp-002', available: 5, used: 10, asOf: new Date().toISOString() },
      { employeeId: 'emp-003', available: 0, used: 25, asOf: new Date().toISOString() },
    ],
  });
  const url = await server.start();
  // eslint-disable-next-line no-console
  console.log(`Mock HCM server listening at ${url}`);
}

main().catch((err) => {
  // eslint-disable-next-line no-console
  console.error(err);
  process.exit(1);
});
