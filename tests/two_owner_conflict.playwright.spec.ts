import { expect, test } from '@playwright/test';

test('two owners cannot both decide the same request', async ({ request }) => {
  const createResponse = await request.post('http://127.0.0.1:8000/requests', {
    headers: { 'X-User': 'maya', 'Content-Type': 'application/json' },
    data: {
      dataset_id: 'n0061',
      purpose: 'Playwright end-to-end two-owner conflict verification.',
      requested_days: 10,
    },
  });
  expect(createResponse.status()).toBe(201);
  const created = await createResponse.json();

  const [irisResponse, jackResponse] = await Promise.all([
    request.post(`http://127.0.0.1:8000/requests/${created.id}/decision`, {
      headers: { 'X-User': 'iris', 'Content-Type': 'application/json' },
      data: { action: 'approved', reason: 'Playwright owner one', granted_days: 5 },
    }),
    request.post(`http://127.0.0.1:8000/requests/${created.id}/decision`, {
      headers: { 'X-User': 'jack', 'Content-Type': 'application/json' },
      data: { action: 'approved', reason: 'Playwright owner two', granted_days: 5 },
    }),
  ]);

  expect([irisResponse.status(), jackResponse.status()].sort()).toEqual([200, 409]);
});
