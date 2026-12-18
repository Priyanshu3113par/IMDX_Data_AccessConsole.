const base = process.env.API_URL || 'http://127.0.0.1:8000';

async function decide(user, requestId) {
  return fetch(`${base}/requests/${requestId}/decision`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User': user },
    body: JSON.stringify({ action: 'approved', reason: 'Automated conflict test', granted_days: 5 }),
  });
}

async function main() {
  const consumerCreate = await fetch(`${base}/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User': 'maya' },
    body: JSON.stringify({
      dataset_id: 'n0061',
      purpose: 'Automated end-to-end conflict test for owner race handling.',
      requested_days: 10,
    }),
  });
  if (!consumerCreate.ok) throw new Error(`Create failed: ${consumerCreate.status}`);
  const created = await consumerCreate.json();
  const [first, second] = await Promise.all([
    decide('iris', created.id),
    decide('jack', created.id),
  ]);
  const statuses = [first.status, second.status].sort();
  if (statuses.join(',') !== '200,409') {
    throw new Error(`Expected exactly one 200 and one 409; got ${statuses.join(',')}`);
  }
  console.log(`Two-owner conflict passed: ${statuses.join(',')}`);

  const otherTeamRequest = await fetch(`${base}/requests`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'X-User': 'maya' },
    body: JSON.stringify({
      dataset_id: 'n0002',
      purpose: 'Verify requests stay with the owning team only.',
      requested_days: 5,
    }),
  });
  if (!otherTeamRequest.ok) throw new Error(`Create other-team request failed: ${otherTeamRequest.status}`);
  const otherTeamCreated = await otherTeamRequest.json();
  const irisInbox = await fetch(`${base}/requests`, { headers: { 'X-User': 'iris' } });
  const irisRequests = await irisInbox.json();
  if (irisRequests.some((request) => request.id === otherTeamCreated.id)) {
    throw new Error('Owner inbox included a request assigned to another team');
  }
  console.log('Owner inbox ownership filter passed');

  const auditExport = await fetch(`${base}/audit/export`, {
    headers: { 'X-User': 'avery' },
  });
  if (!auditExport.ok) {
    throw new Error(`Audit export failed: ${auditExport.status}`);
  }
  const csv = await auditExport.text();
  if (!csv.startsWith('timestamp,actor_name,from_state,to_state,reason,dataset_name,requested_days,granted_days')) {
    throw new Error('Audit export returned an unexpected CSV header');
  }
  console.log('Audit CSV export passed');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
