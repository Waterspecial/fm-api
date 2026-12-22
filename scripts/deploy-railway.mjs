// Points the Railway services at a new image and waits for each to succeed.
const API = 'https://backboard.railway.com/graphql/v2';
const DONE = ['SUCCESS', 'FAILED', 'CRASHED', 'REMOVED', 'SKIPPED'];

const need = (name) => {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not set`);
  return value;
};

const token = need('RAILWAY_TOKEN');
const environmentId = need('RAILWAY_ENVIRONMENT_ID');
const image = need('IMAGE');

async function gql(query, variables) {
  const response = await fetch(API, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Project-Access-Token': token,
    },
    body: JSON.stringify({ query, variables }),
  });
  const { data, errors } = await response.json();
  if (errors) throw new Error(errors.map((e) => e.message).join('; '));
  return data;
}

async function deploy(name, serviceId, settings) {
  await gql(
    `mutation ($serviceId: String!, $environmentId: String, $input: ServiceInstanceUpdateInput!) {
      serviceInstanceUpdate(serviceId: $serviceId, environmentId: $environmentId, input: $input)
    }`,
    { serviceId, environmentId, input: { source: { image }, ...settings } },
  );
  const { serviceInstanceDeployV2: id } = await gql(
    `mutation ($serviceId: String!, $environmentId: String!) {
      serviceInstanceDeployV2(serviceId: $serviceId, environmentId: $environmentId)
    }`,
    { serviceId, environmentId },
  );

  // 15 minutes at most.
  for (let attempt = 0; attempt < 90; attempt++) {
    const { deployment } = await gql(
      `query ($id: String!) { deployment(id: $id) { status } }`,
      { id },
    );
    console.log(`${name}: ${deployment.status}`);
    if (deployment.status === 'SUCCESS') return;
    if (DONE.includes(deployment.status)) break;
    await new Promise((resolve) => setTimeout(resolve, 10_000));
  }
  throw new Error(`${name} did not deploy`);
}

// The API first: its pre-deploy step migrates the database, and a failure stops here.
await deploy('api', need('RAILWAY_API_SERVICE_ID'), {
  startCommand: 'node dist/main.js',
  preDeployCommand: ['npx prisma migrate deploy'],
  healthcheckPath: '/health',
});
await deploy('worker', need('RAILWAY_WORKER_SERVICE_ID'), {
  startCommand: 'node dist/worker.js',
});
