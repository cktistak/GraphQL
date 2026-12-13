const SIGNIN_URL = 'https://platform.zone01.gr/api/auth/signin';
const GRAPHQL_URL = 'https://platform.zone01.gr/api/graphql-engine/v1/graphql';

// Exchanges "username:password" or "email:password" for a JWT, using Basic
// authentication (base64 of the UTF-8 bytes, so any password character works).
export async function signin(identifier, password) {
  const bytes = new TextEncoder().encode(`${identifier}:${password}`);
  const response = await fetch(SIGNIN_URL, {
    method: 'POST',
    headers: { Authorization: `Basic ${btoa(String.fromCharCode(...bytes))}` },
  });
  if (response.status === 401 || response.status === 403) throw new Error('Incorrect username/email or password.');
  if (!response.ok) throw new Error(`Sign in failed (${response.status}). Please try again.`);
  return response.json(); // The JWT, sent as a JSON string.
}

// One request covering the three required kinds of query:
// - normal: `user` takes no arguments;
// - with arguments: `level`, `totalXp`, `transaction` and `result` use
//   where/order_by/limit and the $userId variable;
// - nested: each transaction and result also selects its related `object`.
// The activity list and level count the main module, like the intra dashboard;
// totalXp is the all-paths total shown in Progress.
const PROFILE_QUERY = `
  query Profile($userId: Int!) {
    user { id login firstName lastName email campus createdAt auditRatio totalUp totalDown }
    totalXp: transaction_aggregate(
      where: {userId: {_eq: $userId}, type: {_eq: "xp"}}
    ) { aggregate { sum { amount } } }
    level: transaction(
      where: {userId: {_eq: $userId}, type: {_eq: "level"}, event: {object: {type: {_eq: "module"}}}}
      order_by: {amount: desc}
      limit: 1
    ) { amount }
    transaction(
      where: {
        userId: {_eq: $userId}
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
    result(where: {userId: {_eq: $userId}}, order_by: {createdAt: desc}) {
      grade createdAt path
      object { name type }
    }
  }
`;

export async function loadProfile(token) {
  // The JWT's middle part is base64url-encoded JSON that holds the user's id.
  const payload = token.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
  const userId = Number(JSON.parse(atob(payload))['https://hasura.io/jwt/claims']['x-hasura-user-id']);

  const response = await fetch(GRAPHQL_URL, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ query: PROFILE_QUERY, variables: { userId } }),
  });
  const { data, errors } = await response.json();
  if (errors) throw new Error(errors[0].message);
  return data;
}
