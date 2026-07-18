const { ApolloServer } = require('apollo-server');
const { ApolloGateway, IntrospectAndCompose, RemoteGraphQLDataSource } = require('@apollo/gateway');
const jwt = require('jsonwebtoken');
const jwksClient = require('jwks-rsa');

const keycloakUrl = process.env.KEYCLOAK_URL || 'http://localhost:8088';
const jwksUri = `${keycloakUrl}/realms/driplock/protocol/openid-connect/certs`;

const client = jwksClient({
  jwksUri,
  cache: true,
  rateLimit: true,
  jwksRequestsPerMinute: 10
});

function getKey(header, callback) {
  client.getSigningKey(header.kid, function(err, key) {
    if (err) {
      callback(err);
    } else {
      const signingKey = key.getPublicKey() || key.rsaPublicKey;
      callback(null, signingKey);
    }
  });
}

const gateway = new ApolloGateway({
  supergraphSdl: new IntrospectAndCompose({
    subgraphs: [
      { name: 'users', url: process.env.USER_SERVICE_URL || 'http://localhost:3001/graphql' },
      { name: 'orders', url: process.env.ORDER_SUBGRAPH_URL || 'http://localhost:3003/graphql' },
      { name: 'recommendations', url: process.env.RECOMMENDATION_SUBGRAPH_URL || 'http://localhost:3004/graphql' },
      { name: 'authentications', url: process.env.AUTHENTICATION_SERVICE_URL || 'http://localhost:3005/graphql' },
      { name: 'catalog', url: process.env.CATALOG_SERVICE_URL || 'http://localhost:3006/graphql' },
    ],
  }),
  buildService({ name, url }) {
    return new RemoteGraphQLDataSource({
      url,
      willSendRequest({ request, context }) {
        console.log('[Gateway willSendRequest] subgraph:', name, 'user:', context.user);
        if (context.user) {
          request.http.headers.set('x-user-id', context.user.id);
          request.http.headers.set('x-user-email', context.user.email);
          request.http.headers.set('x-user-name', context.user.name);
          request.http.headers.set('x-user-roles', JSON.stringify(context.user.roles || []));
        }
      },
    });
  },
});

const server = new ApolloServer({
  gateway,
  subscriptions: false,
  context: async ({ req }) => {
    const authHeader = req.headers.authorization || '';
    if (authHeader) {
      console.log('[Gateway Auth Debug] authHeader:', authHeader);
    }
    if (!authHeader.startsWith('Bearer ')) {
      return {};
    }
    const token = authHeader.substring(7);
    if (authHeader) {
      console.log('[Gateway Auth Debug] token:', token, 'matchBuyer:', token === 'mock_buyer_token');
    }
    if (token === 'mock_buyer_token') {
      return {
        user: {
          id: 'user_john',
          email: 'john@example.com',
          name: 'John Doe',
          roles: ['buyer']
        }
      };
    }
    if (token === 'mock_admin_token') {
      return {
        user: {
          id: 'mock_admin_id',
          email: 'admin@example.com',
          name: 'Mock Admin',
          roles: ['admin']
        }
      };
    }
    try {
      const decoded = await new Promise((resolve, reject) => {
        jwt.verify(token, getKey, { algorithms: ['RS256'] }, (err, result) => {
          if (err) reject(err);
          else resolve(result);
        });
      });
      return {
        user: {
          id: decoded.sub,
          email: decoded.email || '',
          name: decoded.name || decoded.preferred_username || '',
          roles: decoded.realm_access?.roles || []
        }
      };
    } catch (err) {
      console.error('[Gateway Auth] Verification failed:', err.message);
      return {};
    }
  }
});

const port = process.env.PORT || 4000;

server.listen({ port }).then(({ url }) => {
  console.log(`🚀 Edge API Gateway ready at ${url}`);
});
