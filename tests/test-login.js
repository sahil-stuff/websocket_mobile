const axios = require('axios');

async function testPosts() {
  try {
    const res = await axios.post('https://carriers-never-marshall-wondering.trycloudflare.com/api/auth/login', {
      email: 'bekajames@gmail.com',
      password: 'Apply@2021'
    });
    
    const token = res.data.token || res.data.data?.token || res.data.accessToken || res.data.data?.accessToken;
    console.log('Got token');
    
    const postsRes = await axios.get('https://carriers-never-marshall-wondering.trycloudflare.com/api/posts/feed', {
      headers: { Authorization: `Bearer ${token}` }
    });
    console.log('Posts:', JSON.stringify(postsRes.data, null, 2));
  } catch (err) {
    console.error('❌ FAILED:', err.response?.data || err.message);
  }
}

testPosts();
