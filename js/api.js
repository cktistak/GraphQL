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
    throw new SessionError('Invalid or expired session. Please sign in again.');
  }
}

async function query(token, graphql, variables) {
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

// XP and level only count the main module, like the intra dashboard.
const PROFILE_QUERY = `
  query Profile($uid: Int!) {
    user { id login firstName lastName email campus createdAt auditRatio totalUp totalDown }
    level: transaction(
      where: {userId: {_eq: $uid}, type: {_eq: "level"}, event: {object: {type: {_eq: "module"}}}}
      order_by: {amount: desc}
      limit: 1
    ) { amount }
    transaction(
      where: {
        userId: {_eq: $uid}
        _or: [
          {type: {_eq: "xp"}, event: {object: {type: {_eq: "module"}}}}
          {type: {_like: "skill_%"}}
        ]
      }
      order_by: {createdAt: asc}
    ) {
      amount type createdAt path
      object { name type }
    }
    result(where: {userId: {_eq: $uid}}, order_by: {createdAt: desc}) {
      grade createdAt path
      object { name type }
    }
  }
`;

export async function loadProfile(token, userId) {
  const data = await query(token, PROFILE_QUERY, { uid: userId });
  const [user] = data.user;
  if (!user) throw new Error('Your user profile could not be found.');
  return { user, level: data.level[0]?.amount ?? null, transactions: data.transaction, results: data.result };
}
