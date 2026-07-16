const axios = require('axios');

async function testFederation() {
  const url = 'http://localhost:4000/';

  console.log('--- 1. Testing Recommendations Query ---');
  const recQuery = {
    query: `
      query {
        recommendations(query: "Yeezy", limit: 2) {
          id
          name
          score
          description
        }
      }
    `
  };
  try {
    const res = await axios.post(url, recQuery);
    console.log('Recommendations Response:', JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error('Recommendations failed:', err.message);
  }

  console.log('\n--- 2. Registering User ---');
  const userMutation = {
    query: `
      mutation {
        registerUser(id: "user_graphql", email: "graphql@example.com", name: "GraphQL E2E User") {
          id
          name
          email
        }
      }
    `
  };
  try {
    const res = await axios.post(url, userMutation);
    console.log('Register User Response:', JSON.stringify(res.data, null, 2));
  } catch (err) {
    console.error('Register user failed:', err.message);
  }

  console.log('\n--- 3. Placing Successful Order ($220.00 Yeezy) ---');
  const successOrderMutation = {
    query: `
      mutation {
        createOrder(userId: "user_graphql", itemId: "Adidas Yeezy Boost 350", price: 220.0) {
          orderId
          status
        }
      }
    `
  };
  let successOrderId = '';
  try {
    const res = await axios.post(url, successOrderMutation);
    console.log('Create Order (Success) Response:', JSON.stringify(res.data, null, 2));
    if (res.data.data && res.data.data.createOrder) {
      successOrderId = res.data.data.createOrder.orderId;
    }
  } catch (err) {
    console.error('Create order failed:', err.message);
  }

  if (successOrderId) {
    console.log(`\n--- 4. Querying Successful Order: ${successOrderId} ---`);
    const checkOrderQuery = {
      query: `
        query {
          order(orderId: "${successOrderId}") {
            orderId
            userId
            itemId
            price
            status
          }
        }
      `
    };
    try {
      const res = await axios.post(url, checkOrderQuery);
      console.log('Query Order Response:', JSON.stringify(res.data, null, 2));
    } catch (err) {
      console.error('Query order failed:', err.message);
    }
  }

  console.log('\n--- 5. Placing Failed Order ($999.00 Air Mag - triggers card decline) ---');
  const failedOrderMutation = {
    query: `
      mutation {
        createOrder(userId: "user_graphql", itemId: "Nike Air Mag", price: 999.0) {
          orderId
          status
        }
      }
    `
  };
  let failedOrderId = '';
  try {
    const res = await axios.post(url, failedOrderMutation);
    console.log('Create Order (Fail) Response:', JSON.stringify(res.data, null, 2));
    if (res.data.data && res.data.data.createOrder) {
      failedOrderId = res.data.data.createOrder.orderId;
    }
  } catch (err) {
    console.error('Create order failed:', err.message);
  }

  if (failedOrderId) {
    console.log(`\n--- 6. Querying Failed Order (Compensated): ${failedOrderId} ---`);
    const checkOrderQuery = {
      query: `
        query {
          order(orderId: "${failedOrderId}") {
            orderId
            userId
            itemId
            price
            status
          }
        }
      `
    };
    try {
      const res = await axios.post(url, checkOrderQuery);
      console.log('Query Order Response:', JSON.stringify(res.data, null, 2));
    } catch (err) {
      console.error('Query order failed:', err.message);
    }
  }
}

testFederation();
