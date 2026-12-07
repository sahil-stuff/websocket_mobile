const axios = require('axios');

const BASE_URL = 'https://websocket-chat-app-docker.onrender.com/api';

async function check() {
  try {
    console.log('1. Logging in as l3user1...');
    const loginRes = await axios.post(`${BASE_URL}/auth/login`, {
      email: '1@level3test.com',
      password: 'password123'
    });
    const token = loginRes.data.token || loginRes.data.data?.token;
    const user1 = loginRes.data.user || loginRes.data.data?.user;
    console.log('Logged in as l3user1:', user1._id, user1.handle);

    const headers = { Authorization: `Bearer ${token}` };

    console.log('\n2. Checking conversations...');
    const convsRes = await axios.get(`${BASE_URL}/chats`, { headers });
    const convs = convsRes.data.data || convsRes.data || [];
    console.log(`Found ${convs.length} conversations.`);
    let l3user2Chat = null;
    for (const c of convs) {
      console.log(`- Conv ${c._id}: isGroup=${c.isGroup}, participants=${(c.participants || []).map(p => p.handle || p.name || p._id || p).join(', ')}`);
      if (!c.isGroup) {
        const hasL3User2 = (c.participants || []).some(p => (p.handle === 'l3user2' || p._id === '6ac67fa30befcc9f58270350'));
        if (hasL3User2) {
          l3user2Chat = c;
        }
      }
    }

    if (l3user2Chat) {
      console.log(`\nDirect chat with l3user2 found: ${l3user2Chat._id}`);
      const msgsRes = await axios.get(`${BASE_URL}/chats/${l3user2Chat._id}/messages`, { headers });
      const msgs = msgsRes.data.data || msgsRes.data || [];
      console.log(`Found ${msgs.length} messages in this direct chat.`);
      const replies = msgs.filter(m => m.replyTo);
      console.log(`Found ${replies.length} replies/quoted messages.`);
    } else {
      console.log('\nNo direct chat between l3user1 and l3user2 found.');
    }

    console.log('\n3. Checking feed posts and comments...');
    const feedRes = await axios.get(`${BASE_URL}/posts/feed`, { headers });
    const posts = feedRes.data.data || feedRes.data || [];
    console.log(`Found ${posts.length} feed posts.`);
    for (const p of posts) {
      const author = p.author ? (p.author.handle || p.author.name) : 'null';
      console.log(`- Post ${p._id} by ${author}: content="${p.content?.substring(0, 30)}..."`);
      try {
        const commentsRes = await axios.get(`${BASE_URL}/posts/${p._id}/comments`, { headers });
        const comments = commentsRes.data.data || commentsRes.data || [];
        console.log(`  Comments count: ${comments.length}`);
        if (comments.length > 0) {
          comments.forEach(cm => {
            console.log(`    Comment by ${cm.author?.handle || cm.author?.name}: "${cm.content}"`);
          });
        }
      } catch (err) {
        console.log(`  Could not fetch comments for post ${p._id}:`, err.response?.status);
      }
    }

  } catch (err) {
    console.error('Error during check:', err.response?.status, err.response?.data || err.message);
  }
}

check();
