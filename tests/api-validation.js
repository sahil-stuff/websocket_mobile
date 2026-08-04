const axios = require('axios');

const API_BASE_URL = 'http://127.0.0.1:4000/api';

async function runTests() {
  console.log('🧪 Starting API Validation Tests...');
  let token = '';

  // 1. Auth Test
  try {
    console.log('\n[1] Testing Auth Endpoint...');
    const randomSuffix = Math.floor(Math.random() * 100000);
    const testEmail = `testuser${randomSuffix}@test.com`;
    
    // Register a brand new user to guarantee success
    const res = await axios.post(`${API_BASE_URL}/auth/register`, {
      name: 'Test User',
      email: testEmail,
      password: 'password123',
      handle: `test_user_${randomSuffix}`,
      dateOfBirth: '1995-05-15'
    });
    
    token = res.data.accessToken || res.data.data?.accessToken;
    console.log(`✅ Auth successful. Registered test user ${testEmail}.`);
  } catch (err) {
    console.error('❌ Auth Failed:', err.response?.data || err.message);
    return; // Stop tests if no token
  }

  const axiosClient = axios.create({
    baseURL: API_BASE_URL,
    headers: { Authorization: `Bearer ${token}` }
  });

  // 2. Chat Tests
  try {
    console.log('\n[2] Testing Chat Endpoints...');
    const chatRes = await axiosClient.get('/chats');
    console.log(`✅ Fetched ${chatRes.data.data?.length || 0} conversations`);
  } catch (err) {
    console.error('❌ Fetching Chats Failed:', err.response?.data || err.message);
  }

  // 3. Location Tests
  try {
    console.log('\n[3] Testing Location Endpoints...');
    const locRes = await axiosClient.get('/location/nearby?lat=40.7128&lng=-74.0060');
    console.log(`✅ Fetched ${locRes.data.data?.length || 0} nearby users`);
  } catch (err) {
    console.error('❌ Fetching Location Failed:', err.response?.data || err.message);
  }

  console.log('\n🏁 API Validation Tests Complete!');
}

runTests();
