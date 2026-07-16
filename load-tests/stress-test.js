import http from 'k6/http';
import { sleep, check } from 'k6';

export const options = {
  stages: [
    { duration: '5s', target: 50 },  // Ramp up to 50 users
    { duration: '15s', target: 50 }, // Stay at 50 users
    { duration: '5s', target: 0 },   // Scale down to 0
  ],
  thresholds: {
    http_req_duration: ['p(95)<500'], // 95% of requests must complete under 500ms
  },
};

export default function () {
  const rand = Math.random();

  if (rand < 0.90) {
    // 1. Recommendation API (FastAPI + Qdrant similarity search)
    const query = 'Yeezy';
    const url = `http://localhost:8000/recommend?query=${query}`;
    const res = http.get(url);
    
    check(res, {
      'recommend status is 200': (r) => r.status === 200,
      'recommend returned results': (r) => r.json().recommendations.length > 0,
    });
  } else {
    // 2. Gateway API (GraphQL user registration & checkout initialization)
    const url = 'http://localhost:4000/';
    const payload = JSON.stringify({
      query: `
        mutation {
          registerUser(
            id: "user_k6_${__VU}_${__ITER}",
            email: "k6_${__VU}_${__ITER}@example.com",
            name: "K6 Load Test User",
            isSeller: false
          ) {
            id
            email
          }
        }
      `
    });

    const params = {
      headers: {
        'Content-Type': 'application/json',
      },
    };

    const res = http.post(url, payload, params);

    check(res, {
      'gateway status is 200': (r) => r.status === 200,
      'user registered successfully': (r) => r.json().data.registerUser.id !== null,
    });
  }

  sleep(0.5); // Sleep 500ms between loop iterations
}
