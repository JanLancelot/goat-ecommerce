const { ApolloServer } = require('apollo-server');
const { ApolloGateway, IntrospectAndCompose } = require('@apollo/gateway');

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
});

const server = new ApolloServer({
  gateway,
  subscriptions: false,
});

const port = process.env.PORT || 4000;

server.listen({ port }).then(({ url }) => {
  console.log(`🚀 Edge API Gateway ready at ${url}`);
});
