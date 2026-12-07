const axios = require('axios');
const BASE_URL = 'https://websocket-chat-app-docker.onrender.com/api';

async function checkFeed() {
  const loginRes = await axios.post(`${BASE_URL}/auth/login`, {
    email: '1@level3test.com',
    password: 'password123'
  });
  const token = loginRes.data.data?.token || loginRes.data.token;
  const feedRes = await axios.get(`${BASE_URL}/posts/feed`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  console.log('feedRes status:', feedRes.status);
  console.log('feedRes data keys:', Object.keys(feedRes.data));
  const posts = feedRes.data.posts || feedRes.data.data?.posts || feedRes.data.data || feedRes.data;
  console.log('Posts isArray:', Array.isArray(posts), 'length:', posts.length);
  for (const p of posts) {
    console.log('Post ID:', p._id, 'Author:', p.author?.handle || p.author?.name || p.author);
    const cmRes = await axios.get(`${BASE_URL}/posts/${p._id}/comments`, {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('  Comments for', p._id, ':', cmRes.data);
  }
}

checkFeed().catch(e => console.error(e.response?.data || e.message));
