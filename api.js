const PLATFORM = 'https://platform.zone01.gr';
const GRAPHQL = `${PLATFORM}/api/graphql-engine/v1/graphql`;
const AUTH = `${PLATFORM}/api/auth/signin`;

export class SessionError extends Error {}

export async function signin(identifier, password) {
  const bytes = new TextEncoder().encode(`${identifier}:${password}`);
  const credentials = btoa(Array.from(bytes, (byte) => String.fromCharCode(byte)).join(''));
  const response = await fetch(AUTH, {
    method: 'POST',
    headers: { Authorization: `Basic ${credentials}` },
  });

  if (response.status === 401 || response.status === 403) {
    throw new Error('Incorrect username/email or password.');
  }
  if (!response.ok) throw new Error(`Sign in failed (${response.status}). Please try again.`);

  // The signin endpoint returns the JWT as a JSON string.
  return response.json();
}

export function extractUserId(sessionToken) {
  try {
    const parts = sessionToken.split('.');
    if (parts.length !== 3) throw new Error();

    const payload = parts[1].replace(/-/g, '+').replace(/_/g, '/');
    const padded = payload.padEnd(Math.ceil(payload.length / 4) * 4, '=');
    const bytes = Uint8Array.from(atob(padded), (character) => character.charCodeAt(0));
    const claims = JSON.parse(new TextDecoder().decode(bytes));
    const id = Number(claims['https://hasura.io/jwt/claims']?.['x-hasura-user-id'] || claims.sub || claims.id);

    if (!Number.isSafeInteger(id) || id <= 0) throw new Error();
    if (claims.exp != null && (!Number.isFinite(Number(claims.exp)) || Number(claims.exp) * 1000 <= Date.now())) {
      throw new Error();
    }
    return id;
  } catch {
    throw new Error('Invalid or expired session. Please sign in again.');
  }
}

async function query(token, graphql, variables = {}) {
  const response = await fetch(GRAPHQL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ query: graphql, variables }),
  });

  if (response.status === 401 || response.status === 403) {
    throw new SessionError('Your session has expired. Please sign in again.');
  }
  if (!response.ok) throw new Error(`Could not load your data (${response.status}).`);

  const data = await response.json();
  if (data.errors?.length) {
    if (data.errors.some((error) => /jwt/i.test(`${error.message} ${error.extensions?.code}`))) {
      throw new SessionError('Your session has expired. Please sign in again.');
    }
    throw new Error(data.errors.map((error) => error.message).join('; '));
  }
  if (!data.data) throw new Error('The API returned no data.');
  return data.data;
}

async function loadAllRows(token, userId, graphql, table) {
  const rows = [];
  let after = 0;

  // Keep requesting pages until empty, even if the server caps the page size.
  while (true) {
    const data = await query(token, graphql, { uid: userId, after });
    const page = data[table];
    if (!Array.isArray(page)) throw new Error('The API returned an unexpected response.');
    if (!page.length) return rows;

    for (const row of page) {
      if (!Number.isSafeInteger(row.id) || row.id <= after) {
        throw new Error('The API returned inconsistent pagination.');
      }
      after = row.id;
      rows.push(row);
    }
  }
}

export async function loadProfile(token, userId) {
  // Normal user query, plus the highest level from programme modules.
  const [userData, tx, results] = await Promise.all([
    query(token, `
    query Profile($uid: Int!) {
      user { id login firstName lastName email campus createdAt }
      level: transaction(
        where: {
          userId: {_eq: $uid}
          type: {_eq: "level"}
          event: {object: {type: {_eq: "module"}}}
        }
        order_by: {amount: desc}
        limit: 1
      ) { amount }
    }
    `, { uid: userId }),
    loadAllRows(token, userId, `
      query Transactions($uid: Int!, $after: Int!) {
        transaction(
          where: {
            userId: {_eq: $uid}, id: {_gt: $after}
            _or: [{type: {_in: ["xp", "up", "down"]}}, {type: {_like: "skill_%"}}]
          }
          order_by: {id: asc}
          limit: 200
        ) {
          id amount type createdAt path
          object { name type }
        }
      }
    `, 'transaction'),
    loadAllRows(token, userId, `
      query Results($uid: Int!, $after: Int!) {
        result(
          where: {userId: {_eq: $uid}, id: {_gt: $after}}
          order_by: {id: asc}
          limit: 200
        ) {
          id grade createdAt path
          object { name type }
        }
      }
    `, 'result'),
  ]);

  const user = userData.user.find((user) => user.id === userId);
  if (!user) throw new Error('Your user profile could not be found.');
  results.sort((first, second) => Date.parse(second.createdAt) - Date.parse(first.createdAt) || second.id - first.id);
  return { user, level: userData.level[0]?.amount ?? null, tx, results };
}
